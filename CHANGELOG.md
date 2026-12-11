# Changelog

## 0.9.5

Điều tra lỗi `Failed to sync database through socket (databaseID=1): timeout waiting for response` và khác biệt giữa `fullyReady` với đồng bộ thật (chi tiết bằng chứng, nguồn và giới hạn: README, mục 0.9.5).

- Xác nhận bằng đọc mã `c3dd3dd`: `EnsureSyncedSocket` luôn trả `nil`, lỗi đồng bộ chỉ vào log, `Event_Ready` vẫn phát, nên bridge 0.9.4 hiển thị "sẵn sàng" dù đồng bộ Lightspeed database 1 thất bại. Upstream đã bubble lỗi này (`56f0d49`), chuyển socket chính từ MQTT sang DGW (`598da1d`), tăng timeout/ fallback GraphQL (`472a7f0`).
- Native: `messagix.dll` dựng lại từ mautrix/meta `98a15d2517e5` (đã gồm sửa ICDC #718), whatsmeow `2e604102efac`, wrapper yumi-team `df5ec17a` + `scripts/native/wrapper-dgw.patch`; export `MxBuildInfo`; bỏ `meta-icdc-backport.patch`. `native-lock.json` có `abi`, `metaCommit`, mục `rollback` (DLL 0.9.4 giữ ở `bridge/native/`). Binding JS (meta-messenger.js 1.1.3, koffi 2.16.3) không đổi; đã kiểm tra mọi hàm `Mx*` có mặt.
- Bridge: `bridge/connectivity.mjs` — trạng thái riêng cho Meta login, Lightspeed (`LIGHTSPEED_SYNC_PENDING/SYNCED/TIMEOUT/FAILED`), E2EE, route, khả năng gửi, giao hàng (`SEND_ACK_TIMEOUT/SEND_UNKNOWN/SEND_VERIFIED`). `ready` và `deliver()` yêu cầu đồng bộ Lightspeed + E2EE + DLL tương thích (`NATIVE_INCOMPATIBLE`). `/status` và `/diagnostics` có `connectivity`, `delivery`, `bridge.native`, `bridge.nativeProblem`. Giai đoạn chẩn đoán `lightspeed`; lỗi Lightspeed không còn bị gộp thành lỗi mạng/tường lửa.
- `SendJobs`: bản ghi `failed` cũ do timeout chờ ack (≤0.9.2, ví dụ 8918a5a1) được phân loại lại `unknown` và giữ khóa chống trùng; `hasVerified()`.
- Extension: popup có dòng "Đồng bộ hộp thư (Lightspeed)" và "Khả năng gửi" (không bao giờ xanh khi chưa có lần gửi được xác nhận); trang Cài đặt hiển thị từng lớp; worker chặn gửi khi `nativeProblem`. Picker: lưu `requestId` trước khi gửi, theo dõi `SendJob`, khôi phục khi mở lại, trạng thái vàng cho đang gửi/chưa rõ, chặn gửi trùng, banner nêu đúng lớp bị chặn.
- `start.bat`: dừng bridge cũ trước rồi mới thay DLL; `ensure-native.mjs` báo rõ khi DLL đang bị nạp.
- `scripts/audit-send-jobs.mjs`: báo cáo chỉ đọc các lần gửi cũ.
- Test mới: `bridge/connectivity.test.mjs` (sync timeout, lỗi đồng bộ bị bỏ qua / fullyReady-like nhưng sync lỗi, mất socket sau ready, DLL không tương thích, reset), `sending.test.mjs` (phân loại lại job cũ, `hasVerified`), `diagnostics.test.mjs`, `worker.test.cjs` (native không tương thích), `picker-logic.test.cjs` và `check-picker-ui.cjs` (unknown/pending không là thất bại, không gửi trùng, khôi phục khi mở lại).

CHƯA kiểm chứng: DLL mới với Meta thật (đồng bộ db 1, ack), gửi sticker native thật, hiển thị trên điện thoại. `npm test` PASS, checksum DLL và `fullyReady` không phải bằng chứng đó.

## 0.9.4

Điều tra lần gửi 8918a5a1 (sticker "nha", WebP động 38 khung, 628 912 byte, gửi cho chính tài khoản đang kết nối):

- Bằng chứng: job `failed` sau 77,1 s (`send-jobs.json`: sending +25 ms → failed +77 127 ms), không phải hết hạn 90 s của bridge; lỗi là `whatsmeow.ErrMessageTimedOut`. Trong `sendfb.go` lỗi này CHỈ phát sinh sau khi upload media và `sendDMV3` (mã hóa + ghi khung lên socket E2EE) đã xong và đang chờ ack của Meta (`defaultRequestTimeout = 75 s`). Vì vậy: bridge đã nhận lệnh, native đã chạy tới bước chờ ack; KHÔNG chứng minh được tin đã/chưa tới nơi. Không có bằng chứng lỗi mạng/tường lửa/VPN.
- Chưa chứng minh được: gửi E2EE cho chính tài khoản mình có được hỗ trợ không (đây là điểm nghi vấn, cần lần thử đối chứng với người nhận khác).
- DLL đang dùng: `messagix.dll` sha256 `c633429…72db` khớp `native-lock.json` (mautrix/meta `c3dd3dd…` + backport ICDC; whatsmeow `7ae702b1eed4` nhúng trong binary). Ba hàm outgoing-event store rỗng chỉ ảnh hưởng nhánh retry-receipt, không nằm trên đường chờ ack ở trên.

Sửa:

- `SEND_ACK_TIMEOUT` (outcome `maybe-sent`) thay cho `META_TIMEOUT`; không còn khuyên "kiểm tra mạng/tường lửa/VPN". Phân loại lỗi gửi mới trong `classifySend`: `SEND_ACK_TIMEOUT`, `SEND_UPLOAD_FAILED`, `SEND_PRECHECK_FAILED`, `NATIVE_HANDLE_LOST`, `SEND_REJECTED`, `META_CHECKPOINT`, `META_SESSION_REJECTED`, `SEND_NATIVE_ERROR`; mỗi lỗi có `outcome` (`not-sent`/`rejected`/`maybe-sent`/`unknown`).
- `SendJobs`: chỉ `failed` khi chắc chắn chưa gửi/bị từ chối; còn lại `unknown` (giữ khóa chống trùng). Tách `execution` (`running`/`settled`/`lost`) khỏi trạng thái giao: lời gọi native còn chạy thì khóa `SEND_BUSY` dù job đã `unknown`. Callback muộn không đảo kết luận của người dùng. Từ chối cùng `requestId` nhưng khác tài khoản/người nhận/nội dung (`REQUEST_ID_CONFLICT`). Ghi nguyên tử (tmp+fsync+rename); không ghi được kho thì KHÔNG gọi native (`PERSIST_FAILED`); job `unknown`/đang chạy không bị dọn; kho hỏng được báo (`jobStore.loadError`).
- Bridge: không đóng client native khi lời gọi gửi còn chạy (chờ tối đa 15 s); callback phiên cũ không ghi route vào phiên mới; `POST /shutdown` tắt êm, từ chối khi đang gửi; `/status` có `nativeBusy`, `jobStore`.
- Gửi thử: cảnh báo `SELF_CHAT_UNVERIFIED` và `ROUTE_UNVERIFIED`; `/live-test/verify` yêu cầu `testId` và báo lỗi thật khi không ghi được; log lấy trạng thái job hiện tại; 404 tra job không còn bị coi là "chắc chắn chưa gửi" (thành `unknown`).
- Worker: kiểm tra phiên bản bridge và native trước MỖI lần gửi (bỏ cache 30 s).
- `start.bat`/`stale-bridge.mjs`: chỉ dừng tiến trình có đường dẫn `bridge\server.mjs` của đúng thư mục này; không dừng chương trình khác giữ cổng, không dừng khi đang gửi; trả mã lỗi đúng.

CHƯA kiểm chứng: gửi native sticker thật thành công (cần bạn chọn người nhận và xác nhận). Test PASS không phải bằng chứng đó.

## 0.9.3

- Nguyên nhân gốc lỗi "Không rõ cầu nối đã nhận lệnh gửi hay chưa (mã 37c20f1a)": tiến trình cầu nối PID 25876 chạy từ 19:26 là bản CŨ trước 0.9.2 (`/status` không có `sendJob`, không có `bridge/private/send-jobs.json`), vì `start.bat` thấy cổng 17839 đang nghe thì báo "đã chạy sẵn" và thoát. Bản cũ gọi native đồng bộ nên treo, và không có `/send-status` nên không tra được mã yêu cầu.
- `/status` có `bridge:{version,pid,startedAt,nativeMismatch}`; extension từ chối gửi (`BRIDGE_STALE`, chưa gửi gì) khi phiên bản cầu nối khác phiên bản extension.
- `start.bat` gọi `scripts/stale-bridge.mjs`: cầu nối cũ (chỉ khi đúng là `bridge\server.mjs`) bị dừng rồi khởi động bản mới.
- Trang gửi thử phân biệt "cầu nối chưa tạo job" (`NOT_RECEIVED`, chắc chắn chưa gửi) với "không hỏi được trạng thái" (chưa rõ).

## 0.9.2

- Sửa gốc lỗi timeout khi gửi: gọi native ngoài luồng chính (koffi async), send job + `/send-status` + `/send-resolve`, trạng thái preparing/pending/sending/submitted/failed/unknown/verified, không tự gửi lại, khóa chống trùng giữ khi kết quả chưa rõ, lưu job qua khởi động lại.
- Trang gửi thử liệt kê toàn bộ sticker (kể cả động/GIF/video) và dùng chung `sticker-prep.js` với Picker; WebP động gửi nguyên byte; GIF động chuyển thành WebP động.
- Thư viện: mỗi lần ghi đọc lại index từ kho (không ghi đè bằng cache cũ giữa các tab), khóa Web Locks, import kiểm tra toàn bộ trước khi xóa khi khôi phục kiểu thay thế.
- Picker: không gắn vào ô bình luận/bài viết; ngữ cảnh theo chính ô nhập (cửa sổ chat nổi trên URL /messages/t/); ánh xạ người nhận gắn theo tài khoản Facebook đang đăng nhập (ánh xạ cũ phải ghép lại một lần).
- Native: `native-lock.json` + `ensure-native.mjs` giữ DLL đã vá sau npm install; `NATIVE_VERSION_MISMATCH`.
- Portable: sửa danh sách tệp cầu nối (thiếu `diagnostics.mjs`).
- Popup: dòng "Lần gửi gần nhất"; không còn nói "bận đăng nhập Meta" cho mọi timeout.
