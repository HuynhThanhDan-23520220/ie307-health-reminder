# LittleSteps — Kiến trúc database đồ án cuối kỳ

**Project:** `ie307-health-monitoring` (Supabase PostgreSQL). Tài liệu ghi nhận trạng thái hiện tại, các quyết định nghiệp vụ đã thống nhất và SQL bổ sung từ nền seminar ban đầu. Không phải hướng dẫn chạy lại migration trên project hiện hành.

> **Mốc kiểm tra nền ngày 23/12/2026:** 6/6 bảng nghiệp vụ có đủ cột và ràng buộc như thiết kế; 7/7 trigger bật; 6 function trigger (hai trigger mới dùng chung một function); 6/6 bảng bật RLS; 21 policy sở hữu dữ liệu dành cho `authenticated`; quyền CRUD theo cột và các index truy vấn chính đã có. Không phát hiện hạng mục schema cơ bản còn thiếu trong phạm vi này. Việc kiểm tra metadata không thay thế kiểm thử API bằng hai tài khoản và kiểm thử trên thiết bị.

> **Cập nhật ngày 25/12/2026:** đã đối chiếu trước đó việc thêm `profiles.quiet_hours`, bỏ hai cột giờ yên lặng trên lịch và sửa constraint cho lịch qua nửa đêm. Lần kiểm tra quyền gần nhất gặp lỗi kết nối công cụ; chưa xác nhận quyền SELECT/UPDATE của `quiet_hours` đã được cấp. Cần chạy truy vấn kiểm tra ở mục 9; không coi kết quả kiểm tra nền là xác nhận quyền cho cột mới.

Tài liệu chia hai phần: **I — Tổng quan, lý do thiết kế và kịch bản theo từng bảng**; **II — SQL đã bổ sung từ schema seminar ban đầu, truy vấn kiểm tra, test và phần tùy chọn chưa triển khai**.

# Phần I — Tổng quan kiến trúc và nghiệp vụ

## 1. Mục tiêu và phạm vi

- Giữ nguyên các chức năng seminar đang hoạt động: xác thực, nhật ký vận động, lịch nhắc, Hoàn thành/Hoãn và Dashboard.
- Mở rộng database để hỗ trợ hồ sơ cá nhân, mục tiêu, phân loại nhật ký, nước uống, lịch nhắc linh hoạt và lịch sử phiên tập trung.
- Phần mở rộng ban đầu có tính bổ sung. Đợt cập nhật Giờ yên lặng đã xóa `quiet_start_time`, `quiet_end_time` khỏi `reminder_schedules`; dữ liệu trong hai cột bị xóa không tự chuyển sang profile. Client còn gửi hai cột cũ cần nâng cấp.
- Chỉ triển khai khóa, ràng buộc dữ liệu, trigger cập nhật thời gian, quyền CRUD và RLS sở hữu dữ liệu ở mức cơ bản. Các giải pháp bảo mật và tối ưu nâng cao để giai đoạn sau.
- Database lưu nguồn dữ liệu và cấu hình. Thiết bị di động chịu trách nhiệm đếm thời gian, đặt thông báo, xử lý Notification Actions và hiển thị kết quả.

## 2. Kiểm kê hiện trạng thực tế trên Supabase

| Bảng | Cột | Thay đổi từ seminar | Trạng thái |
|---|---:|---|---|
| `auth.users` | — | Supabase Auth quản lý, giữ nguyên trigger tạo profile | Giữ nguyên |
| `public.profiles` | 11 | +4 cấu hình focus, break, snooze, quiet_hours | Cột đã có; quyền quiet_hours cần xác nhận |
| `public.goals` | 5 | +1 mục tiêu nước; mục tiêu vận động nullable, không default | Đã có |
| `public.activities` | 10 | +2 cột loại vận động và nguồn ghi nhận | Đã có |
| `public.reminder_schedules` | 11 | +4 cột loại nhắc, loại lịch, cuối khung, khoảng lặp; đã bỏ 2 cột giờ yên lặng | Đã sửa constraint cho lịch qua nửa đêm |
| `public.water_logs` | 8 | Bảng mới, index, trigger, quyền và policy | Đã có |
| `public.focus_sessions` | 10 | Bảng mới, index, trigger, quyền và policy | Đã có |

Không truy vấn nội dung các dòng của người dùng. Kiểm tra dựa trên catalog PostgreSQL, không thực hiện INSERT/UPDATE/DELETE hoặc DDL. Tất cả CHECK, PK, FK, UNIQUE được kiểm tra đều đã validated.

### 2.1. Quyền truy cập và RLS cơ bản (nền đã xác minh; quiet_hours cần kiểm tra bổ sung)

| Bảng | SELECT | INSERT | UPDATE | DELETE | Policy |
|---|---|---|---|---|---:|
| profiles | Có | Không (trigger signup tạo) | display_name, avatar_url, birth_date, time_zone, 3 tùy chọn thời lượng, quiet_hours (cần cấp quyền) | Không | 2 |
| goals | Có | Hai cột mục tiêu | Hai cột mục tiêu | Không | 3 |
| activities | Có | duration_minutes, occurred_at, request_id, note, activity_type, source | duration_minutes, occurred_at, note, activity_type | Có | 4 |
| reminder_schedules | Có | local_time, days_of_week, enabled và 4 cột mới | Các cột được INSERT | Có | 4 |
| water_logs | Có | amount_ml, occurred_at, source, request_id | amount_ml, occurred_at | Có | 4 |
| focus_sessions | Có | started_at, ended_at, work_duration_seconds, break_duration_seconds, break_count, request_id | Tương tự INSERT trừ request_id | Có | 4 |

- Mọi bảng trên đều bật RLS; với thao tác được cấp quyền, SELECT/UPDATE/DELETE chỉ trên dòng có `user_id = auth.uid()`; INSERT cũng kiểm tra UID sở hữu. Tất cả policy dành cho `authenticated`.
- Không gửi `id`, `user_id`, `created_at`, `updated_at` trong payload ghi mới; database tự cấp ID/UID/timestamp. Không sửa `request_id` hoặc `source` của nhật ký đã tạo.
- Role `anon` không có quyền SELECT/INSERT/UPDATE/DELETE trên 6 bảng; cả `anon` và `authenticated` không có quyền TRUNCATE trên 6 bảng (đã xác minh).
- Không sử dụng service role key trên mobile. Chưa mở rộng audit bảo mật, push server, Cron hoặc Edge Functions.

### 2.2. Index truy vấn nghiệp vụ (đã xác minh)

| Index | Cột | Ý nghĩa |
|---|---|---|
| activities_user_occurred_at_idx | user_id, occurred_at | Lịch sử vận động theo ngày/khoảng |
| reminder_schedules_user_idx | user_id | Danh sách lịch theo người dùng |
| water_logs_user_occurred_at_idx | user_id, occurred_at | Nhật ký nước theo ngày/khoảng |
| focus_sessions_user_started_at_idx | user_id, started_at | Lịch sử phiên theo ngày bắt đầu |

Ngoài ra có index tự sinh từ các PK và UNIQUE; activities, water_logs, focus_sessions đều có UNIQUE (user_id, request_id).

## 3. Kiến trúc dữ liệu hiện tại và phân tích theo từng bảng

Các payload và thời điểm chỉ là ví dụ, không phải bản ghi thật. Sử dụng phiên đã đăng nhập, tạo UUID bằng helper của dự án cho mỗi thao tác mới và giữ nguyên khi retry. Kiểm tra lỗi và số dòng khi thao tác; không dùng SQL Editor với role quản trị để đánh giá RLS.

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : owns
    AUTH_USERS ||--o| GOALS : owns
    AUTH_USERS ||--o{ ACTIVITIES : records
    AUTH_USERS ||--o{ REMINDER_SCHEDULES : configures
    AUTH_USERS ||--o{ WATER_LOGS : records
    AUTH_USERS ||--o{ FOCUS_SESSIONS : records
```

`auth.users.id` là UUID tài khoản. Cả sáu bảng trong `public` có `user_id` là FK tới `auth.users.id`, với `ON DELETE CASCADE`. `profiles` và `goals` dùng `user_id` làm PK; các bảng còn lại dùng `id` riêng. Không đưa email/mật khẩu/token vào các bảng nghiệp vụ.


### 3.1. `profiles` — hồ sơ và cấu hình cá nhân

| Cột | Kiểu | Ràng buộc/default | Trạng thái và mục đích |
|---|---|---|---|
| `user_id` | UUID | PK, FK, hiện có default `auth.uid()` | Cũ: định danh chủ sở hữu |
| `display_name` | TEXT | Nullable | Cũ: tên hiển thị |
| `avatar_url` | TEXT | Nullable | Cũ: đường dẫn ảnh (ảnh chưa triển khai, xem mục 10) |
| `birth_date` | DATE | Nullable | Cũ: ngày sinh tùy chọn |
| `time_zone` | TEXT | NOT NULL, `'Asia/Ho_Chi_Minh'` | Cũ: múi giờ IANA |
| `focus_duration_minutes` | INTEGER | NOT NULL, default 45, 1–1440 | Mới: thời lượng tập trung mục tiêu |
| `break_duration_minutes` | INTEGER | NOT NULL, default 5, 1–1440 | Mới: thời lượng nghỉ mục tiêu |
| `snooze_minutes` | INTEGER | NOT NULL, default 5, 1–1440 | Mới: thời lượng hoãn lời nhắc |
| `quiet_hours` | JSONB | NOT NULL, default `[]`, CHECK kiểu JSON là array | Mới: nhiều khung giờ yên lặng dùng chung cho tài khoản |
| `created_at` | TIMESTAMPTZ | NOT NULL, `now()` | Cũ: thời điểm tạo |
| `updated_at` | TIMESTAMPTZ | NOT NULL, `now()` | Cũ: thời điểm sửa |

Các giá trị mặc định thời lượng chỉ là cấu hình ứng dụng, không phải khuyến nghị sức khỏe. App có thể giới hạn khoảng nhập nhỏ hơn để giao diện thuận tiện. Trigger tạo profile hiện tại chỉ INSERT `user_id`; các cột mới nhận default tự động cả với người dùng mới lẫn hồ sơ cũ sau thay đổi schema.

#### Kịch bản: Đăng ký, đọc và sửa hồ sơ

1. Người dùng đăng ký bằng `supabase.auth.signUp()` theo luồng OTP đang có.
2. Khi Auth tạo dòng trong `auth.users`, `create_profile_after_signup` gọi `create_profile_for_new_user()` để INSERT dòng `profiles` theo `NEW.id`. Trigger chạy khi tài khoản được tạo, không nhất thiết đợi bước nhập OTP thành công.
3. Profile nhận tên, ảnh, ngày sinh tùy chọn NULL, timezone mặc định và ba cấu hình thời lượng mặc định 45/5/5 và `quiet_hours = []`. Trigger tạo profile không tự tạo `goals`.
4. Sau khi đăng nhập, màn hình Cá nhân đọc `profiles` của tài khoản hiện tại. App gửi UPDATE khi người dùng sửa tên hoặc tùy chọn.

```ts
const { data, error } = await supabase.from('profiles')
  .update({ display_name: 'Minh', focus_duration_minutes: 50,
            break_duration_minutes: 10, snooze_minutes: 5 })
  .eq('user_id', user.id)
  .select('display_name,focus_duration_minutes,break_duration_minutes,snooze_minutes,updated_at');
// Cần kiểm tra error và data?.length === 1 trước khi báo thành công.
```

Kỳ vọng: một dòng thay đổi, `updated_at` đổi, `created_at` giữ nguyên. Dashboard hiển thị tên mới khi tải lại. Profile được lưu cache theo UID; phiên tập trung kế tiếp lấy cấu hình cache mới, phiên đang chạy giữ cấu hình chốt lúc bắt đầu. Hoãn lời nhắc đọc snooze_minutes từ cache, 5 phút chỉ là fallback nếu chưa có cấu hình. Không cần bảng settings mới. Nếu chưa đọc được hồ sơ, xử lý lỗi rõ ràng, không tự giả định mọi lần tải thất bại là tài khoản chưa có hồ sơ.

#### Cấu trúc `profiles.quiet_hours`

Lưu một mảng JSON, không cần bảng `quiet_hours` riêng. Mỗi phần tử là một khung giờ lặp hằng ngày; cấu hình nằm trong **Tài khoản → Tùy chọn nhắc nhở**, cho phép thêm, sửa, xóa và bật/tắt từng khung. Áp dụng chung cho các lịch vận động và nước uống của tài khoản.

```json
[
  {"name": "Nghỉ trưa", "start_time": "12:00", "end_time": "13:30", "enabled": true},
  {"name": "Nghỉ đêm", "start_time": "22:00", "end_time": "06:00", "enabled": true}
]
```

| Thuộc tính | Kiểu JSON | Quy tắc trong app |
|---|---|---|
| `name` | string | Tên khung giờ, bỏ khoảng trắng đầu/cuối, từ 1 đến 80 ký tự |
| `start_time` | string | Giờ bắt đầu dạng `HH:mm`, từ `00:00` đến `23:59` |
| `end_time` | string | Giờ kết thúc dạng `HH:mm`, phải khác giờ bắt đầu |
| `enabled` | boolean | `true`: áp dụng; `false`: giữ cấu hình nhưng không chặn thông báo |

- `[]` nghĩa là không có giờ yên lặng; không dùng SQL NULL hay chuỗi chứa JSON. Mỗi phần tử không có ID hoặc ngày trong tuần.
- Bắt đầu nhỏ hơn kết thúc: khung cùng ngày. Bắt đầu lớn hơn kết thúc: qua nửa đêm, ví dụ 22:00–06:00 chặn từ 22:00 hôm nay đến trước 06:00 hôm sau.
- Bao gồm đầu khung, không bao gồm cuối khung: 12:00 bị chặn, 13:30 được nhắc. Các khung chồng lấn được tính theo hợp của các khoảng đang bật.
- CHECK `profiles_quiet_hours_check` chỉ kiểm tra `jsonb_typeof(quiet_hours) = 'array'`. Việc bắt buộc các thuộc tính, định dạng giờ và giờ đầu khác giờ cuối do Zod trong `quietHours.ts` kiểm tra. Gửi trực tiếp Data API có thể bỏ qua kiểm tra ứng dụng; không mô tả CHECK này là kiểm tra đầy đủ từng phần tử.
- Hiện app diễn giải theo giờ địa phương thiết bị, chưa tự chuyển đổi theo `profiles.time_zone`.

**Luồng lưu và đồng bộ:** `ProfileCard.tsx` / `QuietHoursSection.tsx` → `profileSchema.ts` → `profile.service.ts` UPDATE profile → cập nhật cache theo UID → đồng bộ lại các lịch nhắc. Cache cũ thiếu trường được chuẩn hóa thành `[]`. Khi thay đổi quiet hours, app kiểm tra khả năng chứa lịch trước khi lưu. Nếu DB đã lưu nhưng đặt thông báo thất bại, báo lỗi đồng bộ riêng, không báo rằng dữ liệu chưa lưu.

Scheduler lọc các mốc nhắc thường và nhắc lại +2/+4 phút theo cấu hình này. Hoãn đọc cấu hình profile và dời tới phút được phép tiếp theo, kể cả qua đêm hoặc các khung liền kề/chồng lấn; nếu cả ngày đều bị chặn thì không đặt lượt hoãn. Timer kết thúc tập trung/nghỉ và nút nhắc thử sau 10 giây không áp dụng bộ lọc này.

**Quyền cột cần có:** `updateProfile()` gửi cả `quiet_hours` khi lưu hồ sơ. Nếu thiếu quyền UPDATE cho cột mới, ngay cả khi chỉ sửa tên, toàn bộ yêu cầu vẫn có thể thất bại. Cấp quyền bổ sung và kiểm tra bằng role `authenticated` như mục 8.1 và 9; không cần thêm policy sở hữu mới.

### 3.2. `goals` — mục tiêu hiện tại

| Cột | Kiểu | Ràng buộc/default | Trạng thái và mục đích |
|---|---|---|---|
| `user_id` | UUID | PK, FK, `auth.uid()` | Cũ: mỗi tài khoản tối đa một dòng |
| `daily_target_minutes` | INTEGER | Nullable, không default; 1–1440 nếu có | Cũ: thay NOT NULL thành nullable |
| `daily_water_target_ml` | INTEGER | Nullable; lớn hơn 0 nếu có | Mới: mục tiêu nước cá nhân tự đặt (không có default) |
| `created_at` | TIMESTAMPTZ | NOT NULL, `now()` | Cũ |
| `updated_at` | TIMESTAMPTZ | NOT NULL, `now()` | Cũ |

Quy ước: NULL = chưa thiết lập mục tiêu đó. Cho phép cả hai mục tiêu NULL để người dùng có thể bỏ cấu hình mà không cần DELETE. Không tự tạo giá trị mục tiêu khi đăng ký. Khi lưu lần đầu app INSERT, sau đó UPDATE dòng hiện có. Không gửi `user_id` trong payload INSERT/UPDATE vì quyền cột hiện tại không cho phép; mặc định DB lấy UID của phiên.

Lưu ý: bỏ NOT NULL là thay đổi có chủ đích để người dùng có thể đặt mục tiêu nước trước mục tiêu vận động; OpenAPI, types và logic cần xử lý `null`. Dashboard hiện tại đã có nhánh chưa đặt mục tiêu. Các mục tiêu không lưu lịch sử phiên bản; thống kê quá khứ tạm tính theo mục tiêu hiện tại.

#### Kịch bản: Thiết lập mục tiêu độc lập

Ví dụ người dùng A đặt mục tiêu vận động 30 phút/ngày; đây là mục tiêu cá nhân do A nhập. Truy vấn `goals` của chính A trước. Nếu `.maybeSingle()` trả không có bản ghi và không có lỗi, INSERT payload `{"daily_target_minutes":30}`. Nếu đã có dòng, UPDATE cột tương ứng.

Sau đó A đặt thêm mục tiêu nước uống 1500 ml (số liệu minh họa do A lựa chọn):

```ts
await supabase.from('goals')
  .update({ daily_water_target_ml: 1500 })
  .eq('user_id', user.id).select();
```

Hoặc nếu A đặt nước trước, INSERT `{"daily_water_target_ml":1500}` và cột vận động nhận NULL. Không dùng `.upsert({user_id: ...})` nếu quyền INSERT theo cột chưa cấp cho `user_id`. Nếu hai lần INSERT đồng thời gây xung đột PK, tải lại dòng rồi xử lý UPDATE có chủ đích. UPDATE kích hoạt `set_goals_updated_at`; INSERT sử dụng timestamp mặc định.

Dashboard đọc hai mục tiêu; mục tiêu NULL hiển thị trạng thái chưa thiết lập, không chia cho 0. Việc đổi mục tiêu không sửa dữ liệu nhật ký cũ.

**Phân tích giao diện:** mục tiêu gắn với tài khoản, ít thay đổi nên đặt hai mục tiêu trong tab Cá nhân (GoalsCard), không cần bottom tab riêng. Home đọc mục tiêu để tính tiến độ. Xóa mục tiêu bằng UPDATE thành NULL, không DELETE hàng. Mục tiêu hiện tại không biểu diễn lịch sử thay đổi mục tiêu.

### 3.3. `activities` — nhật ký vận động

| Cột | Kiểu | Ràng buộc/default | Trạng thái và mục đích |
|---|---|---|---|
| `id` | UUID | PK, `gen_random_uuid()` | Cũ |
| `user_id` | UUID | NOT NULL, FK, `auth.uid()` | Cũ |
| `duration_minutes` | INTEGER | NOT NULL, 1–1440 | Cũ: phút vận động |
| `occurred_at` | TIMESTAMPTZ | NOT NULL | Cũ: thời điểm hoạt động |
| `request_id` | UUID | NOT NULL, UNIQUE cùng `user_id` | Cũ: chống ghi trùng |
| `note` | TEXT | Nullable | Cũ |
| `activity_type` | TEXT | NOT NULL, default `'other'` | Mới: `walk`, `stretch`, `standing`, `other` |
| `source` | TEXT | NOT NULL, default `'unknown'` | Mới: `manual`, `notification`, `focus_session`, `unknown` |
| `created_at` | TIMESTAMPTZ | NOT NULL, `now()` | Cũ |
| `updated_at` | TIMESTAMPTZ | NOT NULL, `now()` | Cũ |

Không suy đoán loại/nguồn của dữ liệu cũ từ nội dung ghi chú. Các dòng hiện có và client cũ không gửi hai cột mới sẽ nhận `other`, `unknown`. Client mới gửi giá trị tương ứng. Chọn TEXT + CHECK cho dễ bổ sung loại sau này. Không tạo bảng danh mục hoạt động riêng ở phạm vi hiện tại.

#### Kịch bản: Ghi, sửa, xóa nhật ký vận động

| Hành động | duration_minutes | activity_type | source | note |
|---|---:|---|---|---|
| Ghi đi bộ | 15 | walk | manual | Đi bộ quanh trường |
| Bấm Hoàn thành lời nhắc vận động | 5 | stretch | notification | Ghi nhanh |
| Xác nhận lượt đứng nghỉ từ timer | 5 | standing | focus_session | Đứng nghỉ |
| Client cũ ghi hoạt động | 10 | other (default) | unknown (default) | Tùy chọn |

**Vì sao cần source?** Cột này mô tả cách tạo bản ghi, khác với activity_type mô tả vận động gì. Bấm vào thân notification mở form rồi người dùng tự nhập là `manual`; bấm action Hoàn thành trực tiếp mới là `notification` và ghi stretch 5 phút theo logic hiện tại. Banner đứng nghỉ trong phiên tập trung chỉ tạo `focus_session` khi người dùng xác nhận lượt nghỉ, không phải cứ thấy banner hay hết bộ đếm là tự ghi. `unknown` dành cho dữ liệu cũ hoặc client không gửi source. Không thêm FK tới lịch hay phiên vì bản ghi vận động độc lập, có thể xuất hiện trước khi phiên được lưu.

Ví dụ payload INSERT từ form:

```json
{
  "duration_minutes": 15,
  "activity_type": "walk",
  "source": "manual",
  "occurred_at": "2026-12-23T09:15:00+07:00",
  "note": "Đi bộ quanh trường",
  "request_id": "11111111-1111-4111-8111-111111111111"
}
```

`id` và `user_id` tự sinh/điền từ DB. UPDATE `duration_minutes`, `activity_type`, `occurred_at` hoặc `note` trên ID của A sẽ chạy trigger `set_activities_updated_at`; không cho sửa `source` để giữ nguồn gốc. DELETE xóa đúng dòng và Dashboard tải lại tổng số phút. Khi thử ghi lại cùng request ID, UNIQUE chặn dòng thứ hai (SQLSTATE 23505); client giữ ID ổn định khi retry và hiện xử lý trùng ID như đã lưu; không tái sử dụng ID cho thao tác khác.

### 3.4. `reminder_schedules` — cấu hình lịch nhắc

| Cột | Kiểu | Ràng buộc/default | Trạng thái và mục đích |
|---|---|---|---|
| `id` | UUID | PK, `gen_random_uuid()` | Cũ |
| `user_id` | UUID | NOT NULL, FK, `auth.uid()` | Cũ |
| `local_time` | TIME | NOT NULL, nhỏ hơn 24:00 | Cũ: giờ cố định hoặc đầu khung nhắc |
| `days_of_week` | SMALLINT[] | NOT NULL, mặc định 1–7 | Cũ: ISO 1=T2, 7=CN, không trùng |
| `enabled` | BOOLEAN | NOT NULL, TRUE | Cũ |
| `reminder_type` | TEXT | NOT NULL, `'activity'` | Mới: `activity`, `water` |
| `schedule_type` | TEXT | NOT NULL, `'fixed'` | Mới: `fixed`, `interval` |
| `end_time` | TIME | Nullable | Mới: cuối khung nhắc |
| `interval_minutes` | INTEGER | Nullable, 1–1440 nếu có | Mới: khoảng cách nhắc |
| `created_at` | TIMESTAMPTZ | NOT NULL, `now()` | Cũ |
| `updated_at` | TIMESTAMPTZ | NOT NULL, `now()` | Cũ |

**Quy ước hiện tại:**

- `fixed`: dùng `local_time`, `end_time` và `interval_minutes` phải NULL.
- `interval`: giờ bắt đầu là `local_time`, giờ kết thúc phải khác giờ bắt đầu; nếu nhỏ hơn thì kết thúc vào ngày hôm sau; cả `end_time` và `interval_minutes` đều bắt buộc. Sinh các mốc `start + k × interval` không vượt quá `end_time` (bao gồm cuối khung nếu trùng mốc).
- Giờ yên lặng lấy từ `profiles.quiet_hours` (mục 3.1). Hai cột `quiet_start_time`, `quiet_end_time` đã xóa; payload lịch không được gửi hai trường này.
- `days_of_week` là ngày **bắt đầu** khung. Các mốc sau nửa đêm thuộc ngày kế tiếp, kể cả Chủ nhật chuyển sang thứ Hai. Không dùng giờ đầu bằng giờ cuối để biểu diễn khung 24 giờ.
- Thiết kế muốn diễn giải theo `profiles.time_zone`; nhưng scheduler hiện tại vẫn dựa vào giờ địa phương của thiết bị. Chưa hỗ trợ tự động chuyển lịch theo timezone hồ sơ; đây là phần cần thống nhất khi mở rộng.
- DB không sinh trigger thông báo OS. Thiết bị đọc cấu hình, sinh các mốc, loại giờ yên lặng và lập lại lịch bằng native scheduler. Code hiện giới hạn tối đa 56 mốc nhắc lặp trong tuần (giới hạn của app, không phải DB) và tạo WEEKLY trigger cho mỗi ngày/mốc. Nhánh rolling cho nước uống quản lý các thông báo theo cửa sổ thời gian riêng, không cộng vào số mốc WEEKLY; cần kiểm thử nền tảng.
- Khi chuyển từ `interval` về `fixed`, client gửi cả `end_time: null`, `interval_minutes: null` trong cùng UPDATE; chiều ngược lại phải gửi đủ giá trị.
- Dữ liệu cũ tự nhận `activity` + `fixed`, các cột mở rộng khác NULL.

**Rủi ro tương thích quan trọng:** `listReminders()` hiện SELECT `*`; scheduler cũ không biết `water` hoặc `interval`, nên có thể hiểu chúng là lời nhắc vận động cố định. Nhánh mới đã hỗ trợ; không sử dụng lịch `water`/`interval` với các client cũ chưa cập nhật. Không chỉ dựa vào default để đảm bảo an toàn sau khi tính năng mới bắt đầu ghi dữ liệu.

#### Kịch bản: Lịch nhắc cố định, theo khoảng thời gian và Quiet Hours

**Lịch cũ:** `reminder_type = activity`, `schedule_type = fixed`, `local_time = 09:00:00`, `days_of_week = [1,3,5]`, `enabled = true`. App tạo nhắc vào thứ Hai/Tư/Sáu lúc 09:00 như trước.

**Lịch mới:** người dùng tự chọn khung giờ 08:00–17:00, cách 60 phút và nghỉ nhắc 12:00–13:00, từ T2 đến T6.

```json
{
  "reminder_type": "activity",
  "schedule_type": "interval",
  "local_time": "08:00:00",
  "end_time": "17:00:00",
  "interval_minutes": 60,
  "days_of_week": [1,2,3,4,5],
  "enabled": true
}
```

Ví dụ trên giả định profile có khung đang bật `12:00–13:00`; payload lịch không chứa giờ yên lặng.

Các mốc dự kiến mỗi ngày: 08:00, 09:00, 10:00, 11:00, 13:00, 14:00, 15:00, 16:00, 17:00. Mốc 12:00 bị loại vì thuộc Quiet Hours. Ví dụ tạo 9 × 5 = 45 mốc WEEKLY, nằm trong giới hạn 56 của app nếu không có các lịch khác vượt ngân sách. App kiểm tra tổng số mốc và yêu cầu giảm ngày hoặc tăng interval khi vượt giới hạn.

**Lịch qua nửa đêm:** `local_time = 23:00`, `end_time = 01:00`, `interval_minutes = 30`, `days_of_week = [7]`, không có giờ yên lặng chặn các mốc:

| Ngày thực tế | Mốc thông báo |
|---|---|
| Chủ nhật (ngày bắt đầu) | 23:00, 23:30 |
| Thứ Hai (ngày kế tiếp) | 00:00, 00:30, 01:00 |

`dailyReminderOccurrences()` trả các mốc `{minute, dayOffset}`; `dayOffset` là 0 hoặc 1. `resolveReminderDay()` chuyển ISO day theo độ lệch, quay vòng 7 → 1. App cộng 1440 phút vào giờ kết thúc khi khung qua đêm rồi sinh mốc; không sửa dữ liệu ngày trong DB. Nhánh rolling xét cả khung bắt đầu hôm trước để giữ các mốc sau nửa đêm còn ở tương lai. Metadata thông báo lưu ngày thực tế để nhắc lại và xác định lượt nhắc đúng ngày. Không cần thêm cột ngày kết thúc, SQL function hay Cron để xử lý trường hợp này.

**Lịch nhắc nước:** INSERT cấu hình `reminder_type = water`, `schedule_type = fixed`, `local_time = 10:30:00`, `days_of_week = [1,2,3,4,5]`, `enabled = true`. App dùng category/nội dung nước uống; lượng nước ghi nhận do người dùng chọn action 250 hoặc 500 ml, không mặc định 5 phút vận động.

| Thao tác | DB | Trên thiết bị | Trigger |
|---|---|---|---|
| Tạo lịch | INSERT cấu hình | Tạo trigger OS sau khi DB thành công | Không |
| Sửa giờ/loại | UPDATE cấu hình | Hủy các ID cũ và lập lại | `set_reminder_schedules_updated_at` |
| Tắt lịch | UPDATE `enabled = false` | Hủy lịch thuộc schedule | Cùng trigger |
| Hoãn | Không đổi cấu hình lịch | Đặt nhắc một lần sau `snooze_minutes`, nếu rơi vào Quiet Hours thì dời đến giờ kết thúc | Không |
| Hoàn thành vận động | INSERT `activities` | Dismiss, hiển thị kết quả | Không có trigger UPDATE |
| Hoàn thành nước | INSERT `water_logs` | Dismiss, hiển thị kết quả | Không có trigger UPDATE |
| Xóa lịch | DELETE | Hủy lịch và lời nhắc hoãn liên quan | Không |

Nếu DB lưu thành công nhưng scheduler lỗi, không rollback trong app bằng cách giả định DB chưa lưu; báo lỗi đồng bộ và cho phép đồng bộ lại. Khi logout/đổi tài khoản, hủy thông báo local của tài khoản trước. Các phiên bản app cũ không nên sử dụng lịch mở rộng như cảnh báo tại mục 3.4.

**Ví dụ Hoãn:** người dùng có snooze = 10 phút, bấm Hoãn 11:55 với profile có Quiet Hours 12:00–13:00. Mốc 12:05 bị dời thành 13:00; đặt một notification DATE riêng, không sửa reminder_schedules, không ghi nhật ký. App chỉ giữ một lượt hoãn cho từng schedule, dùng cache profile và fallback 5 phút. Lịch vẫn lưu DB, ID của notification gắn với thiết bị; đồng bộ/hủy bằng native scheduler, không có trigger DB tạo notification.

### 3.5. `water_logs` — bảng đã tạo mới

| Cột | Kiểu | Ràng buộc/default | Ý nghĩa |
|---|---|---|---|
| `id` | UUID | PK, `gen_random_uuid()` | ID bản ghi |
| `user_id` | UUID | NOT NULL, FK, `auth.uid()` | Chủ sở hữu |
| `amount_ml` | INTEGER | NOT NULL, > 0 | Lượng nước ghi nhận, đơn vị ml |
| `occurred_at` | TIMESTAMPTZ | NOT NULL | Thời điểm uống |
| `source` | TEXT | NOT NULL, `'manual'`; `manual`/`notification` | Nguồn ghi |
| `request_id` | UUID | NOT NULL, UNIQUE cùng `user_id` | Mã yêu cầu sinh ở client trước lần gửi đầu |
| `created_at` | TIMESTAMPTZ | NOT NULL, `now()` | Thời điểm lưu |
| `updated_at` | TIMESTAMPTZ | NOT NULL, `now()` | Thời điểm cập nhật |

Mỗi lần ghi nước là một dòng độc lập, không cập nhật dồn vào `goals` hoặc `profiles`. Tổng lượng nước là SUM của `amount_ml` trong khoảng ngày theo múi giờ hồ sơ. Không có trigger cộng tiến độ, tránh sai số khi sửa/xóa nhật ký. Mục tiêu và lượng ghi nhận do người dùng tự đặt/nhập.

#### Kịch bản: Ghi và theo dõi nước uống

Người dùng chọn nút ghi nhanh 250 ml lúc 08:00 (client mới gọi bảng `water_logs`).

```json
{
  "amount_ml": 250,
  "occurred_at": "2026-12-23T08:00:00+07:00",
  "source": "manual",
  "request_id": "22222222-2222-4222-8222-222222222222"
}
```

Sau đó, người dùng xác nhận thêm 250 ml từ lời nhắc uống nước và ghi thêm 500 ml thủ công. Mỗi lần là một dòng có request ID khác. Notification Action cần kiểm tra UID của thông báo với session hiện tại, giữ request ID ổn định theo lượt nhắc và gửi `source = 'notification'`. Bấm Hoãn chỉ đặt lại thông báo, không tạo dòng nước uống. Chỉ hiện đã ghi sau khi thao tác DB thành công hoặc xác minh yêu cầu trùng đã lưu đúng nội dung.

| Thời điểm | amount_ml | source | Tổng trong ngày sau thao tác |
|---|---:|---|---:|
| 08:00 | 250 | manual | 250 ml |
| 10:30 | 250 | notification | 500 ml |
| 12:00 | 500 | manual | 1000 ml |
| Sửa dòng 08:00 thành 300 | 300 | manual (giữ nguyên) | 1050 ml |
| Xóa dòng 12:00 | — | — | 550 ml |

UPDATE dòng 08:00 kích hoạt `set_water_logs_updated_at`; INSERT và DELETE không kích hoạt trigger đó. Với mục tiêu minh họa 1500 ml, tỷ lệ sau khi xóa là 550/1500 ≈ 36,7%. Không lưu tỷ lệ này vào DB.

**Phân tích code hiện tại:** Home có ghi nhanh 150/250/500 ml và form nhập lượng tùy chọn; action notification nước có 250/500 ml. Bấm thân notification mở Home, thao tác ghi tiếp theo là manual. Action lưu thời điểm notification được giao và giữ request ID ổn định khi retry. Nhật ký có sửa giá trị/thời điểm, xóa; source không đổi. Tổng và mục tiêu đọc cùng nhau, không lưu tổng ngày. Cache yêu cầu ghi nước thủ công đang ở bộ nhớ lúc retry, chưa bảo đảm hàng đợi offline qua lần khởi động lại.

### 3.6. `focus_sessions` — bảng đã tạo mới

| Cột | Kiểu | Ràng buộc/default | Ý nghĩa |
|---|---|---|---|
| `id` | UUID | PK, `gen_random_uuid()` | ID phiên |
| `user_id` | UUID | NOT NULL, FK, `auth.uid()` | Chủ sở hữu |
| `started_at` | TIMESTAMPTZ | NOT NULL | Bắt đầu phiên |
| `ended_at` | TIMESTAMPTZ | NOT NULL, >= `started_at` | Kết thúc phiên |
| `work_duration_seconds` | INTEGER | NOT NULL, >= 0 | Tổng số giây tập trung thực tế |
| `break_duration_seconds` | INTEGER | NOT NULL, >= 0, default 0 | Tổng số giây nghỉ |
| `break_count` | INTEGER | NOT NULL, >= 0, default 0 | Số lượt nghỉ được ghi nhận |
| `request_id` | UUID | NOT NULL, UNIQUE cùng `user_id` | ID chống ghi trùng khi kết thúc phiên |
| `created_at` | TIMESTAMPTZ | NOT NULL, `now()` | Thời điểm lưu |
| `updated_at` | TIMESTAMPTZ | NOT NULL, `now()` | Thời điểm sửa |

Chỉ ghi phiên đã kết thúc, không lưu bộ đếm mỗi giây. Phiên đang chạy, pause/resume, thời điểm bắt đầu nghỉ và các tổng tạm tính lưu local theo UID (AsyncStorage + state), kết thúc mới INSERT. Giây giúp tránh mất độ chính xác của bộ đếm; UI có thể hiển thị phút/giây. Trường `activities.duration_minutes` vẫn dùng phút nguyên theo logic nhật ký hiện có.

Tổng thời gian nghỉ trong `focus_sessions` phục vụ thống kê tập trung, không được cộng lần nữa vào tổng phút vận động. Nếu người dùng xác nhận một lượt nghỉ vận động, tạo bản ghi `activities` với `source = 'focus_session'`; không mặc định toàn bộ thời gian nghỉ là thời gian vận động.

#### Kịch bản: Phiên tập trung

Ví dụ A bắt đầu lúc 08:00, tập trung 45 phút, đứng nghỉ 5 phút và tiếp tục tập trung 25 phút. Kết thúc lúc 09:15. Bộ đếm có thể dùng timestamp tuyệt đối, thay vì trông chờ JS timer chạy đều khi app nền.

| Thời điểm | Thao tác | Dữ liệu |
|---|---|---|
| 08:00 | Bắt đầu | Lưu local UID, started_at, các cấu hình và request ID |
| 08:45 | Bắt đầu nghỉ | Cập nhật local tổng work = 2700 giây |
| 08:50 | Xác nhận lượt nghỉ đã vận động | Ghi `activities` 5 phút, source `focus_session`, ID yêu cầu riêng cho lượt nghỉ |
| 09:15 | Kết thúc phiên | Chốt 4200 giây work, 300 giây break, 1 lượt nghỉ; INSERT `focus_sessions` |

```json
{
  "started_at": "2026-12-23T08:00:00+07:00",
  "ended_at": "2026-12-23T09:15:00+07:00",
  "work_duration_seconds": 4200,
  "break_duration_seconds": 300,
  "break_count": 1,
  "request_id": "33333333-3333-4333-8333-333333333333"
}
```

Nếu gửi lỗi mạng, giữ dữ liệu chốt và ID ở local cho lần retry, không sinh ID mới. Khi đã xác nhận lưu thành công, xóa pending local và tải lại thống kê phiên. Không ghi thêm bản ghi vận động khi kết thúc phiên nếu lượt nghỉ trước đó đã được lưu. Nếu sau này bổ sung chỉnh sửa lịch sử phiên, chỉ cập nhật `focus_sessions` và trigger `set_focus_sessions_updated_at` chạy; không tự động sửa bản ghi nhật ký vận động độc lập ở bản đầu. Thống kê ngày/tuần phiên quy về ngày bắt đầu trong timezone hồ sơ (quy ước đơn giản; phiên xuyên ngày chưa chia nhỏ).

**Quy ước triển khai đã thống nhất:** nếu bắt đầu 08:00, làm việc đến 08:45, nghỉ dự kiến 5 phút nhưng xác nhận lúc 09:00 rồi làm việc đến 09:25, lưu phiên với 4200 giây tập trung, 900 giây nghỉ, 1 lượt nghỉ. Chỉ ghi 5 phút `activities` tại mốc kết thúc nghỉ dự kiến 08:50. Thời gian chờ xác nhận/lưu lượt nghỉ thuộc trạng thái nghỉ cho đến khi bộ đếm làm việc tiếp tục, không tự cộng vào phút vận động. Lượt nghỉ ngắn dưới một phút vẫn cộng thời gian nghỉ và số lượt nếu có thời lượng dương, không INSERT `activities`. Phiên đang chạy tiếp tục theo timestamp khi app đóng, không suy đoán mức độ tập trung thực tế. Cấu hình `focus_duration_minutes` (mục tiêu tham khảo) và `break_duration_minutes` được đọc từ cache profile lúc bắt đầu phiên; giữ nguyên trong toàn phiên. Bản đầu hỗ trợ xem/xóa phiên, chưa hỗ trợ sửa lịch sử; xóa phiên không xóa bản ghi vận động độc lập.

Ví dụ chi tiết trường hợp xác nhận muộn (cùng ngày 23/12/2026, UTC+7):

| Mốc giờ | Trạng thái | Tích lũy work | Tích lũy break | Ghi DB |
|---|---|---:|---:|---|
| 08:00 | Bắt đầu phiên | 0 | 0 | Chưa ghi |
| 08:45 | Bấm đứng nghỉ | 2700 giây | 0 | Chưa ghi |
| 08:50 | Hết 5 phút dự kiến nhưng chưa xác nhận | 2700 giây | 300 giây | Chưa ghi |
| 09:00 | Xác nhận và tiếp tục làm việc (giả sử lưu thành công ngay) | 2700 giây | 900 giây | INSERT activities: 5 phút standing, occurred_at = 08:50, source = focus_session |
| 09:25 | Kết thúc phiên | 4200 giây | 900 giây | INSERT focus_sessions: break_count = 1 |

Kiểm tra: 85 phút từ 08:00 đến 09:25 = 70 phút tập trung + 15 phút nghỉ. Nhật ký vận động chỉ tăng 5 phút do người dùng xác nhận, không phải 15 phút. Nếu người dùng không xác nhận, vẫn ở trạng thái nghỉ; hết giờ banner không tự biến thành bản ghi vận động. Không mặc định thời gian chờ xác nhận là thời gian tập trung.

**Phân tích các trường hợp đã thống nhất:**

| Tình huống | Xử lý local | Dữ liệu ghi Supabase |
|---|---|---|
| Bắt đầu/đang tập trung | Lưu mốc thời gian, cache cấu hình; không gửi tick | Chưa ghi focus_sessions |
| Bấm đứng nghỉ nhưng chưa xác nhận | Chuyển sang trạng thái nghỉ; hết giờ dự kiến vẫn chờ xác nhận | Chưa ghi activities chỉ vì hết giờ |
| Xác nhận nghỉ đủ 5 phút | Cộng thời gian nghỉ thực tế; ghi hoạt động standing | activities 5 phút, source focus_session |
| Xác nhận sớm sau 2 phút 40 giây | Cộng 160 giây nghỉ; làm tròn xuống số phút vận động | activities 2 phút; nếu dưới 1 phút thì không có dòng |
| Xác nhận muộn (08:50 → 09:00) | Tính cả thời gian chờ vào nghỉ; không coi là tập trung | activities chỉ 5 phút tại 08:50; khi kết thúc phiên mới có focus_sessions |
| Đóng app hoặc mất mạng | Khôi phục trạng thái theo timestamp/UID, giữ pending khi kết thúc | Retry cùng request_id, không tạo phiên trùng |
| Xóa phiên đã lưu | Xóa riêng phiên, tải lại thống kê | Không xóa activities của lượt nghỉ |

Không cần cột trạng thái running/paused trong DB vì phiên đang chạy là dữ liệu local. Không có bảng break riêng; nếu muốn đồng bộ đa thiết bị hoặc phân tích từng lượt nghỉ sau này mới mở rộng. Bảng phiên tập trung không xác nhận người dùng thực sự đã tập trung; chỉ biểu diễn thời lượng từ trạng thái timer.

## 4. Trigger và function hiện có (đã xác minh)

| Trigger | Function | Bảng | Khi nào chạy | Kết quả |
|---|---|---|---|---|
| `create_profile_after_signup` | `create_profile_for_new_user()` | `auth.users` | AFTER INSERT | Tạo profile với cấu hình mặc định |
| `set_profile_updated_at` | `set_profile_updated_at()` | `profiles` | BEFORE UPDATE | Dấu thời gian hồ sơ |
| `set_goals_updated_at` | `set_goals_updated_at()` | `goals` | BEFORE UPDATE | Dấu thời gian mục tiêu |
| `set_activities_updated_at` | `set_activities_updated_at()` | `activities` | BEFORE UPDATE | Dấu thời gian nhật ký vận động |
| `set_reminder_schedules_updated_at` | `set_reminder_schedules_updated_at()` | `reminder_schedules` | BEFORE UPDATE | Dấu thời gian sửa lịch |
| `set_water_logs_updated_at` | `set_updated_at()` | `water_logs` | BEFORE UPDATE | Dấu thời gian nhật ký nước |
| `set_focus_sessions_updated_at` | `set_updated_at()` | `focus_sessions` | BEFORE UPDATE | Dấu thời gian sửa phiên |

Ví dụ: lúc UPDATE `amount_ml` từ 250 sang 300, PostgreSQL đọc dòng hiện tại, kiểm tra quyền/policy, chạy trigger `set_water_logs_updated_at` trên dòng mới (`NEW`), kiểm tra ràng buộc và lưu phiên bản đã cập nhật. Function trả về `NEW`, vẫn giữ `id`, `request_id` và `created_at`. `now()` là thời điểm bắt đầu transaction PostgreSQL, không phải thời gian uống nước. INSERT dùng DEFAULT `now()`, không chạy trigger BEFORE UPDATE; DELETE không chạy trigger này. Các thao tác không khớp dòng không tạo bản ghi hay cập nhật timestamp.

Không thêm trigger tính Streak, cộng dồn lượng nước, gửi notification, tự tạo `goals` hay tự ghi phiên tập trung. Số phút/nước được tổng hợp từ nhật ký gốc; thông báo và timer dùng cơ chế native/local. Đây là quyết định đơn giản hóa kiến trúc.

Cả bảy trigger được xác minh có tgenabled = O; function tạo profile là SECURITY DEFINER, search_path rỗng, INSERT public.profiles(user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING; các function cập nhật thời gian đều đặt NEW.updated_at = now() và trả NEW. Không cần tạo lại 5 trigger/function cũ.

## 5. Tổng hợp dữ liệu giữa các bảng

Định hướng thống nhất ngày thống kê: đọc `profiles.time_zone` rồi xác định khoảng `[start, end)` của ngày/tuần/tháng tại timezone đó, chuyển mốc sang ISO UTC để lọc `timestamptz`. Không lấy mốc 00:00 UTC làm ngày tại Việt Nam. Mọi truy vấn chỉ đọc theo phiên đã xác thực. Ví dụ SDK dưới đây dùng các mốc `startIso`, `endIso` đã chuyển đổi đúng timezone:

```ts
const [activityResult, waterResult, sessionResult] = await Promise.all([
  supabase.from('activities').select('duration_minutes,activity_type,source,occurred_at')
    .gte('occurred_at', startIso).lt('occurred_at', endIso),
  supabase.from('water_logs').select('amount_ml,occurred_at')
    .gte('occurred_at', startIso).lt('occurred_at', endIso),
  supabase.from('focus_sessions').select('work_duration_seconds,break_duration_seconds,break_count,started_at')
    .gte('started_at', startIso).lt('started_at', endIso)
]);
// Xử lý từng error trước khi tính tổng; phân trang nếu vượt giới hạn trả dòng của API.
```

| Màn hình/chỉ số | Dữ liệu nguồn | Logic |
|---|---|---|
| Tổng phút vận động | `activities.duration_minutes` | SUM trong khoảng |
| Tổng nước uống | `water_logs.amount_ml` | SUM trong khoảng |
| Tiến độ | `goals` + hai tổng trên | Tổng/mục tiêu nếu có |
| Nhật ký | `activities`, `water_logs` | Hiển thị nhật ký; bộ lọc nâng cao có thể bổ sung |
| Thống kê phiên | `focus_sessions` | SUM số giây/n lượt, COUNT phiên |
| Streak | `activities` + `goals` | Giữ quy tắc hiện tại (ngưỡng 80% của mục tiêu vận động), không gộp với nước |
| Huy hiệu | Dữ liệu nhật ký | Đề xuất mở rộng: tính từ số ngày/chuỗi/thành tích, không cần bảng riêng ban đầu |
| Widget | Snapshot dữ liệu đã tải | Đề xuất mở rộng: chia sẻ snapshot với widget |
| Chia sẻ báo cáo | Các tổng và thống kê | Đề xuất mở rộng: xuất dữ liệu trên client |

Không cộng `focus_sessions.break_duration_seconds` vào `activities` để tính phút vận động; hai số liệu phục vụ mục đích khác nhau.

## 6. Bàn giao và thứ tự tích hợp

| Người phụ trách | Dữ liệu/API | Vai trò tích hợp / kiểm thử tiếp |
|---|---|---|
| TV1 — Dashboard/UI | profiles, goals, activities, water_logs, focus_sessions | Thẻ mục tiêu, thống kê nước/phiên, lịch thành tích, timezone |
| TV2 — Auth/DB | Toàn bộ schema | Migration, quyền cơ bản, form hồ sơ/mục tiêu, OpenAPI, types, OAuth nếu chốt |
| TV3 — Nhật ký | activities, water_logs | Form Zod, phân loại, lịch sử, sửa/xóa, retry |
| TV4 — Notifications | reminder_schedules, profiles, activities, water_logs | Đọc loại lịch, sinh trigger native, category/water action, snooze, Quiet Hours, đồng bộ |
| TV5 — Phiên tập trung/kiểm thử | focus_sessions, profiles, activities | Cấu hình timer, lưu local/pending, kết thúc phiên, các test tích hợp |
| TV6 — Báo cáo/chia sẻ | Nhật ký và dữ liệu tổng hợp | ERD, mô tả API, export/report, video và bằng chứng demo |



Code liên quan hiện có trong nhánh làm việc (đường dẫn tương đối `src/features/`):

| Nhóm | File/thư mục |
|---|---|
| Hồ sơ, đăng nhập | profile/profile.service.ts, ProfileCard.tsx, profileSchema.ts; auth/providers/AuthProvider.tsx, auth/screens/AuthTestScreen.tsx |
| Mục tiêu | goals/goals.service.ts, GoalsCard.tsx, goalsSchema.ts |
| Vận động | activity-log/activityRepo.ts, activitySchema.ts, components và screens |
| Nhắc nhở | reminders/reminder-schema.ts, services/reminder-api.ts, reminder-scheduler.ts, notification-actions.ts, notification-setup.ts |
| Nước | water-log/waterRepo.ts, waterSchema.ts, WaterProgressCard.tsx, WaterLogScreen.tsx, useWaterDay.ts |
| Tập trung | focus-session/focusSessionRepo.ts, focusSessionSchema.ts, focusTimer.ts, FocusProgressCard.tsx, FocusSessionListScreen.tsx, useFocusDay.ts; dashboard/components/DeskSessionCard.tsx |
| Home và hợp đồng | dashboard/screens/HomeScreen.tsx; docs/api/openapi.yaml |

Tiếp theo: nhóm kiểm thử với Supabase thật và thiết bị, tinh chỉnh giao diện, cập nhật hợp đồng API nếu có thay đổi, tích hợp vào staging sau khi nghiệm thu. Không cần thêm backend riêng cho các CRUD đã thiết kế.

## 7. Quyết định phạm vi và phần còn mở

| Đã thống nhất | Chưa cần / cần kiểm thử tiếp |
|---|---|
| profiles lưu focus/break/snooze và quiet_hours; default 45/5/5 và [] | Không thêm bảng user_settings |
| Goals đặt độc lập, NULL = chưa đặt; trong Profile | Lịch sử mục tiêu và streak theo mục tiêu quá khứ chưa cần |
| Activities phân loại loại và nguồn; source bất biến | Không cần danh mục vận động hoặc liên kết FK tới phiên/notification |
| Lịch fixed/interval và activity/water; lịch interval và quiet_hours hỗ trợ qua nửa đêm; hoãn dời tới phút được phép | Chưa tự đồng bộ scheduler theo timezone profile; cần kiểm thử iOS/Android, chuyển Chủ nhật sang thứ Hai và lịch cũ |
| Nước có ghi nhanh và action 250/500; tổng tính từ log | Không cần bảng tổng ngày hay cấu hình lượng nước mặc định riêng |
| Phiên lưu local khi chạy, DB lưu khi kết thúc; vận động đứng nghỉ có xác nhận riêng; xóa phiên không xóa activities | Chưa có đồng bộ phiên đang chạy đa thiết bị hoặc chỉnh sửa phiên từ UI |
| Avatar đã có cột, chưa có bucket avatars (đã kiểm tra) | Upload ảnh, widget, huy hiệu nâng cao, export và tối ưu DB ngoài phạm vi hiện tại |

Không cần tạo `achievements`, `daily_statistics`, `weekly_statistics`, `notification_history`, `exercise_library`, `user_settings`, `goal_history`, Cron hoặc Edge Function chỉ để hỗ trợ các chức năng trên.

# Phần II — SQL đã bổ sung và kiểm thử

## 8. SQL bổ sung từ schema seminar ban đầu

**Script tái dựng từ baseline chưa mở rộng, đã cập nhật cấu trúc mới ngày 25/12/2026. Quyền quiet_hours cần xác nhận riêng trên database hiện tại.** Chia thành nhóm A–J theo thứ tự phụ thuộc. Các lệnh CREATE không có tính idempotent. Không thực thi lại trên project đang dùng.

```sql
BEGIN;

-- A. profiles: bổ sung tùy chọn, giữ trigger hiện có
ALTER TABLE public.profiles
    ADD COLUMN focus_duration_minutes integer NOT NULL DEFAULT 45,
    ADD COLUMN break_duration_minutes integer NOT NULL DEFAULT 5,
    ADD COLUMN snooze_minutes integer NOT NULL DEFAULT 5,
    ADD COLUMN quiet_hours jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD CONSTRAINT profiles_quiet_hours_check
        CHECK (jsonb_typeof(quiet_hours) = 'array'),
    ADD CONSTRAINT profiles_focus_duration_check
        CHECK (focus_duration_minutes BETWEEN 1 AND 1440),
    ADD CONSTRAINT profiles_break_duration_check
        CHECK (break_duration_minutes BETWEEN 1 AND 1440),
    ADD CONSTRAINT profiles_snooze_minutes_check
        CHECK (snooze_minutes BETWEEN 1 AND 1440);

-- B. goals: cho phép hai mục tiêu thiết lập độc lập
-- CHECK daily_target_minutes hiện có vẫn giữ nguyên; NULL được phép.
ALTER TABLE public.goals
    ALTER COLUMN daily_target_minutes DROP NOT NULL,
    ALTER COLUMN daily_target_minutes DROP DEFAULT,
    ADD COLUMN daily_water_target_ml integer,
    ADD CONSTRAINT goals_daily_water_target_check
        CHECK (daily_water_target_ml > 0);

-- C. activities: bổ sung loại và nguồn, không suy đoán dữ liệu cũ
ALTER TABLE public.activities
    ADD COLUMN activity_type text NOT NULL DEFAULT 'other',
    ADD COLUMN source text NOT NULL DEFAULT 'unknown',
    ADD CONSTRAINT activities_type_check
        CHECK (activity_type IN ('walk', 'stretch', 'standing', 'other')),
    ADD CONSTRAINT activities_source_check
        CHECK (source IN ('manual', 'notification', 'focus_session', 'unknown'));

-- D. reminder_schedules: giữ local_time và các cấu hình cũ
ALTER TABLE public.reminder_schedules
    ADD COLUMN reminder_type text NOT NULL DEFAULT 'activity',
    ADD COLUMN schedule_type text NOT NULL DEFAULT 'fixed',
    ADD COLUMN end_time time,
    ADD COLUMN interval_minutes integer,
    ADD CONSTRAINT reminders_type_check
        CHECK (reminder_type IN ('activity', 'water')),
    ADD CONSTRAINT reminders_schedule_type_check
        CHECK (schedule_type IN ('fixed', 'interval')),
    ADD CONSTRAINT reminders_schedule_shape_check CHECK (
        (schedule_type = 'fixed'
          AND end_time IS NULL AND interval_minutes IS NULL)
        OR
        (schedule_type = 'interval'
          AND end_time IS NOT NULL AND interval_minutes IS NOT NULL
          AND end_time <> local_time AND end_time < time '24:00:00'
          AND interval_minutes BETWEEN 1 AND 1440)
    );

-- E. Nhật ký nước uống
CREATE TABLE public.water_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE CASCADE,
    amount_ml integer NOT NULL CHECK (amount_ml > 0),
    occurred_at timestamptz NOT NULL,
    source text NOT NULL DEFAULT 'manual'
        CHECK (source IN ('manual', 'notification')),
    request_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT water_logs_user_request_uniq UNIQUE (user_id, request_id)
);

-- F. Lịch sử phiên tập trung
CREATE TABLE public.focus_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE CASCADE,
    started_at timestamptz NOT NULL,
    ended_at timestamptz NOT NULL,
    work_duration_seconds integer NOT NULL CHECK (work_duration_seconds >= 0),
    break_duration_seconds integer NOT NULL DEFAULT 0
        CHECK (break_duration_seconds >= 0),
    break_count integer NOT NULL DEFAULT 0 CHECK (break_count >= 0),
    request_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT focus_sessions_valid_dates CHECK (ended_at >= started_at),
    CONSTRAINT focus_sessions_user_request_uniq UNIQUE (user_id, request_id)
);

-- Chỉ mục cơ bản theo truy vấn nhật ký của từng người dùng
CREATE INDEX water_logs_user_occurred_at_idx
    ON public.water_logs (user_id, occurred_at);
CREATE INDEX focus_sessions_user_started_at_idx
    ON public.focus_sessions (user_id, started_at);

-- G. Function dùng chung và hai trigger mới
CREATE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

CREATE TRIGGER set_water_logs_updated_at
BEFORE UPDATE ON public.water_logs
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_focus_sessions_updated_at
BEFORE UPDATE ON public.focus_sessions
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- H. Quyền tối thiểu để app gọi Data API.
-- Giữ nguyên policy và GRANT cũ, chỉ bổ sung các cột mới và sửa quyền hồ sơ.
GRANT SELECT (focus_duration_minutes, break_duration_minutes, snooze_minutes, quiet_hours)
    ON public.profiles TO authenticated;
GRANT UPDATE (display_name, avatar_url, birth_date, time_zone,
              focus_duration_minutes, break_duration_minutes, snooze_minutes, quiet_hours)
    ON public.profiles TO authenticated;

GRANT SELECT (daily_water_target_ml) ON public.goals TO authenticated;
GRANT INSERT (daily_water_target_ml), UPDATE (daily_water_target_ml)
    ON public.goals TO authenticated;

GRANT SELECT (activity_type, source), INSERT (activity_type, source)
    ON public.activities TO authenticated;
GRANT UPDATE (activity_type) ON public.activities TO authenticated;
-- source là thông tin nguồn ban đầu, không cho thay đổi khi sửa nhật ký.

GRANT SELECT (reminder_type, schedule_type, end_time, interval_minutes),
      INSERT (reminder_type, schedule_type, end_time, interval_minutes),
      UPDATE (reminder_type, schedule_type, end_time, interval_minutes)
    ON public.reminder_schedules TO authenticated;

-- I. RLS và quyền cơ bản trên hai bảng mới
ALTER TABLE public.water_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_sessions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.water_logs, public.focus_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.water_logs, public.focus_sessions TO authenticated;
GRANT INSERT (amount_ml, occurred_at, source, request_id),
      UPDATE (amount_ml, occurred_at)
    ON public.water_logs TO authenticated;
GRANT INSERT (started_at, ended_at, work_duration_seconds,
              break_duration_seconds, break_count, request_id),
      UPDATE (started_at, ended_at, work_duration_seconds,
              break_duration_seconds, break_count)
    ON public.focus_sessions TO authenticated;

CREATE POLICY water_logs_select_own ON public.water_logs
    FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY water_logs_insert_own ON public.water_logs
    FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY water_logs_update_own ON public.water_logs
    FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY water_logs_delete_own ON public.water_logs
    FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

CREATE POLICY focus_sessions_select_own ON public.focus_sessions
    FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY focus_sessions_insert_own ON public.focus_sessions
    FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY focus_sessions_update_own ON public.focus_sessions
    FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY focus_sessions_delete_own ON public.focus_sessions
    FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- J. Thu hồi quyền ngoài CRUD không cần trên hồ sơ
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM anon, authenticated;

COMMIT;
```

**Ghi chú:** SQL ở trên là script tái dựng phần thay đổi trên schema seminar ban đầu (4 bảng, các quyền/policy cũ và 5 trigger đã tồn tại), không phải lịch sử từng lệnh người phụ trách thực tế đã chạy. Script đã được cập nhật theo thiết kế ngày 25/12/2026; quyền cột quiet_hours vẫn cần xác nhận trên project hiện hành. Các đối tượng nền đã được đối chiếu ở mốc kiểm tra trước đó. Không chạy lại trên Supabase hiện tại, vì ADD COLUMN/CREATE TABLE/CREATE POLICY sẽ xung đột với đối tượng đã có. `DROP DEFAULT` chỉ loại default của mục tiêu vận động (hiện không có default). Script giả định schema public đã được expose qua Data API; sao lưu và kiểm tra trạng thái môi trường trước khi áp dụng trên một project cũ khác.

### 8.1. Thay đổi từ bản đã có Quiet Hours theo từng lịch

Phần này ghi lại SQL chuyển đổi cho project đã có các bảng mở rộng. Không chạy lại toàn bộ mục 8. Trên project hiện tại đã xác nhận trước đó cột và constraint mới; chỉ chạy phần còn thiếu sau khi kiểm tra metadata. Đoạn DROP xóa dữ liệu giờ yên lặng cũ vĩnh viễn, không tự sao chép sang profile. Không dùng CASCADE để xóa các đối tượng phụ thuộc ngoài phạm vi.

```sql
BEGIN;

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS quiet_hours jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_quiet_hours_check;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_quiet_hours_check
        CHECK (jsonb_typeof(quiet_hours) = 'array');

ALTER TABLE public.reminder_schedules
    DROP CONSTRAINT IF EXISTS reminders_quiet_hours_check,
    DROP COLUMN IF EXISTS quiet_start_time,
    DROP COLUMN IF EXISTS quiet_end_time;

ALTER TABLE public.reminder_schedules
    DROP CONSTRAINT IF EXISTS reminders_schedule_shape_check;
ALTER TABLE public.reminder_schedules
    ADD CONSTRAINT reminders_schedule_shape_check CHECK (
        (schedule_type = 'fixed'
          AND end_time IS NULL AND interval_minutes IS NULL)
        OR
        (schedule_type = 'interval'
          AND end_time IS NOT NULL AND interval_minutes IS NOT NULL
          AND end_time <> local_time AND end_time < time '24:00:00'
          AND interval_minutes BETWEEN 1 AND 1440)
    );

GRANT SELECT (quiet_hours), UPDATE (quiet_hours)
    ON public.profiles TO authenticated;

COMMIT;
```

`ADD COLUMN IF NOT EXISTS` không sửa kiểu/default/nullable nếu cột đã tồn tại sai cấu trúc; cần đối chiếu truy vấn mục 9 trước khi dùng script trên môi trường khác. Không tạo bảng, trigger hoặc function mới trong đợt thay đổi này. Các trigger cập nhật timestamp và policy sở hữu hiện có tiếp tục áp dụng.

Nếu schema đã đúng và chỉ thiếu quyền lưu hồ sơ, chỉ cần chạy:

```sql
GRANT SELECT (quiet_hours), UPDATE (quiet_hours)
ON public.profiles TO authenticated;
```

## 9. Truy vấn kiểm tra và checklist nghiệm thu

**Metadata schema, trigger, policy, quyền và index đã được kiểm tra trực tiếp ngày 23/12/2026 bằng các SELECT catalog tương đương.** Các test API và thiết bị dưới đây là checklist nghiệm thu, không phải kết quả test live.

```sql
-- Cột mới phải có quyền đọc và sửa: cả hai kết quả phải true.
SELECT has_column_privilege('authenticated', 'public.profiles', 'quiet_hours', 'SELECT') AS can_read,
       has_column_privilege('authenticated', 'public.profiles', 'quiet_hours', 'UPDATE') AS can_update;

-- Xác nhận danh sách bảng và RLS: kỳ vọng 6 bảng public nghiệp vụ, đều bật.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
  AND c.relname IN ('profiles', 'goals', 'activities', 'reminder_schedules',
                    'water_logs', 'focus_sessions')
ORDER BY c.relname;

-- Xác nhận 7 trigger nghiệp vụ, tgenabled = 'O' là enabled mặc định.
SELECT n.nspname AS schema_name, c.relname AS table_name,
       t.tgname, t.tgenabled, pg_get_triggerdef(t.oid) AS definition
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal
  AND (n.nspname = 'public' OR (n.nspname = 'auth' AND c.relname = 'users'))
ORDER BY n.nspname, c.relname, t.tgname;

-- Kiểm tra mục tiêu nước và quyền sửa hồ sơ mới.
SELECT table_name, column_name, privilege_type
FROM information_schema.column_privileges
WHERE table_schema = 'public' AND grantee = 'authenticated'
  AND table_name IN ('profiles', 'goals', 'activities', 'reminder_schedules',
                     'water_logs', 'focus_sessions')
ORDER BY table_name, privilege_type, column_name;

-- Kiểm tra cột, default, nullable
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('profiles', 'goals', 'activities', 'reminder_schedules',
                     'water_logs', 'focus_sessions')
ORDER BY table_name, ordinal_position;

-- Kiểm tra policy, index, quyền TRUNCATE
SELECT tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname = 'public'
AND tablename IN ('profiles','goals','activities','reminder_schedules','water_logs','focus_sessions')
ORDER BY tablename, policyname;

SELECT tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public'
AND tablename IN ('profiles','goals','activities','reminder_schedules','water_logs','focus_sessions')
ORDER BY tablename, indexname;

SELECT c.relname AS table_name,
       has_table_privilege('anon', c.oid, 'TRUNCATE') AS anon_truncate,
       has_table_privilege('authenticated', c.oid, 'TRUNCATE') AS authenticated_truncate
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
AND c.relname IN ('profiles','goals','activities','reminder_schedules','water_logs','focus_sessions');

-- Kiểm tra ràng buộc
SELECT c.relname AS table_name, k.conname, k.convalidated, pg_get_constraintdef(k.oid)
FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
AND c.relname IN ('profiles','goals','activities','reminder_schedules','water_logs','focus_sessions')
ORDER BY c.relname, k.conname;
```

Sau đó dùng hai tài khoản thử A/B gọi Data API (Postman hoặc SDK), không cung cấp token trong báo cáo. Tạo riêng dữ liệu test trên môi trường thống nhất, dọn chính bản ghi thử sau khi xong nếu được phép.

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| DB01 | Đăng ký tài khoản mới | Profile có default cấu hình, không tự sinh goals |
| DB02 | A sửa hồ sơ | UPDATE đúng một dòng, timestamp mới |
| DB03 | A chỉ đặt mục tiêu nước | INSERT goals thành công, mục tiêu vận động NULL |
| DB04 | A đặt thêm mục tiêu vận động | UPDATE cùng dòng, không tạo dòng thứ hai |
| DB05 | Ghi hoạt động bằng client cũ | Default other/unknown, chức năng cũ vẫn ghi được |
| DB06 | Ghi loại/source không hợp lệ | CHECK constraint từ chối |
| DB07 | Ghi nước 250 rồi sửa thành 300 | Tổng đổi chính xác, updated_at được cập nhật |
| DB08 | Ghi nước 0 hoặc âm | CHECK constraint từ chối |
| DB09 | Gửi hai lần cùng request_id nước/phiên của A | Tối đa một dòng mỗi bảng; lần trùng bị UNIQUE từ chối |
| DB10 | Lịch interval thiếu end_time hoặc interval_minutes | CHECK constraint từ chối |
| DB11 | quiet_hours là object hoặc NULL; phần tử mảng thiếu end_time | DB từ chối object/NULL; app từ chối phần tử thiếu end_time, CHECK DB không kiểm tra sâu phần tử |
| DB12 | Chuyển interval về fixed, xóa end_time và interval | UPDATE thành công, DB giữ cấu trúc hợp lệ |
| DB13 | Lịch 08:00–17:00 và Quiet Hours 12:00–13:00 | Scheduler mới bỏ mốc 12:00; kiểm chứng trên thiết bị |
| DB14 | Phiên có ended_at trước started_at hoặc duration âm | CHECK constraint từ chối |
| DB15 | B lấy/sửa/xóa dữ liệu A bằng ID đã biết | Không lộ/không đổi dòng của A; tùy thao tác có thể trả rỗng hoặc lỗi |
| DB16 | Client cố gửi user_id của B khi INSERT | Quyền cột/RLS từ chối |
| DB17 | UPDATE nhật ký nước/phiên ở transaction sau | updated_at tăng, created_at giữ nguyên |
| DB18 | Ghi nghỉ 5 phút và kết thúc phiên | Tổng vận động chỉ cộng một lần |
| DB19 | Mất mạng khi lưu, sau đó retry | App báo chưa lưu, dùng ID cũ; không tạo dòng trùng |
| DB20 | Client còn gửi quiet_start_time/quiet_end_time sau khi xóa cột | Yêu cầu lỗi cột không tồn tại; phải nâng cấp client |
| DB21 | Profile có nhiều khung, khung tắt, khung 22:00–06:00 | Chỉ khung bật được áp dụng, 06:00 được phép nhắc |
| DB22 | Lịch Chủ nhật 23:00–01:00, mỗi 30 phút | 2 mốc Chủ nhật và 3 mốc thứ Hai nếu không bị giờ yên lặng chặn |
| DB23 | Lịch interval có giờ đầu bằng giờ cuối | App và CHECK từ chối |
| DB24 | Chỉ đổi tên rồi lưu profile có quiet_hours | Lưu thành công khi đủ quyền cột; nếu thiếu quyền, hiển thị lỗi rõ ràng |
| DB25 | Hoãn rơi vào các khung chồng lấn hoặc phủ cả ngày | Dời tới phút được phép; không đặt lượt hoãn nếu cả ngày bị chặn |

## 10. Phụ lục — Ảnh đại diện (chưa triển khai, SQL đề xuất)

Lần kiểm tra hiện tại xác nhận chưa có bucket avatars. Nếu nhóm chốt ảnh đại diện, tạo bucket riêng `avatars` bằng Storage Dashboard hoặc Storage API, không dùng SQL INSERT vào bảng metadata `storage.buckets`. Chọn bucket private để người dùng tải/đọc ảnh của chính mình. Quy ước object path: `<user_id>/avatar.<ext>` hoặc tên file riêng trong folder UID. Lưu object path trong `profiles.avatar_url` (tên cột cũ giữ nguyên), không lưu signed URL ngắn hạn; dùng SDK tạo signed URL khi hiển thị. Nếu nhóm muốn ảnh công khai, quyết định riêng trước khi cấu hình.

SQL policy riêng dự kiến (chỉ chạy sau khi tạo bucket private và chốt quy ước folder):

```sql
CREATE POLICY avatars_select_own ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY avatars_insert_own ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY avatars_update_own ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text)
WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY avatars_delete_own ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
```

Kịch bản: chọn ảnh → upload vào `avatars/<UID>/...` bằng phiên người dùng → khi upload thành công cập nhật `profiles.avatar_url` → `set_profile_updated_at` chạy → đọc lại path, tạo signed URL để hiển thị. B không được truy cập object path của A bằng phiên B. Xóa tài khoản qua Auth không tự động xóa file Storage chỉ bằng FK bảng nghiệp vụ; cần quy trình dọn file riêng nếu triển khai xóa tài khoản.
