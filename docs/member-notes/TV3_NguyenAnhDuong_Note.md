# Ghi chú TV3 – Nhật ký sức khỏe

## Phạm vi
- Hoàn thiện nhật ký vận động và nước uống: thêm, xem, sửa, xóa bản ghi.
- Xem nhật ký vận động theo từng ngày, dùng múi giờ trong hồ sơ.
- Cung cấp truy vấn gọn cho Dashboard (chỉ thời điểm và số phút vận động).
- Cho phép sửa tổng thời gian tập trung, thời gian nghỉ và số lượt nghỉ từ dữ liệu phiên do TV4 lưu.
- Giữ cảnh báo form chưa lưu, ghi nhanh và cuộn form khi bàn phím mở.

## Luồng dữ liệu
- Vận động: `ActivityForm` → `activitySchema` (Zod) → `activityRepo` → Supabase `activities`.
- Nước uống: `WaterForm` → `waterSchema` → `waterRepo` → Supabase `water_logs`.
- Phiên tập trung: `FocusSessionListScreen` → `focusSessionRepo` → Supabase `focus_sessions`.
- Dashboard đọc thống kê vận động qua `activityRepo.listForDashboard`; RLS giới hạn dữ liệu theo tài khoản đăng nhập.

## Quy tắc chính
- Vận động: 1–600 phút, thời điểm không quá hiện tại, ghi chú tối đa 200 ký tự.
- Nước uống: lượng ml là số nguyên dương; lưu nguồn ghi nhận để phân biệt nhập tay và thông báo.
- Retry tạo bản ghi giữ nguyên `request_id`; khi gặp mã trùng, chỉ coi thành công nếu nội dung bản ghi hiện có khớp.
- Sửa/xóa theo ID và kiểm tra Supabase có trả đúng bản ghi; khi sửa phiên tập trung, tổng giây tập trung và nghỉ không vượt khoảng thời gian phiên. Bản ghi vận động độc lập không bị thay đổi khi sửa phiên tập trung.

## Thư viện
- `react-hook-form`, `@hookform/resolvers`, `zod`: quản lý và kiểm tra form vận động.
- `expo-crypto`: sinh ID chống ghi trùng.
- `dayjs` cùng timezone: tính khoảng ngày theo múi giờ hồ sơ.

## Lỗi tích hợp từng gặp
- `42501 permission denied`: kiểm tra GRANT và RLS cho bảng tương ứng; chính sách phải giới hạn theo `auth.uid()`.
