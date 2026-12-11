# Sticker Nhà Làm

Extension Chrome/Edge cho Messenger web: thư viện sticker cá nhân, gửi sticker trong suốt qua cuộc trò chuyện E2EE và chỉnh nền trên máy.

Đây là bản thử nghiệm dành cho **Windows**, dùng giao thức Messenger không chính thức qua [meta-messenger.js](https://github.com/yumi-team/meta-messenger.js) (đã archive 08/2026). Chưa bảo đảm hoạt động với mọi tài khoản, nhóm chat hoặc bản cập nhật Messenger; việc gửi sticker thật xem bảng bên dưới.

## Trạng thái kiểm thử (0.9.2) — đọc trước khi dùng

| Hạng mục | Trạng thái |
| --- | --- |
| Thư viện v2 (bộ sticker, yêu thích, gần đây, sao lưu/khôi phục, chuyển từ bản cũ) | Test tự động, PASS |
| Mã hóa WebP tĩnh/động có trong suốt (`/encode`), kiểm tra cấu trúc WebP | Test tự động + chạy thật qua cầu nối, PASS |
| Tách nền AI (u2netp) và GrabCut trên ảnh thật (Python 3.12, onnxruntime, OpenCV) | Đã chạy thật, kết quả có kênh alpha, đã xem ảnh. PASS |
| Studio: ảnh/GIF/video → WebP, cắt/zoom, viền, bo góc, tốc độ, đảo, cắt đầu cuối, tách nền trơn | Đã chạy thật trên Edge với cầu nối thật, PASS |
| Studio: trình tách nền thủ công (khung, cọ giữ, cọ xóa, cỡ cọ, hoàn tác/làm lại, xem trước nền trong suốt) | Đã chạy thật trên Edge với cầu nối thật, PASS. AI/GrabCut chỉ áp dụng cho khung hiện tại của sticker động (không còn vòng lặp nhiều khung) |
| Sticker Picker: nút cạnh ô nhập, popup 330×400, 4 cột, tab, tìm kiếm, sáng/tối, sticker động hover, nhiều cửa sổ, một nút mỗi ô nhập (28 kiểm tra Playwright, gồm: ô bình luận không có nút; cửa sổ chat nổi dùng ngữ cảnh riêng dù URL trang là /messages/t/, đã xem ảnh chụp) | PASS trên **trang DOM giả lập** (`scripts/check-picker-ui.cjs`), KHÔNG phải Facebook thật |
| Chống gửi nhầm/trùng (requestId, cùng người+ảnh trong 8 giây, một lần gửi một lúc) | Test tự động |
| install.bat, start.bat, build.bat | Đã chạy trong bản sao sạch (không có node_modules/.venv/private): cài đặt, cầu nối khởi động, 59+14 test |
| Bản portable Windows (exe + Node + DLL gốc + sharp + model + Python worker) | Đã build và chạy với PATH chỉ có System32: cầu nối, GrabCut, u2netp, /encode OK; đã quét: không có khóa ghép cặp, private/, device.db. **Chưa thử trên máy Windows sạch thật** |
| Gửi sticker tĩnh thật, hiển thị là sticker gốc, trên điện thoại | **CHƯA kiểm thử** — cần tài khoản và xác nhận của bạn |
| Animated WebP / GIF / video gửi thật | **CHƯA kiểm thử gửi thật**; việc tạo tệp đã được kiểm tra |
| E2EE nhóm, facebook.com/messages, cửa sổ chat nổi, nhiều cửa sổ trên Facebook thật | Đã viết mã và chạy trên DOM giả lập; **chưa kiểm thử trên Facebook thật**. Chat nhóm là thử nghiệm |

Không mục nào ở trạng thái "chưa kiểm thử" nên được coi là hoạt động. Native binding chạy hoặc API không báo lỗi **không** chứng minh sticker hiển thị đúng.

## Kết nối Meta (0.9.1)

**Nguyên nhân gốc lỗi "Kết nối Meta không thành công":** extension, cầu nối, khóa ghép cặp, Node, `messagix.dll` và đăng nhập Meta đều hoạt động; lỗi nằm ở bước **đăng ký thiết bị E2EE**: `failed to fetch ICDC metadata: unexpected status code 404`. Meta đã gỡ endpoint `/v2/fb_icdc_fetch` khoảng 23:30 UTC ngày 03/12/2026 ([mautrix/meta#743](https://github.com/mautrix/meta/issues/743)); `messagix.dll` đi kèm meta-messenger.js 1.1.3 (dựng từ mautrix/meta ngày 30/01/2026, cách bản mới 766 commit) vẫn gọi endpoint đó. Thông báo cũ gộp mọi lỗi thành một câu nên không phân biệt được.

**Đã làm:**

- Cầu nối ghi mã lỗi, giai đoạn (`client-init`, `login`, `socket`, `e2ee`, `runtime`) và nội dung kỹ thuật đã lọc (cookie, token, query URL, email, số dài bị thay bằng `[ẩn]`/`[token]`/`[số]`). Không ghi cookie, khóa, nội dung tin nhắn; nhật ký chỉ nằm trong bộ nhớ. API mới: `GET /diagnostics`, `POST /disconnect`.
- Mã lỗi: `BRIDGE_UNREACHABLE`, `BRIDGE_NOT_PAIRED`, `BRIDGE_TIMEOUT` (extension↔cầu nối); `META_SESSION_REJECTED`, `META_CHECKPOINT`, `META_HTTP_5XX`, `NETWORK_ERROR`, `META_LOGIN_FAILED` (Meta); `E2EE_ICDC_ENDPOINT_REMOVED`, `E2EE_CONNECT_FAILED`, `E2EE_TIMEOUT` (E2EE); `NATIVE_LOAD_FAILED`.
- Không còn tự thử đăng nhập lại sau lỗi hoặc sau khi bạn bấm Ngắt kết nối (tránh lặp đăng nhập gây nghi ngờ phiên).
- `native` đã vá: `messagix.dll` dựng lại từ mautrix/meta `c3dd3dd` (mã mà nhánh `main` của yumi-team dùng) + bản vá [#718](https://github.com/mautrix/meta/pull/718) (đăng ký không gọi `fb_icdc_fetch`) và thêm 3 hàm rỗng cho `EventBuffer` của whatsmeow mới. Bản vá và script ở `scripts/native/`. File này nằm ở `bridge/node_modules/meta-messenger.js/build/`; `npm install/ci` ghi đè bằng DLL gốc, nên từ 0.9.2 có `bridge/native-lock.json` (SHA-256 bản vá) và `scripts/native/ensure-native.mjs`: chạy tự động sau `npm ci` (postinstall), trong `install.bat`, `start.bat` và `build-portable.ps1`; khôi phục từ `bridge/native/messagix-patched.dll` (không nằm trong git, ~24 MB) hoặc báo lỗi rõ. Cầu nối từ chối kết nối với mã `NATIVE_VERSION_MISMATCH` nếu DLL sai. Máy mới chưa có bản lưu phải lấy DLL đã vá từ bản phát hành hoặc dựng bằng `scripts/native/build-native.ps1` (cần Go + trình biên dịch C) rồi đặt vào `bridge/native/messagix-patched.dll` — bước này chưa tự động hoàn toàn. Bản gốc lưu ở `bridge/private/messagix-1.1.3-original.dll`. SHA-256 DLL đã vá bắt đầu bằng `c6334292ee1af6e0` (hiện trong **Xem log**).

**Đã kiểm chứng trên Edge 158 thật, tài khoản Facebook thật (không gửi sticker):** popup tải trong Edge, đọc quyền/phiên (chỉ có/không), nói chuyện với cầu nối; với DLL gốc báo `E2EE_CONNECT_FAILED @ e2ee: ... ICDC ... 404` (3 lần liên tiếp); với DLL đã vá cầu nối đi qua `login-ok` → `e2eeConnected` (10,9 s) → `ready` → `fullyReady` (35 s), trạng thái `ready`. **Chưa kiểm thử:** gửi sticker (kể cả native E2EE), kết nối lại sau khi khởi động lại cầu nối, tương thích lâu dài (DLL dựng từ mã tháng 03/2026, thiếu hơn 700 commit sau đó), popup trong cửa sổ popup thật của thanh công cụ (đã kiểm tra trang `popup.html` tải trong Edge ở 400×600, sáng và tối).

**So sánh các lựa chọn (chưa thay thế gì ngoài DLL):**

| Nguồn | Tình trạng | Ghi chú |
| --- | --- | --- |
| yumi-team/meta-messenger.js | archive, 1.1.3 (02/2026); `main` có thêm commit 03/2026 chưa phát hành | Issue #11 (lỗi đăng nhập 5xx) khác lỗi này. DLL 1.1.3 là bản gây lỗi |
| aiko-chan-ai/meta-messenger.js | archive (02/2026), bản gốc của yumi | Cũ hơn |
| mautrix/meta | **đang bảo trì** (commit hôm nay, bản phát hành hàng tháng), đã vá ICDC (#718) | Bridge Matrix bằng Go, không phải thư viện Node; nguồn của `messagix`. Nên là nguồn cho mọi bản dựng native sau này |
| HerokeyVN/FB-Messenger-E2EE | đang bảo trì (12/2026) | Triển khai E2EE thuần TypeScript, cần FCA riêng cho đăng nhập; chưa đánh giá/thử, không có hỗ trợ sticker native được xác minh |
| Nghia9211/messenger-custom-stickers | dự án gốc của repo này | Cùng cơ chế meta-messenger.js |

Chỉ xem được ngày commit của các fork của yumi-team/aiko-chan-ai (đều ≤ 03/2026, tất cả 0–2 sao); không tìm thấy fork có phát hành hoặc bản dựng sẵn đã vá. Chưa đọc mã từng fork.

**Popup mới:** 400 px, Segoe UI, Messenger Blue `#0866FF`, sáng/tối (theo hệ thống, nút ◐ đổi tay), 4 dòng trạng thái (Local Bridge, Meta Messenger, E2EE, Quyền), Kết nối/Ngắt kết nối, Kiểm tra lỗi, Xem log (đã lọc, có Sao chép), Mở Sticker Studio. Lỗi giao diện cũ do `options.html` dùng làm popup không đặt chiều rộng (`max-width: 650px; margin: auto`). Kiểm thử gửi sticker thật nằm ở trang **Cài đặt & thử gửi** (`options.html`).

### Kiểm thử gửi thật (cần bạn)

1. Chạy `install.bat`, `start.bat`, nạp extension, kết nối ở trang cài đặt.
2. Ở trang cài đặt, mục **Kiểm thử gửi sticker thật**: tick cho phép dùng tài khoản đang kết nối, chọn người nhận (ưu tiên chính bạn nếu tìm được), chọn sticker tĩnh WebP/PNG nền trong suốt (hoặc sticker thử tự tạo), bấm **Xem trước**.
3. Đối chiếu tài khoản, người nhận, ảnh, rồi tick xác nhận và bấm **Gửi**. Mã xác nhận dùng một lần, hết hạn sau 2 phút.
4. Mở chat trên trình duyệt và điện thoại, trả lời các câu hỏi (có trong lịch sử, là sticker gốc, nền trong suốt). Kết quả ghi vào `bridge/private/live-test-log.json`.

## Cài đặt

### Bản portable Windows x64

Gói ZIP portable gồm extension, StickerNhaLam.exe và runtime/model đi kèm. Giải nén toàn bộ, chạy EXE trước để tạo khóa riêng cho máy, rồi Load unpacked thư mục extension trong Edge/Chrome. Giữ EXE chạy trong lúc sử dụng. Không cần cài Node/Python; vẫn cần bật Developer mode và cấp quyền kết nối. Không chia sẻ lại thư mục đã chạy vì có trạng thái đăng nhập riêng — chỉ chia sẻ ZIP gốc. EXE chưa ký số, phiên bản beta. Chưa kiểm thử trên máy Windows sạch hoàn toàn.

Để tự build: cài bộ môi trường bên dưới, cài PyInstaller trong bridge/.venv, chạy scripts/build-portable.ps1. Script build đóng gói các file nguồn đã track và file chưa track không bị ignore; kiểm tra nội dung trước khi phân phối.

### Cài từ mã nguồn

Cần **Node.js 22.12 trở lên**, Edge hoặc Chrome. **Python 3.11–3.13** chỉ cần cho tách nền AI/GrabCut.

Cách nhanh: chạy `install.bat`, rồi `start.bat`; `build.bat` chạy kiểm thử và đóng gói extension vào `dist/`.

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

## Gửi sticker: trạng thái, timeout, tra cứu (0.9.2)

**Nguyên nhân gốc lỗi "Cầu nối không trả lời trong thời gian chờ"** (tìm ra khi đọc `meta-messenger.js/dist/index.js`): `sendE2EESticker` gọi hàm native `MxSendE2EESticker` **đồng bộ** trên luồng chính Node. Khi native chờ mạng/Meta, cả vòng lặp sự kiện của cầu nối bị treo, nên kể cả `/status` cũng không trả lời; extension chờ 60 giây rồi báo "không trả lời" và chẩn đoán sai là "bận đăng nhập Meta". Tăng timeout sẽ không sửa được.

Cách sửa: `bridge/native-send.mjs` gọi cùng hàm native bằng `koffi` `.async` (chạy ngoài luồng chính); mỗi lần gửi là một **send job** có `requestId` (`bridge/sending.mjs`). Cầu nối trả trạng thái sau tối đa 6 giây; extension hỏi `/send-status?id=…` thay vì giữ một HTTP dài.

| Trạng thái | Ý nghĩa |
| --- | --- |
| preparing / pending / sending | Đang xử lý |
| submitted | Thư viện native báo đã gửi lệnh lên Meta. **Không phải đã giao/đã xác minh** |
| failed | Native báo lỗi (mã: SEND_UPLOAD_FAILED, SEND_REJECTED, NATIVE_HANDLE_LOST, SEND_NATIVE_ERROR…) |
| unknown | Native không trả lời sau 90 giây, hoặc cầu nối khởi động lại giữa lúc gửi. **Không tự gửi lại**; khóa chống trùng (cùng người + cùng ảnh) được giữ cho tới khi bạn mở chat và bấm "Tôi thấy / Không thấy sticker" trong Cài đặt & thử gửi |
| verified | Chính bạn xác nhận đã thấy sticker trong chat |

Gửi lại cùng `requestId` chỉ trả về trạng thái hiện có. Nhật ký chỉ có requestId, giai đoạn, thời gian và mã lỗi (`bridge/private/send-jobs.json`, không có nội dung/cookie/khóa). Nếu native trả kết quả muộn sau khi đã "unknown", job tự nâng lên submitted (`late: true`). Mã xác nhận gửi thử gắn với tài khoản đã kết nối và bị hủy khi đổi tài khoản.

Chuẩn bị ảnh dùng chung một module (`sticker-prep.js`) cho Picker và trang gửi thử: WebP động/tĩnh 512×512 hợp lệ giữ **nguyên byte**; GIF động chuyển thành WebP động qua `/encode`; ảnh tĩnh khác mới vẽ lại 512×512. WebP động quá 1 MB hoặc quá 512 px bị từ chối kèm lý do (không bị làm hỏng âm thầm). Trang gửi thử liệt kê toàn bộ thư viện (kể cả sticker động) kèm thumbnail, bộ, kích thước và trạng thái hỗ trợ.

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

Studio xuất WebP (tĩnh hoặc động, có kênh trong suốt, tối đa 512×512 và 1 MB mỗi sticker — đây là giới hạn NỘI BỘ của dự án, chưa được Meta xác minh); mỗi sticker trong thư viện tối đa 2 MB, tổng 200 MB. Tách nền không cần phiên E2EE sẵn sàng.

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

## Sticker Studio

Mở từ trang cài đặt hoặc nút **+** trong bảng sticker (`studio.html`). Tạo sticker từ ảnh, GIF, WebP động và video; cắt/zoom, đổi kích thước 128–512 px, viền, tốc độ, đảo chiều, cắt đầu/cuối, tách nền trơn (AI/GrabCut qua cầu nối khi có Python). Xuất WebP tĩnh/động ≤ 1 MB, giữ nền trong suốt. Tab **Thư viện** quản lý sticker và bộ sticker, nhập/xuất JSON, sao lưu/khôi phục; không cần cầu nối để dùng phần thư viện.

## Giới hạn và bảo mật

- Gửi sticker chỉ xảy ra khi bạn bấm; không gửi hàng loạt, không tự thử lại. Cầu nối từ chối yêu cầu trùng.
- Không vượt checkpoint hoặc cơ chế bảo mật của Facebook; nếu Meta yêu cầu xác minh, hãy làm trong Facebook.
- Studio tham khảo ý tưởng tính năng từ một công cụ khác nhưng không sao chép mã; dự án không chứa thành phần Zalo.

## Lỗi đã sửa ở 0.9.x

- Studio không nạp được GIF (VideoFrame không có width/height), lưu nhầm bản xuất cũ, giá trị cắt đầu/cuối còn sót khi đổi nguồn, WebM từ MediaRecorder bị lấy sai thời lượng.
- GrabCut: tọa độ sai khi crop/zoom, thao tác phá hủy ảnh gốc trước khi tách, nét cọ không được ghi nhận, cỡ cọ 0 bị đổi thành 4.
- Picker: popup tự đóng khi Facebook cuộn danh sách tin nhắn (nay chỉ đặt lại vị trí).
- install.bat chỉ nhận Python 3.11; nay nhận 3.11–3.13.
- build-portable.ps1: lỗi `git ls-files` bị bỏ qua làm thư mục source rỗng.

## Gửi thật: các bước cần bạn

Thứ tự đề nghị: (1) sticker tĩnh, (2) WebP động, (3) từ GIF, (4) từ video — dùng mục kiểm thử ở trang cài đặt, gửi cho chính bạn nếu được. Sau đó thử trong chat: cá nhân E2EE, nhóm, facebook.com/messages, cửa sổ chat nổi, hai cửa sổ cùng lúc. Chỉ bạn quan sát được kết quả hiển thị trên điện thoại và máy tính.
