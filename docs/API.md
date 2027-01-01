# API của Antidetect

Bật trong **Cài đặt**, rồi sao chép token. Địa chỉ gốc: `http://127.0.0.1:35111/v1`. App phải đang mở.

Mọi yêu cầu cần `Authorization: Bearer <token>`. Dữ liệu gửi và nhận đều là JSON. API chỉ nhận kết nối từ máy này và từ chối yêu cầu do trang web gửi. Ai có token thì mở được hồ sơ và đọc được cookie, nên đừng chia sẻ token.

Ví dụ chạy được ngay: [examples/antidetect.py](../examples/antidetect.py), [examples/antidetect.mjs](../examples/antidetect.mjs).

## Hồ sơ

| Lệnh | Việc |
|---|---|
| `GET /profiles` | Danh sách. Lọc bằng `search` (tên, nhãn, ghi chú), `folder`, `tag`, `state` (`starting`, `running`, `stopping`, `stopped`), `proxyId` (để trống là hồ sơ không proxy), `limit`, `offset`. Tổng số nằm ở header `X-Total-Count` |
| `POST /profiles` | Tạo. Thêm `count` (1 đến 500) để tạo hàng loạt, `proxyIds` để chia đều proxy. Luôn trả về danh sách |
| `GET /profiles/{id}` | Một hồ sơ, kèm `state` và `wsEndpoint` nếu đang mở bằng API |
| `PATCH /profiles/{id}` | Sửa, chỉ gửi trường cần đổi |
| `DELETE /profiles/{id}` | Bỏ vào thùng rác. Phải đóng hồ sơ trước |
| `POST /profiles/{id}/clone` | Nhân bản cài đặt, sinh danh tính mới |
| `POST /profiles/{id}/start` | Mở. Trả `wsEndpoint`, `geo`, `warnings` |
| `POST /profiles/{id}/stop` | Đóng |
| `POST /stop-all` | Đóng tất cả |

Trường khi tạo và sửa: `name`, `folder`, `tags` (cách nhau bằng dấu phẩy), `notes`, `proxyId` (`null` là bỏ proxy), `timezone` và `language` (`auto` là theo IP), `startUrl`, `gpuMode` (`varied` hoặc `real`), `extensions` (danh sách thư mục tiện ích đã giải nén), `engine`.

Viết sai tên trường thì API báo lỗi chứ không lờ đi, để hồ sơ không mở bằng IP thật chỉ vì gõ nhầm `proxyId`.

**Đọc `warnings` sau mỗi lần mở.** Ở đó có cảnh báo hồ sơ không có proxy, trùng IP với hồ sơ khác, hoặc IP đổi quốc gia. Proxy hỏng thì hồ sơ không mở và API trả lỗi.

## Cookie

| Lệnh | Việc |
|---|---|
| `GET /profiles/{id}/cookies` | Xuất toàn bộ cookie |
| `POST /profiles/{id}/cookies` | Nhập. Gửi thẳng mảng JSON (Cookie-Editor, EditThisCookie), hoặc `{"text": "..."}` với cookies.txt |

Hồ sơ đang đóng thì app mở ẩn trong chốc lát, không có mạng, rồi đóng lại.

## Thùng rác

| Lệnh | Việc |
|---|---|
| `GET /trash` | Danh sách, lọc như `/profiles`. Hồ sơ trong đây bị xóa hẳn sau 7 ngày |
| `POST /trash/{id}/restore` | Khôi phục |
| `DELETE /trash/{id}` | **Xóa hẳn, không lấy lại được** |

## Proxy

| Lệnh | Việc |
|---|---|
| `GET /proxies`, `GET /proxies/{id}` | Xem, không kèm mật khẩu |
| `POST /proxies` | Thêm: `{"text": "host:port:user:pass", "kind": "http"}`. Mỗi dòng một proxy, `kind` là `http`, `https` hoặc `socks5`. Trả `ids` và `errors` |
| `POST /proxies/{id}/check` | Kiểm tra, trả IP, quốc gia, múi giờ |
| `GET /nord/countries` | Các nước NordVPN có máy chủ: `[{"id": 30, "code": "BR", "name": "Brazil"}]` |
| `POST /profiles/{id}/nord` | Đổi IP NordVPN cho hồ sơ đang đóng: `{"country": "BR", "language": "en-US"}` (`language` không bắt buộc). Cần đã lưu đăng nhập NordVPN trong mục Proxy. Trả `{host, geo}` |
| `POST /nord/assign` | Cho nhiều hồ sơ đang đóng, mỗi hồ sơ một máy chủ NordVPN riêng (IP không đổi giữa các lần mở): `{"ids": ["..."], "country": "US", "language": "en-US", "force": false}`. Hồ sơ đã có máy chủ riêng thì giữ nguyên trừ khi `force` là `true`. Trả `{"assigned": [{"id", "name", "host", "ip"}], "kept": 0, "failed": [{"name", "error"}]}`; `ip` rỗng nghĩa là sẽ biết ở lần mở đầu. |
| `POST /profiles/{id}/kiot` | KiotProxy cho hồ sơ đang đóng. Gắn key: `{"key": "K...", "region": "nam"}` (`region` là `bac`, `trung`, `nam` hoặc bỏ trống; mỗi key chỉ gắn cho một hồ sơ). Đổi IP: gửi `{}` hoặc `{"region": "bac"}`; KiotProxy chỉ cho đổi sau một khoảng chờ tùy gói. Trả về `{"geo": {"ip": "..."}, "info": {"place": "Viettel · Hà Nội", "expiresAt": 0, "nextChangeAt": 0}}` |
| `DELETE /proxies/{id}` | Xóa. Không xóa được khi còn hồ sơ dùng, kể cả trong thùng rác |

## Sao lưu

| Lệnh | Việc |
|---|---|
| `POST /backup` | `{"ids": [...], "password": "ít nhất 8 ký tự"}`, trả `{"data": "..."}` đã mã hóa. Ghi `data` ra file `.adbk` thì mở được trong app |
| `POST /restore` | `{"data": "...", "password": "..."}`, trả danh sách hồ sơ mới |

Bản sao lưu có thông tin hồ sơ, proxy và cookie; không có lịch sử, dấu trang, localStorage và tiện ích.

## Khác

| Lệnh | Việc |
|---|---|
| `GET /` | Lõi đã cài, số hồ sơ, số hồ sơ đang mở |
| `GET /engines` | Các lõi đã cài |

## Lịch

App phải đang mở. Mỗi hồ sơ trong lịch chạy kịch bản một lần mỗi khung giờ, hoặc lặp lại mỗi `everyMin` phút trong khung.

| Lệnh | Việc |
|---|---|
| `GET /schedules` | Các lịch, giới hạn số hồ sơ mở, số việc theo trạng thái trong hôm nay |
| `POST /schedules` | Tạo: `{"name": "Sáng", "script": "file.mjs", "profiles": ["id"], "from": "08:00", "to": "11:00"}`. Thêm được `input`, `days` (0 là Chủ nhật, mặc định cả tuần), `everyMin` (0 là một lần mỗi khung, nhỏ nhất 5), `timeoutMin` (mặc định 30), `enabled` |
| `PATCH /schedules/{id}`, `DELETE /schedules/{id}` | Sửa, xóa. Việc đang chờ của lịch bị bỏ và xếp lại |
| `POST /schedules/{id}/run` | Xếp ngay một lượt, không cần đúng giờ |
| `GET /jobs` | Hàng đợi và các việc gần đây. `state`: `waiting`, `running`, `done`, `error` (chưa chạy được), `review` (chạy dở rồi hỏng, không tự chạy lại), `missed` (hết khung giờ) |
| `POST /schedules-pause` | `{"paused": true}`: không mở thêm hồ sơ mới; việc đang chạy chạy nốt |
| `POST /sheet-sync` | Đồng bộ Google Sheet ngay |

Cột Hồ sơ nhận ID ngắn chép từ app (`#a1b2c3d4`, phía sau ghi gì cũng được), ID đầy đủ hoặc tên. Nhiều máy có thể đọc chung một bảng: máy không có hồ sơ để dòng đó cho máy khác, sau 150 giây không máy nào nhận mới báo lỗi. Dòng ghi tay thiếu Kịch bản hoặc Việc thì app chờ; ghi đủ rồi phải để yên khoảng một phút mới được nhận (`POST /sheet-sync` hoặc nút Đồng bộ ngay thì khỏi chờ). Khung **Giao việc** ở mục Lịch ghi sẵn dòng vào bảng và chạy ngay, hoặc lưu nháp để chạy sau.

Nối Google Sheet: mục Lịch, bấm **Đăng nhập Google và chọn bảng** (hoặc **Tạo bảng mới**). Lần đầu trên mỗi máy, app hỏi file mã ứng dụng: file JSON loại Desktop app tạo ở Google Cloud, đã bật Google Sheets API, Google Drive API và Google Picker API. App chỉ được dùng bảng bạn chọn hoặc bảng app tạo. Mã ứng dụng còn ở trạng thái Testing thì cứ 7 ngày phải đăng nhập lại, và chỉ email trong danh sách Test users đăng nhập được. Cách nối bằng Apps Script vẫn dùng được. Cột Máy cho biết máy nào đã nhận dòng đó. Cột Cuộc trò chuyện (chỉ có khi nối bằng đăng nhập Google): app ghi link sau mỗi việc Muse làm một lần. Dòng có link mà ô Trạng thái trống thì app mở lại đúng hồ sơ, nhắn nội dung cột Việc vào chat đó; muốn chat mới thì xóa link.

Muse làm việc ở hai chỗ, chọn ở cột Kịch bản. `giao-viec-muse`: trên máy cloud của Muse. `giao-viec-muse-chrome`: ngay trong trình duyệt của hồ sơ, dùng IP và các tài khoản đã đăng nhập ở đó. Cách này cần gắn tiện ích Muse cho hồ sơ: mục Tiện ích, dán link `https://chromewebstore.google.com/detail/jnakhhjmpmoohbjgfccbccfoifnmbdjd`. App chỉ tính là xong khi Muse thôi điều khiển tab và đã báo `[HOÀN TẤT]`; ảnh trang cuối được lưu cùng kết quả.

Trang giao việc cũng giao được cả hai kiểu: ô Làm ở đâu chọn Cloud của Muse thì Muse tự lấy việc theo lịch; chọn Chrome trong Antidetect thì app hỏi trang 15 giây một lần, tự mở hồ sơ, làm rồi trả kết quả về trang.

Khi Muse hỏi quyền, kịch bản Giao việc cho Muse tự bấm cho phép mọi thứ (`cho_phep` = `co`, mặc định), kể cả mua và xóa. Với lịch chạy trên máy cloud của Muse, nó chọn "Luôn cho phép nhiệm vụ đã lên lịch này". Đặt `tru` để tự bấm trừ mua hàng, mật khẩu và xóa; đặt `khong` để bạn tự bấm hết. Những gì app đã cho phép được ghi ở cuối câu trả lời.

Cột Ngày của Google Sheet nhận: để trống (làm một lần), `05/01/2027`, `05/01/2027 - 10/01/2027`, `Mỗi ngày`, `T2, T4, T6`, `Mùng 1, 15 hằng tháng`. Mỗi lượt chạy xong được ghi thêm vào trang tính Nhật ký. Ghi `Dừng` vào ô Trạng thái để bỏ một dòng. Khung giờ trôi qua lúc app tắt thì ghi Lỡ hẹn, không làm bù.

## Mã lỗi

Lỗi trả về `{"error": "..."}`. `400` sai dữ liệu hoặc không làm được lúc này, `401` sai token, `403` gọi từ trang web, `404` không có, `413` dữ liệu quá 50 MB.

## Lưu ý khi viết script

- Dùng `browser.contexts()[0]` có sẵn. Tạo context mới thì không có cookie của hồ sơ.
- Đừng đổi user agent, viewport hay múi giờ qua Playwright, vì sẽ lệch với danh tính của hồ sơ.
- Hồ sơ mở bằng tay trong app không có `wsEndpoint`. Muốn điều khiển thì đóng rồi mở lại bằng API.
