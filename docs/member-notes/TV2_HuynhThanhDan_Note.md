# NHẬT KÝ CÔNG VIỆC & BÁO CÁO CÁ NHÂN - TV2

> Cập nhật ngày 20/12/2026. Tóm tắt từ [báo cáo backend](../../../note/baocao.md), bổ sung thay đổi xác nhận đăng ký và quên mật khẩu bằng OTP thay cho deep link. Kết quả Cloud/Postman lịch sử ghi theo xác nhận người thực hiện; OTP Cloud và trên thiết bị thật cần nghiệm thu sau khi TV2 cấu hình SMTP và mẫu email.

## 1. Thông tin chung

- **Họ và tên:** Huỳnh Thanh Dân
- **Mã số sinh viên:** 23520220
- **Vai trò phụ trách (TV1 - TV6):** TV2 — xác thực, backend, database và quyền truy cập dữ liệu theo tài khoản.
- **Các thư mục/file phụ trách:** `src/features/auth/`, `src/services/supabase.ts`, `src/env.d.ts`, `docs/api/`; phối hợp cấu hình `.env`, tích hợp `App.tsx` và các bài kiểm thử Auth trong `tests/`.
- **Nền tảng backend:** Supabase Auth, PostgreSQL và Supabase Data API. App gọi SDK dùng chung; Supabase quản lý tài khoản và phiên, database thực thi ràng buộc và quyền sở hữu.
- **Phạm vi bàn giao:** Đăng ký, đăng nhập, khôi phục/làm mới phiên, đăng xuất; thiết kế bốn bảng nghiệp vụ; hợp đồng API và hướng dẫn tích hợp cho TV1/TV3/TV4.

## 2. Ánh xạ Kiến thức Môn học (Slide / Bài giảng áp dụng)

| Chức năng / Kỹ thuật đã cài đặt | Áp dụng từ Slide / Bài giảng nào? | Giải thích ngắn gọn cách áp dụng trong code |
| :--- | :--- | :--- |
| Component, state và lifecycle | Bài 02 — React Native Fundamentals | Form dùng state lưu nhập liệu; Provider đăng ký sự kiện, khôi phục phiên và cleanup khi tháo component. |
| Form trên thiết bị di động | Bài 03 — Core Components, Layout, Styling and Responsive UI; bài 06, mục 6.4 | Dùng `TextInput`, che mật khẩu, khóa nút khi gửi; tận dụng `ScreenContainer` có safe area, cuộn và xử lý bàn phím. |
| Trạng thái dùng chung và lớp truy cập API | Bài 05 — State Management and Networking | `AuthProvider` giữ trạng thái dùng chung; `useAuth()` đọc Context; service và client Supabase tách khỏi giao diện Auth. |
| Validation và lỗi form | Bài 06, mục 6.2–6.4 | Kiểm tra dữ liệu bắt buộc, định dạng email đăng ký/khôi phục và hai mật khẩu khớp nhau; ánh xạ lỗi tiếng Việt. Form hiện dùng `useState`, chưa dùng React Hook Form/Zod. |
| Vòng đời xác thực và phiên | Bài 06, mục 6.5–6.7 | Khôi phục phiên, nhận sự kiện Auth, giao SDK quản lý token/refresh; chặn thao tác đồng thời và kết quả khôi phục cũ. |
| Phân biệt xác thực và phân quyền | Bài 06, mục 6.1 và 6.6 | Supabase Auth xác thực tài khoản; database dùng GRANT và RLS theo UID để giới hạn thao tác và dữ liệu từng người. |
| Xác minh OTP và chuyển biểu mẫu | Bài 04 — Navigation; bài 06 về xác thực và phiên | OTP nhập trực tiếp trong app, `verifyOtp()` tạo phiên xác minh tạm. Chỉ mở form đặt mật khẩu sau khi OTP recovery hợp lệ; không chuyển vào Trang chủ. Luồng PKCE/deep link Auth cũ đã được thay thế ngày 20/12. |
| Kiểm thử lỗi và trạng thái phiên | Bài 06, mục 6.12 | Có test mock cho thao tác đồng thời, khôi phục trả muộn, logout lỗi mạng và recovery; tách kết quả này khỏi kiểm thử Cloud/thiết bị thật. |

## 3. Các Thư viện & Cấu hình đã thực hiện

### 3.1. Thư viện sử dụng

- `@supabase/supabase-js`: tạo client, gọi Auth và truy vấn Data API; SDK quản lý token và sự kiện phiên.
- `@react-native-async-storage/async-storage`: lưu phiên trên mobile theo cấu hình hiện tại. **Chưa chuyển sang SecureStore.**
- `react-native-url-polyfill/auto`: bổ sung API URL cho React Native.
- React Context và hooks: chia sẻ session/user, trạng thái thao tác và lỗi; `useRef` chặn thao tác lặp ngay lập tức.
- React Native `AppState`: bật auto refresh khi app hoạt động, dừng khi về nền trên mobile.
- `expo-linking`: vẫn dùng cho các deep link điều hướng nghiệp vụ/notification của app; hai luồng Auth mới không cần callback URL.
- Jest và `@testing-library/react-native`: kiểm thử logic Provider và thao tác trên form.

### 3.2. Cấu hình client và Auth

- `.env` cung cấp `EXPO_PUBLIC_SUPABASE_URL` và `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Không đưa service_role key, mật khẩu tài khoản hoặc credential SMTP vào app.
- `supabase` trong `src/services/supabase.ts` vẫn quản lý phiên đăng nhập chính: `persistSession: true`, `autoRefreshToken: true`, `flowType: 'pkce'`, `detectSessionInUrl: false`.
- `otpSupabase` là client xác minh email riêng, cùng project/publishable key nhưng dùng `storageKey: 'littlesteps-email-otp'`, `persistSession: false`, `autoRefreshToken: false`, `detectSessionInUrl: false`, `flowType: 'implicit'`. Phiên tạm chỉ nằm trong bộ nhớ, không ghi đè phiên đăng nhập chính hoặc được phục hồi khi mở lại app. Không đăng ký listener OTP vào Context phiên chính. Khi đóng app/reload giữa luồng, yêu cầu OTP lại.
- `auth.service.ts` đóng gói đăng ký/đăng nhập/đăng xuất và recovery; `AuthOperationError` chuẩn hóa lỗi để UI xử lý.
- `AuthProvider` dùng `getSession()` và `onAuthStateChange` của client chính; `runOperation()` chặn thao tác Auth đồng thời. `otpChallenge` giữ email và mục đích `signup`/`recovery`; `recoveryUserId` và `passwordRecovery` giới hạn cập nhật mật khẩu sau xác minh recovery. `busy` trên form khóa giao diện trong lúc xử lý.
- Logout dùng `scope: 'local'`. Phiên local có thể đã bị xóa dù request thu hồi server gặp lỗi mạng; access token đã phát có thể còn hiệu lực đến khi hết hạn.
- Biến `EXPO_PUBLIC_SESSION_MAX_AGE_MS` trong mẫu env chưa được Auth sử dụng; chưa có cơ chế bắt đăng nhập lại sau 15 phút theo biến này.

### 3.3. Database, ràng buộc và quyền

| Bảng | Vai trò / ràng buộc chính | Quyền app theo thiết kế |
| :--- | :--- | :--- |
| `profiles` | Một hồ sơ mỗi UID; tên, avatar, ngày sinh, múi giờ và dấu thời gian | Đọc hồ sơ của mình; sửa `display_name`, `avatar_url`, `birth_date`, `time_zone`. Hồ sơ do trigger tạo. |
| `goals` | Một mục tiêu hiện tại mỗi UID; số phút từ 1–1440 | Đọc, tạo và sửa mục tiêu của mình; chưa cấp DELETE. |
| `activities` | Nhật ký có số phút 1–1440, thời điểm, ghi chú; UNIQUE `(user_id, request_id)` | Đọc/thêm/sửa/xóa hoạt động của mình. UPDATE chỉ nhận `duration_minutes`, `occurred_at`, `note`. |
| `reminder_schedules` | Giờ địa phương nhỏ hơn 24:00; 1–7 ngày hợp lệ, không rỗng/trùng/null; trạng thái bật/tắt | Đọc/thêm/sửa/xóa lịch của mình; chỉ ghi các trường cấu hình lịch. |

- Bốn bảng liên kết tới `auth.users.id`; khóa ngoại dùng `ON DELETE CASCADE`. UID của ba bảng nghiệp vụ lấy mặc định `auth.uid()`.
- Bật RLS, thu hẹp quyền `anon`; cấp quyền bảng/cột cho `authenticated`. Policy kiểm tra `user_id = (select auth.uid())`.
- Trigger `create_profile_after_signup` sinh hồ sơ khi tạo tài khoản. Hàm dùng `SECURITY DEFINER`, `search_path = ''` và tên bảng đầy đủ.
- Các trigger `BEFORE UPDATE` tự đặt `updated_at` trên bốn bảng. Không tạo trigger DELETE riêng cho thao tác xóa hoạt động.
- Có chỉ mục hoạt động theo `(user_id, occurred_at)` và lịch theo `user_id`.
- OpenAPI **0.3.0** mô tả **16 thao tác trên 7 đường dẫn**, gồm đăng ký và sửa/xóa hoạt động. Các endpoint gửi lại/xác minh OTP và recovery chưa được bổ sung vào bản hợp đồng này; tài liệu `docs/api/INTEGRATION.md` cũ chưa đồng bộ luồng OTP, tham khảo mục 4.1–4.2 của ghi chú này.
- Báo cáo đã lưu SQL cấu trúc/trigger và phần quyền UPDATE/DELETE hoạt động; chưa có đầy đủ lệnh GRANT/CREATE POLICY để dựng lại cả bốn bảng từ đầu.

### 3.4. Cấu hình email OTP của LittleSteps (TV2 thực hiện thủ công)

**Giữ bật Confirm email** trong Authentication → Sign In / Providers → Email. OTP vẫn là xác nhận quyền truy cập hộp thư. Nếu tắt Confirm email, Supabase có thể tạo session ngay khi `signUp()`; app mới phát hiện và đóng phiên tạm, báo lỗi cấu hình. Không thêm cột, bảng OTP, Trigger, RLS hay function mới: Supabase Auth sinh, gửi, hết hạn và kiểm tra mã.

**Trạng thái 20/12:** code đã đổi sang OTP; cấu hình Supabase chưa được sửa. Ảnh Dashboard hiện thông báo `Set up custom SMTP to edit templates`. Project Free được tạo sau 03/06/2026 cần Custom SMTP hoặc Send Email Hook để chỉnh mẫu email (hoặc gói trả phí). Custom SMTP hoạt động trên Free, không cần nâng cấp Supabase chỉ để chỉnh mẫu. Dịch vụ gửi mặc định còn giới hạn người nhận trong team và 2 thư/giờ/project.

#### Bước 1 — Cấu hình Custom SMTP

1. Chọn dịch vụ email transactional. Ví dụ Resend: đăng ký tài khoản, thêm domain gửi thư do nhóm sở hữu, xác minh DNS theo hướng dẫn và tạo API key quyền gửi mail. Nếu chưa có domain, có thể dùng một Gmail thử nghiệm riêng (nếu tài khoản cho phép App Password) hoặc nhà cung cấp SMTP mà nhóm đã có; không dùng tài khoản chính nếu không cần.
2. Supabase Dashboard → Authentication → Emails → SMTP Settings → Enable custom SMTP (hoặc nút Set up SMTP).
3. Điền Sender name `LittleSteps`, Sender email là địa chỉ đã được nhà cung cấp cho phép. Ví dụ với Resend: `noreply@<domain-da-xac-minh>`, Host `smtp.resend.com`, Port `587`, Username `resend`, Password là API key gửi thư. Nếu dùng Gmail thử nghiệm: bật 2-Step Verification, tạo App Password tại https://myaccount.google.com/apppasswords (nếu có), dùng email Gmail làm sender/username, Host `smtp.gmail.com`, Port `587` (STARTTLS), Password là App Password; không dùng mật khẩu đăng nhập Gmail. Gmail có chính sách/hạn mức riêng, không bảo đảm thích hợp để gửi mail production.
4. Giữ khoảng cách gửi tối thiểu 60 giây (nếu Dashboard có mục này), lưu cấu hình. SMTP credentials chỉ lưu tại Dashboard, tuyệt đối không đưa vào `.env` EXPO_PUBLIC, code, Git hoặc ảnh công khai.

#### Bước 2 — Sửa hai email template

Authentication → Emails → Templates → **Confirm sign up**. Điền Subject `LittleSteps - Mã xác nhận đăng ký`, Body HTML:

```html
<h2>Xác nhận đăng ký LittleSteps</h2>
<p>Nhập mã sau vào ứng dụng LittleSteps để xác nhận tài khoản:</p>
<p style="font-size:24px;font-weight:bold">{{ .Token }}</p>
<p>Không chia sẻ mã này. Nếu bạn không yêu cầu đăng ký, hãy bỏ qua email.</p>
```

Lưu rồi mở **Reset password**. Điền Subject `LittleSteps - Mã đặt lại mật khẩu`, Body HTML:

```html
<h2>Đặt lại mật khẩu LittleSteps</h2>
<p>Nhập mã sau vào màn hình khôi phục mật khẩu trong ứng dụng:</p>
<p style="font-size:24px;font-weight:bold">{{ .Token }}</p>
<p>Không chia sẻ mã này. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email.</p>
```

Lưu cả hai. Không dùng `{{ .ConfirmationURL }}` trong hai mẫu mới để người dùng chỉ nhập OTP. Không sửa Magic link or OTP (dùng cho đăng nhập không mật khẩu, không thuộc thiết kế này). Tab Security trong ảnh là thông báo sau khi đổi mật khẩu/email, không phải nơi cấu hình OTP; có thể bật Password changed để gửi cảnh báo nếu nhóm muốn, nhưng chưa cần cho luồng này và sẽ phát sinh email.

#### Bước 3 — OTP và hạn mức

- Authentication → Sign In / Providers → Email: nếu có tùy chọn Email OTP Length, đề xuất 6 chữ số; giao diện chấp nhận từ 6 đến 10 chữ số để phù hợp cấu hình server. Có thể giữ thời hạn hiện tại hoặc đặt Email OTP Expiration 600 giây (10 phút) nếu phù hợp chính sách nhóm; thiết lập này cũng ảnh hưởng thời hạn các link email Auth khác. Hết hạn thực thi ở Supabase, không phải đồng hồ UI.
- Authentication → Rate Limits: kiểm tra giới hạn email toàn project, thời gian giữa hai lần gửi (UI chờ 60 giây) và giới hạn xác minh. Bắt đầu với mức vừa đủ cho nhóm (ví dụ 30 email/giờ nếu provider cho phép); không tắt bảo vệ chống spam/brute force. Hạn mức Supabase và provider đều có hiệu lực.
- Authentication → URL Configuration: không cần thêm URL OTP, cũng không xóa scheme hoặc callback cũ ngay. `littlesteps://` vẫn phục vụ deep link nghiệp vụ. Site URL và các redirect cũ chỉ còn liên quan các luồng link khác/bản cũ; trước khi đổi template cần sao lưu mẫu HTML cũ và thống nhất tất cả tester dùng bản mới vì app cũ không có màn nhập mã và app mới không xử lý callback Auth cũ.
- Kiểm thử bằng email mới nhận được thư và email đã có tài khoản theo mục 4.5. OTP không giải quyết lỗi SMTP hoặc HTTP 429. Không xác nhận đăng ký thành công chỉ vì request gửi mã trả HTTP 200.

Tài liệu: [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates), [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits), [Resend SMTP](https://resend.com/docs/send-with-smtp), [Google App Passwords](https://support.google.com/accounts/answer/185833). [QuenMatKhau.md](../../../note/QuenMatKhau.md) ghi luồng deep link cũ, không áp dụng cho bản OTP.

## 4. Luồng dữ liệu của Module phụ trách

### 4.1. Đăng ký, đăng nhập và đăng xuất

```text
AuthTestScreen → useAuth() → AuthProvider → auth.service.ts
→ client Supabase → Supabase Auth
→ sự kiện Auth → Provider cập nhật Context → giao diện render lại
```

- **Khởi động:** Provider đăng ký sự kiện và lấy phiên đã lưu. Kết quả khôi phục cũ không được ghi đè một sự kiện Auth mới.
- **Gửi đăng ký:** form kiểm tra hai mật khẩu khớp nhau. `auth.service.ts` gọi `otpSupabase.auth.signUp({ email, password })`; Supabase tạo tài khoản chưa xác nhận nếu email mới, trigger sinh hồ sơ theo UID khi thực sự có bản ghi mới. Provider đặt `otpChallenge = { email, purpose: 'signup' }` và hiển thị `EmailOtpForm`, xóa hai trường mật khẩu. Phản hồi gửi mã trung lập cho email đã tồn tại; HTTP 200 không chứng minh đã gửi thư/tạo tài khoản mới.
- **Xác minh OTP đăng ký:** nhập mã từ email, Provider gọi `verifyEmailOtp()` với `verifyOtp({ email, token, type: 'email' })`. Supabase trả phiên/người dùng nếu OTP hợp lệ; service kiểm tra email phiên, Provider đóng phiên tạm với `signOut({ scope: 'local' })`, xóa `otpChallenge`, báo đăng ký thành công và tự về form đăng nhập. Email điền sẵn, mật khẩu trống. Chỉ khi đăng nhập thủ công thành công bằng client chính thì `App.tsx` mới mở `AppNavigator`.
- **Gửi lại/hủy:** cả hai luồng dùng chung `EmailOtpForm` và thời gian chờ 60 giây; signup gọi `resend({ email, type: 'signup' })`, recovery gọi lại `resetPasswordForEmail(email)`. OTP sai/hết hạn giữ form; hủy đóng phiên tạm và trở về đăng nhập. Nếu đăng nhập trước khi xác nhận, hiển thị `email_not_confirmed`.
- **Luồng đăng ký tóm tắt:** Đăng ký (email + hai ô mật khẩu) → `signUp()` → Supabase gửi OTP → `EmailOtpForm` → `verifyOtp(type: 'email')` → đóng phiên OTP (`signOut(local)`) → thông báo thành công + form đăng nhập → `signInWithPassword()` → Trang chủ.
- **Đăng nhập:** service trim email, giữ nguyên mật khẩu, gọi `signInWithPassword()`. Provider nhận phiên qua sự kiện SDK.
- **Đọc hồ sơ thử:** `ProfileTest` gọi client để lấy `user_id,display_name,time_zone,created_at`, lọc theo UID. Server tiếp tục kiểm tra GRANT/RLS.
- **Làm mới phiên:** SDK dùng refresh token; Provider nhận session mới qua sự kiện. App mobile phối hợp auto refresh với `AppState`.
- **Đăng xuất/đổi tài khoản:** SDK kết thúc phiên local; Context cập nhật. Form được tạo lại theo UID để bỏ nhập liệu/kết quả cũ. Dọn cache nghiệp vụ và lịch thông báo toàn app còn cần phối hợp TV3/TV4.

### 4.2. Quên mật khẩu bằng OTP trên Android, iOS và Web

```text
Quên mật khẩu → nhập email → otpSupabase.auth.resetPasswordForEmail(email)
→ nhận OTP trong email → EmailOtpForm → verifyOtp({ email, token, type: 'recovery' })
→ phiên OTP tạm trong bộ nhớ → passwordRecovery = 'editing'
→ nhập mật khẩu mới + xác nhận mật khẩu → updateUser({ password })
→ signOut({ scope: 'local' }) trên otpSupabase → xóa trạng thái khôi phục
→ thông báo thành công trên màn hình đăng nhập → đăng nhập thủ công
```

Gửi email chưa làm thay đổi mật khẩu; OTP hợp lệ chỉ cấp phiên tạm. `AuthProvider` lưu UID đã xác minh; service kiểm tra phiên tạm còn thuộc UID đó trước `updateUser()`. Nếu cập nhật thất bại, giữ form để thử lại. Nếu cập nhật thành công nhưng đóng phiên lỗi, chỉ cho thử đóng phiên, không cập nhật mật khẩu lặp. Hủy sẽ kết thúc phiên OTP. Mật khẩu được Supabase Auth quản lý, không lưu vào bảng hồ sơ. Không còn dùng `exchangeCodeForSession`, callback `PASSWORD_RECOVERY` từ deep link hoặc file `password-recovery.ts` cho Auth; không thay đổi cấu hình navigation nghiệp vụ.

### 4.3. Dữ liệu nghiệp vụ và phối hợp thành viên

- App dùng chung client/phiên. Khi tạo dữ liệu, bỏ `user_id`, `id`, `created_at`, `updated_at` khỏi JSON; database tự gán theo cấu hình. Riêng `request_id` hoạt động do app sinh.
- **TV3:** giữ nguyên `request_id` và payload khi thử lại. Khi trùng ràng buộc `activities_user_request_uniq`, đọc lại và so sánh nội dung trước khi dùng lại bản ghi hoặc báo xung đột.
- Khi sửa/xóa, kiểm tra ID trước khi gửi; HTTP dùng `Prefer: return=representation`, SDK nối `.select()`. Kết quả `[]` không có nghĩa đã sửa/xóa thành công một dòng.
- **TV1/TV3:** tổng phút chỉ tính hoạt động lưu thành công; sau sửa/xóa cần tải lại nhật ký và tổng phút của ngày liên quan. Tính ngày theo `profiles.time_zone`, khoảng từ đầu ngày đến trước đầu ngày kế tiếp.
- **TV4:** cấu hình lịch lưu trên server; thông báo do thiết bị quản lý. Chỉ đồng bộ thông báo sau kết quả ghi; hoãn 5 phút không tạo nhật ký hoặc tăng tổng phút.
- Lọc ngày, phân trang và việc lấy đủ dữ liệu để cộng tổng còn cần chốt khi tích hợp; không coi một response có thể bị giới hạn dòng là toàn bộ lịch sử.

### 4.4. Tình trạng kiểm thử và bàn giao

| Hạng mục | Trạng thái ghi nhận |
| :--- | :--- |
| Cấu hình database và Postman | Theo `baocao.md`, người thực hiện xác nhận kiểm tra mục 6.1 tốt; ngày 15/11 xác nhận POST activities bỏ `user_id` lưu được và quyền/policy UPDATE/DELETE hoạt động đúng. Chưa có raw request/response riêng cho từng ca của đợt này. |
| Quên mật khẩu trên localhost | Người thực hiện đã xác nhận gửi email, mở link và đổi mật khẩu thành công trên Web. |
| Kiểm tra mã ngày 16/12/2026 | TypeScript đạt. Jest đạt 85/85 test trong 11 bộ toàn repo, gồm đăng ký, callback và recovery. Lint các file auth đã sửa đạt. Lint toàn repo còn lỗi ở `ActivityLogScreen.tsx:57`. |
| Kiểm tra mã ngày 17/12/2026 | Auth logic đạt 7/7 test mock, gồm phản hồi đăng ký giả lập và lỗi giới hạn email. TypeScript, lint và một số bộ Jest giao diện chưa chạy hoàn chỉnh do `node_modules` thiếu thư viện font, `lucide-react-native` và `react-native-svg`. Cần chạy `npm install` rồi kiểm thử lại; chưa nghiệm thu APK sau khi đổi thông báo. |
| Kiểm tra mã ngày 20/12/2026 | Sau khi chuyển OTP: TypeScript đạt, ESLint các file TS/TSX đã sửa đạt, Jest toàn repo đạt **119/119 test trong 15 bộ**. Test mock gồm gửi/xác minh OTP signup/recovery, gửi lại đúng loại, OTP lỗi/hết hạn, chặn tự đăng nhập khi Confirm Email tắt, chặn đổi mật khẩu nếu phiên tạm sai UID, hủy hoặc cập nhật mật khẩu rồi về login. Chưa kiểm thử gửi email thật/Cloud hoặc chạy app iOS sau khi cấu hình SMTP/template. |
| Quên mật khẩu trên app build | TV2 đã thêm callback Android và báo luồng hoạt động. Chưa có biên bản test iOS. |
| Bản ghép toàn nhóm | Cần kiểm tra luồng Auth → lịch nhắc → ghi/sửa/xóa hoạt động → tổng phút, cùng logout/đổi tài khoản và thông báo cũ. |

Bằng chứng cần bổ sung: method/path, payload, HTTP status, response đã che token, dữ liệu trước/sau, ảnh và bước tái hiện. Ưu tiên truy cập chéo A/B, dữ liệu sai, gửi lặp, refresh, logout lỗi mạng và hành vi trên thiết bị thật.

### 4.5. Kiểm thử đăng ký và quên mật khẩu bằng OTP trên bản mới

Dùng bản source/build ngày 20/12 trở đi sau khi TV2 cấu hình SMTP và hai mẫu email. Expo Go, Android/iOS cài riêng và Web đều có thể test bằng cách đọc mã rồi nhập vào app; không cần mở deep link. Các ca dưới đây là kịch bản nghiệm thu thủ công, chưa ghi nhận kết quả OTP Cloud trên thiết bị thật.

| Thao tác | Kết quả mong đợi |
|---|---|
| Đăng ký email mới, kiểm tra thư và nhập OTP đúng | Biểu mẫu OTP hiện đúng email với thông báo trung lập, mã hợp lệ thì báo thành công và tự về login, email giữ nguyên, mật khẩu trống. Không vào Trang chủ trước login thủ công. |
| Đăng ký lại email đã xác nhận hoặc chưa xác nhận | Phản hồi gửi OTP giữ trung lập nếu Supabase không báo lỗi; không tạo nhóm email/hồ sơ trùng. Email chưa xác nhận thử gửi lại mã khi hết thời gian chờ. |
| OTP sai, hết hạn, đã dùng hoặc gửi lại | Không xác nhận/khôi phục thành công, không mở Trang chủ hoặc form đổi mật khẩu; sau 60 giây có thể gửi lại mã, thử mã mới. Không chia sẻ mã. |
| Quên mật khẩu với email không tồn tại hoặc HTTP 429 | Thông báo gửi mã trung lập nếu API không báo lỗi; HTTP 429 hiện lỗi và không báo đã gửi thư. |
| Hủy màn OTP rồi đăng nhập trước khi xác nhận | Email điền sẵn, mật khẩu trống; Supabase báo `email_not_confirmed` nếu tài khoản chưa xác nhận. |
| Quên mật khẩu: nhập OTP đúng, hai mật khẩu khác nhau rồi sửa đúng | Chỉ OTP đúng mở form đặt mật khẩu. Hai mật khẩu khác nhau bị chặn; đổi xong tự về login, mật khẩu cũ không vào được, mật khẩu mới đăng nhập được. |
| Hủy sau khi OTP recovery đúng; đóng/reload app giữa luồng | Hủy đóng phiên tạm, không cập nhật mật khẩu; reload/đóng hẳn app không phục hồi phiên OTP thành phiên chính, cần yêu cầu lại mã. |
| Test lại chức năng đăng nhập/đăng xuất và deep link thông báo TV4 | Phiên chính, hồ sơ và nghiệp vụ hoạt động như trước; link `littlesteps://home` và các route nghiệp vụ vẫn dùng scheme cũ. |

## 5. Nhật ký Lỗi gặp phải & Cách khắc phục

| STT | Mô tả lỗi gặp phải | Nguyên nhân | Cách khắc phục | Hình ảnh minh họa (Trước / Sau) |
| :--- | :--- | :--- | :--- | :--- |
| 1 | POST activities bị lỗi khi TV3 gửi `user_id` | Quyền INSERT theo cột không cho app ghi chủ sở hữu trực tiếp | Bỏ `user_id`; database gán `auth.uid()`. Người thực hiện xác nhận Postman đã lưu thành công. | Chưa đính kèm. |
| 2 | Lỗi bộ lọc Data API `PGRST100` đã ghi nhận trong tài liệu quy trình | Có tab/khoảng trắng trước `eq.` | Sửa thành `user_id=eq.<uid>` hoặc bộ lọc ID tương ứng, không có ký tự thừa. | Chưa đính kèm. |
| 3 | Truy vấn trả `[]` dễ bị hiểu là lỗi hoặc thao tác thành công | Chưa có dữ liệu, ID không tồn tại hoặc dòng bị RLS lọc | Kiểm tra số dòng trả về; không báo đã sửa/xóa khi không có dòng. Đây là quy tắc xử lý cần giữ khi tích hợp. | Chưa đính kèm. |
| 4 | URL Web vẫn giữ `auth/reset-password?code=...` sau recovery | Đổi giao diện theo Context không tự thay địa chỉ trình duyệt | Đã bổ sung dọn query/fragment sau khi đổi code lấy phiên thành công; không reload và chỉ chạy trên Web. Chưa ghi nhận kiểm thử thủ công lại sau thay đổi. | Chưa đính kèm. |
| 5 | Link khôi phục trên điện thoại từng mở localhost | Cấu hình ban đầu dùng callback Web | TV2 đã thêm callback LittleSteps, cài bản APK tương ứng và báo luồng hoạt động. | Theo xác nhận TV2. |
| 6 | Đăng ký hoặc quên mật khẩu bị từ chối do vượt giới hạn gửi email (17/12/2026) | Auth Logs ghi nhận HTTP `429`, mã `over_email_send_rate_limit`, tại `/signup` và `/recover`. Dịch vụ gửi email mặc định của Supabase có hạn mức 2 email/giờ cho toàn project, dùng chung giữa các luồng gửi email và áp dụng cả với các gói trả phí khi vẫn sử dụng dịch vụ mặc định. | `auth.service.ts` hiển thị lỗi chung: “Đã vượt quá giới hạn gửi email. Vui lòng thử lại sau.” Chờ hạn mức được cấp lại; nếu cần kiểm thử thường xuyên, xem xét Custom SMTP (hỗ trợ trên Free) hoặc Send Email Hook. Chưa cấu hình SMTP mới hay thay đổi Supabase. | Đã xác minh mã lỗi trong Auth Logs. |
| 7 | Đăng ký bằng email đã tồn tại vẫn có thể hiện màn Xác nhận email (17/12/2026) | Khi Confirm Email bật, Supabase Auth có thể trả user giả lập (`identities` rỗng, `session = null`, `error = null`) đối với email đã xác nhận để chống dò tài khoản (Account Enumeration). Phản hồi không đồng nghĩa đã tạo tài khoản/thêm hồ sơ hoặc đã gửi thư. Kiểm tra database xác nhận có unique index `users_email_partial_key` trên `auth.users(email)` với `is_sso_user = false`, không có nhóm email trùng trong phạm vi này. | `AuthTestScreen.tsx` dùng thông báo trung lập cho phản hồi chưa có session, không kiểm tra `identities` để phân biệt email đã tồn tại; giữ Confirm Email và unique index hiện có, không thêm Trigger/RPC kiểm tra email. Trigger `create_profile_after_signup` chỉ thực hiện khi có bản ghi tài khoản mới. | Đã kiểm tra ràng buộc và dữ liệu DB; chưa xác minh raw response của chính lần đăng ký được báo. |
| 8 | Tester iOS báo chưa thực hiện được xác nhận đăng ký và quên mật khẩu bằng link (19–20/12/2026) | Auth Logs từng ghi nhận `/signup` và `/recover` HTTP 200, `/verify` 303 nhưng chưa xác định nguyên nhân tại thiết bị. Deep link phụ thuộc bản cài/scheme và callback; Expo Go có hạn chế. | Chuyển hai luồng sang OTP email, bỏ callback Auth cũ; dùng client OTP tách phiên chính. TV2 cấu hình SMTP/template theo mục 3.4. | Chưa nghiệm thu OTP Cloud/iOS. |

Tài liệu đối chiếu: [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits), [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Supabase Auth signUp](https://supabase.com/docs/reference/javascript/auth-signup).

**Nguồn bàn giao:** [baocao.md](../../../note/baocao.md) · [QuyTrinh.md](../../../note/QuyTrinh.md) · [QuenMatKhau.md](../../../note/QuenMatKhau.md) · [OpenAPI](../api/openapi.yaml) · [INTEGRATION.md](../api/INTEGRATION.md).
