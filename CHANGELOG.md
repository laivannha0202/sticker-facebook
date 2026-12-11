# Changelog

## 0.9.2

- Sửa gốc lỗi timeout khi gửi: gọi native ngoài luồng chính (koffi async), send job + `/send-status` + `/send-resolve`, trạng thái preparing/pending/sending/submitted/failed/unknown/verified, không tự gửi lại, khóa chống trùng giữ khi kết quả chưa rõ, lưu job qua khởi động lại.
- Trang gửi thử liệt kê toàn bộ sticker (kể cả động/GIF/video) và dùng chung `sticker-prep.js` với Picker; WebP động gửi nguyên byte; GIF động chuyển thành WebP động.
- Thư viện: mỗi lần ghi đọc lại index từ kho (không ghi đè bằng cache cũ giữa các tab), khóa Web Locks, import kiểm tra toàn bộ trước khi xóa khi khôi phục kiểu thay thế.
- Picker: không gắn vào ô bình luận/bài viết; ngữ cảnh theo chính ô nhập (cửa sổ chat nổi trên URL /messages/t/); ánh xạ người nhận gắn theo tài khoản Facebook đang đăng nhập (ánh xạ cũ phải ghép lại một lần).
- Native: `native-lock.json` + `ensure-native.mjs` giữ DLL đã vá sau npm install; `NATIVE_VERSION_MISMATCH`.
- Portable: sửa danh sách tệp cầu nối (thiếu `diagnostics.mjs`).
- Popup: dòng "Lần gửi gần nhất"; không còn nói "bận đăng nhập Meta" cho mọi timeout.
