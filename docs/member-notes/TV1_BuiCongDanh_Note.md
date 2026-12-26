# TV1 — Bùi Công Danh · Dashboard LittleSteps

## Phạm vi đồ án cuối kỳ

Trang chủ dùng các thành phần chung trong `src/components`, màu sắc và kích thước từ `src/theme`. Không cần migration, bảng huy hiệu hay quyền mới. Quy tắc dữ liệu theo mục 5–7 của [DoAn_TrienKhai_db.md](./DoAn_TrienKhai_db.md).

| Khu vực    | Nguồn và cách tính                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vận động   | `activityRepo.listForDashboard` phân trang. Cộng `activities.duration_minutes` theo ngày của `occurred_at`. So sánh tuần từ thứ Hai đến cùng thứ của tuần trước.                            |
| Nước uống  | Cộng `water_logs.amount_ml` theo `occurred_at`. Chỉ dùng `goals.daily_water_target_ml` làm mục tiêu nước.                                                                                   |
| Tập trung  | Nhóm `focus_sessions` theo `started_at`. Tính riêng số phiên, giây tập trung, giây nghỉ và số lượt nghỉ. Chỉ nhật ký vận động đã ghi mới đóng góp vào số phút vận động.                     |
| Lịch tháng | Tái sử dụng tổng phút theo ngày. Ô đậm đánh dấu ngày đạt ít nhất 100% mục tiêu vận động. Ngày tương lai hiển thị dấu gạch. Chỉ tải thêm nước và phiên khi mở tháng, có thể thử lại khi lỗi. |
| Chuỗi      | Tối thiểu 80% mục tiêu, làm tròn lên đến phút. Nếu hôm nay chưa đạt thì vẫn giữ chuỗi đến hết hôm qua.                                                                                      |

Dùng `profiles.time_zone`, dự phòng bằng múi giờ thiết bị. Khoảng thống kê bắt đầu lúc 0 giờ ngày đầu tháng và kết thúc trước 0 giờ đầu tháng sau, hoặc trước 0 giờ ngày mai cho tháng hiện tại. Các mốc được chuyển sang UTC khi truy vấn.

Hai mục tiêu độc lập. Khi giá trị là `NULL`, vẫn hiển thị số liệu đã ghi. Lịch, chuỗi và huy hiệu phụ thuộc mục tiêu được tính lại theo mục tiêu vận động hiện tại vì chưa lưu lịch sử mục tiêu.

## Huy hiệu

- **Bước đầu tiên** khi có ít nhất một hoạt động.
- **Kiên trì** khi chuỗi dài nhất đạt 7 ngày.
- **Thành tích tháng** khi có 20 ngày đạt đủ mục tiêu trong cùng một tháng. Mỗi ngày chỉ tính một lần.

## Tích hợp và kiểm thử trên điện thoại

1. Đăng nhập, thử đặt riêng từng mục tiêu ở Hồ sơ. Từ Trang chủ mở Nhật ký nước qua `ActivityLogTab` với `openWaterLog: true`.
2. Đặt 30 phút, ghi 24 phút. Kiểm tra chuỗi và lịch, sau đó ghi thêm 6 phút để ô lịch đổi màu. Kiểm tra lại sau khi sửa hoặc xóa nhật ký.
3. Ghi nước từ thông báo, kết thúc phiên tập trung và kiểm tra tổng ngày, tháng. Thời gian nghỉ không tự tăng phút vận động.
4. Mở Tháng, lùi qua tháng 12 của năm trước, quay về tháng hiện tại và kiểm tra nút Tháng sau bị khóa. Đổi tài khoản để kiểm tra dữ liệu cũ được xóa khỏi màn hình.
5. Kiểm tra bố cục khi tăng cỡ chữ và trên màn hình nhỏ. Thử mất kết nối và dùng nút tải lại.

TV3 có thể mở `ActivityLogTab` với `prefillMinutes`, `activityType` và `quickEntryId`. TV4 dùng liên kết `littlesteps://log?prefillMinutes=5&activityType=stretch`. Trang chủ tải lại khi nhận focus, khi ứng dụng trở lại foreground và khi sang ngày mới.

## Rà soát Nhật ký

- Tab chính gồm Ghi vận động, Ghi nước và Xem nhật ký. Trong Xem nhật ký có Vận động và Tập trung.
- Ghi nước thủ công có ba nút 100, 200 và 300 ml theo khung TV3. Có thể nhập 250 ml vào ô lượng nước. Các nút trên thông báo dùng cấu hình riêng.
- Khi mạng chậm, kéo làm mới nhật ký ngày rồi chuyển sang tuần. Kiểm tra danh sách và số lần ghi vẫn thuộc tuần sau khi yêu cầu ngày kết thúc.
- Khi lưu nước thất bại, bấm Thử lưu nước lại ngay. Kiểm tra chỉ có một dòng được lưu với cùng mã yêu cầu, lượng nước và thời điểm.
