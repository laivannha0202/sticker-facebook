# Sticker Nhà Làm

Extension Chrome/Edge cho Messenger web: thư viện sticker cá nhân, gửi sticker trong suốt qua cuộc trò chuyện E2EE và chỉnh nền trên máy.

Đây là bản thử nghiệm dành cho **Windows**, dùng giao thức Messenger không chính thức qua [meta-messenger.js](https://github.com/yumi-team/meta-messenger.js). Đã thử gửi sticker trong chat cá nhân; chưa bảo đảm hoạt động với mọi tài khoản, nhóm chat hoặc bản cập nhật Messenger.

## Cài đặt

### Bản portable Windows x64

Gói ZIP portable gồm extension, StickerNhaLam.exe và runtime/model đi kèm. Giải nén toàn bộ, chạy EXE trước để tạo khóa riêng cho máy, rồi Load unpacked thư mục extension trong Edge/Chrome. Giữ EXE chạy trong lúc sử dụng. Không cần cài Node/Python; vẫn cần bật Developer mode và cấp quyền kết nối. Không chia sẻ lại thư mục đã chạy vì có trạng thái đăng nhập riêng — chỉ chia sẻ ZIP gốc. EXE chưa ký số, phiên bản beta. Chưa kiểm thử trên máy Windows sạch hoàn toàn.

Để tự build: cài bộ môi trường bên dưới, cài PyInstaller trong bridge/.venv, chạy scripts/build-portable.ps1. Script build đóng gói các file nguồn đã track và file chưa track không bị ignore; kiểm tra nội dung trước khi phân phối.

### Cài từ mã nguồn

Cần **Node.js 22.12 trở lên**, **Python 3.11** cùng Windows Python Launcher (`py`), Edge hoặc Chrome.

1. Tải mã nguồn bằng **Code → Download ZIP**, giải nén; hoặc clone repo.
2. Mở PowerShell trong thư mục đã giải nén và chạy:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup.ps1
   npm start
   ```

   Script cài thư viện Node, tạo môi trường Python riêng tại `bridge/.venv`, tải model u2netp và sinh khóa ghép cặp riêng cho máy. Giữ cửa sổ `npm start` chạy.
3. Mở `edge://extensions` hoặc `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** và chọn thư mục gốc có `manifest.json`.
4. Tải lại Messenger web, mở **✦ Sticker của tôi**.
5. Vào **Kết nối**, cấp quyền khi trình duyệt hỏi và đợi E2EE sẵn sàng. Nếu không thấy nút kết nối, mở phần Details của extension → Extension options.

`ExecutionPolicy Bypass` ở lệnh trên chỉ áp dụng cho tiến trình cài đặt này, không đổi chính sách PowerShell toàn máy.

Nếu chỉ dùng thư viện và gửi sticker, có thể bỏ Python/model:

```powershell
npm.cmd ci --prefix bridge
node scripts/setup.mjs --skip-model
npm start
```

## Gửi sticker

Từ 0.8.0, extension thử nhận diện liên kết hồ sơ Facebook trong đầu chat/bảng thông tin và xác minh ID hoặc username chính xác qua cầu nối. Nếu có hồ sơ rõ ràng, chat mới cũng gửi một lần bấm mà không cần tin nhắn đến trước. Kết quả được cache trong tab; gửi được sẽ nhớ ánh xạ. Nếu Messenger không hiện liên kết hồ sơ, nhiều hồ sơ cùng xuất hiện hoặc API không xác minh được, vẫn cần chọn người nhận một lần. Không đoán theo tên hiển thị và không quét liên kết trong tin nhắn.

- Bấm **Thêm ảnh**, nhập PNG/JPEG/WebP, đặt tên và **Lưu sticker**.
- Với chat chưa ghép: chọn sticker, chọn đúng người nhận E2EE theo tên/ID Facebook rồi gửi một lần. Có thể tìm người nhận chủ động, không bắt buộc chờ tin nhắn mới; khả năng tìm kiếm phụ thuộc Meta.
- Chat đã ghép: **bấm ảnh sticker là gửi ngay**, không có hộp xác nhận.
- Chuột phải vào sticker để chọn lại người nhận. Khi đổi khung chat, extension kiểm tra URL để tránh dùng khung chat cũ.
- Người nhận không cần cài extension. Thư viện không tự đồng bộ sang app Messenger điện thoại.
- Sao lưu/khôi phục thư viện bằng JSON; gỡ extension sẽ xóa thư viện trên trình duyệt.

ID cuộc trò chuyện trên URL khác ID tài khoản Facebook. Hãy kiểm tra đúng người nhận khi ghép lần đầu. Nếu gửi hết thời gian chờ, kiểm tra chat trước khi thử lại; chương trình không tự gửi lại.

## Tách nền

- **GrabCut**: kéo khung bao chủ thể, chừa nền bên ngoài, rồi bấm GrabCut. Chọn **Giữ/Xóa** để tô vùng cần sửa và chạy lại. Khung chỉnh ảnh mở rộng rồi thu nhỏ sau khi lưu/hủy.
- **Tách nền AI**: dùng u2netp/ONNX Runtime CPU, xử lý hoàn toàn trên máy. Nạp khi cần và tự giải phóng worker sau 2 phút không dùng.
- **Tách nền trơn**: thuật toán màu nhẹ cho ảnh nền đơn giản.
- **Ảnh gốc**: khôi phục. Kết quả còn tùy ảnh; không có thuật toán nào bảo đảm tách đúng mọi chi tiết.

Ảnh đầu ra là PNG tĩnh, cạnh dài tối đa 512 px; thư viện giới hạn khoảng 8 MB. Tách nền không cần phiên E2EE sẵn sàng.

## Dữ liệu và quyền truy cập

- Quyền cookie và các tên miền Facebook/Messenger được hỏi khi kết nối. Phiên đăng nhập được đọc để thư viện cục bộ kết nối Meta; không phải đăng nhập bằng tài khoản của tác giả.
- Cầu nối chỉ nghe `127.0.0.1:17839`, yêu cầu khóa ghép cặp. Cookie không được ghi thành file hoặc in ra log của ứng dụng.
- Thư viện Messenger có thể nhận tin nhắn để thiết lập phiên/định tuyến; ứng dụng chỉ lưu định tuyến người nhận, không lưu nội dung chat.
- Ảnh tách nền chỉ chuyển qua loopback sang Python trên máy. Gửi sticker sẽ upload ảnh tới Meta như thao tác gửi tin nhắn thông thường.
- `bridge/private/` chứa khóa và trạng thái thiết bị E2EE; `bridge-config.js` chứa khóa kết nối extension. **Không chia sẻ các file này**. Chúng không có trong repo.
- Không có quảng cáo, analytics hoặc dịch vụ tách nền trả phí. Tích hợp Messenger không chính thức có thể ngừng hoạt động hoặc gặp yêu cầu xác minh phiên.

## Chạy lại / cập nhật

Mỗi lần dùng, chạy `npm start`. Cầu nối chưa được đăng ký tự khởi động cùng Windows.

Khi cập nhật mã, đóng cầu nối cũ, chạy lại script setup nếu phụ thuộc thay đổi, chạy `npm start`, bấm Reload extension rồi tải lại Messenger. Giữ `bridge/private/` và `bridge-config.js` trên máy; sao lưu thư viện trước khi gỡ extension.

## Kiểm tra cho người phát triển

```powershell
npm test
npm.cmd test --prefix bridge
```

Các lệnh trên không gửi tin nhắn thật. Các script `bridge/check-*.cjs` và `bridge/check-*.mjs` là smoke test tùy chọn; xem [bridge/README.md](bridge/README.md).

## Giấy phép

[AGPL-3.0-or-later](LICENSE). Phụ thuộc và model có giấy phép riêng; xem [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
