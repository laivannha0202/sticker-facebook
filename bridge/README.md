# Cầu nối cục bộ

Khởi chạy từ thư mục gốc bằng `npm start`. Chỉ nghe `127.0.0.1:17839`; mọi API yêu cầu khóa ghép cặp do `scripts/setup.mjs` tạo.

- `/status`: trạng thái E2EE và bước gửi cuối.
- `/routes`, `/search`: người nhận đã nhận diện và tìm người nhận.
- `/sticker`: gửi WebP dưới dạng StickerMessage, không tự thử gửi lại.
- `/remove-background`: u2netp hoặc GrabCut cục bộ, không cần kết nối Meta.
- `/connect`: dùng phiên người dùng hiện tại; không lưu cookie.
- `/diagnostic`: chỉ ghi nhận có/không có phiên, không ghi giá trị cookie.

## Python

Setup tạo `.venv` riêng. Worker ưu tiên `.venv/Scripts/python.exe`; nếu không có sẽ dùng `py` trên máy. Cài các bản phụ thuộc đã thử trong `requirements.txt`.

`models/u2netp.onnx` được tải từ release của rembg và kiểm tra MD5 trước khi nạp. Chỉ dùng GrabCut sẽ không nạp ONNX/model. Giới hạn ảnh 512 px, tối đa 2500 điểm sửa. Worker được tạo khi cần, dùng tối đa 4 CPU threads cho ONNX/2 cho GrabCut và đóng sau 2 phút không dùng.

## Kiểm tra

`npm test` trong thư mục này chạy kiểm tra API loopback và định tuyến mà không đăng nhập Meta hay gửi tin thật.

Smoke test tùy chọn:

- `check-current-chat-ui.cjs`: Edge headless với Messenger/cầu nối giả. Cần Playwright, có thể đặt `STICKER_PLAYWRIGHT` bằng đường dẫn module Playwright trên máy.
- `check-cookie-scope.cjs`: hồ sơ Edge tạm và cookie giả; không đọc hồ sơ đang dùng.
- `check-u2net.mjs`, `check-grabcut.mjs`: cần ảnh PNG thử riêng tại `test-artifacts/u2net-input.png`, cạnh dài tối đa 512 px. Kết quả ghi trong cùng thư mục, không đưa vào Git.

Các test trình duyệt hiện dùng Edge tại vị trí cài mặc định của Windows. Ảnh, model, trạng thái thiết bị và môi trường Python không được commit.
