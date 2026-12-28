# Kết quả đo lõi, 23/12/2026

Máy: Windows 10, GTX 1050 Ti. Mốc: Chrome 159 thật.

## Lõi tự build 159.0.8154.112 (đang dùng)

| Phép thử | Kết quả |
|---|---|
| Test tự động | Đạt hết: unit 7, proxy 3, dữ liệu 4, fingerprint 2, cài lõi 1, nâng lõi 150 → 159 1 |
| So với Chrome 159 thật | Danh sách API của `window` và `navigator` giống hệt; header HTTP chỉ khác RAM và số bản vá (`.112` so với `.113`) |
| RAM | JavaScript và header `Device-Memory` khớp nhau |
| Pixelscan, 8 hồ sơ | 8/8 "consistent", "No masking detected" |
| IPhey, 4 hồ sơ | 4/4 "Trustworthy" |
| CreepJS, 2 hồ sơ | 0% headless, 0% stealth, 25% like headless |
| BrowserScan, 2 hồ sơ | 90%, trừ 10% vì tên múi giờ Việt Nam |
| Canvas, 8 hồ sơ | 8/8 khác nhau |

Lõi này không có phần giả canvas, font và âm thanh. Các số đo từ đây trở xuống là của fingerprint-chromium 150.0.7871.186.

## Lỗi của lõi và cách app tránh

| Phần của lõi | Kết quả đo | App xử lý |
|---|---|---|
| Giả Canvas | Bản 150 làm sập trang khi web đọc ảnh Canvas hoặc WebGL. Bản 144, 148, 150 đều trả độ rộng chữ gần bằng 0 vì bản vá nhân với nhiễu thay vì `1 + nhiễu` | Tắt |
| Giả font | Giấu ngẫu nhiên font Windows; Pixelscan báo "Masking detected" ở 3 trong 8 hồ sơ `varied` | Tắt |
| Giả âm thanh | `sampleRate` đọc ra 44099.99 thay vì 44100 | Tắt, giữ giá trị giống Chrome thật |
| Giả GPU | Không giả WebGPU, nên lộ card thật trong khi WebGL khai card khác | Chặn WebGPU |
| Phiên bản Windows | Luôn khai Windows 11 | Khai theo máy thật |
| Số nhân CPU | Có số hiếm như 26, 30 | Chọn từ các số phổ biến |

## Sau khi xử lý

| Phép thử | Kết quả |
|---|---|
| Pixelscan, 10 hồ sơ | 10/10 "consistent", "No masking detected" |
| IPhey, 4 hồ sơ | 4/4 "Trustworthy", 100 điểm |
| CreepJS, 2 hồ sơ | 0% headless, 0% stealth, 25% like headless; Chrome thật cũng 25% |
| BrowserScan, 2 hồ sơ | 90%. Trừ 10% vì coi `Asia/Saigon` khác `Asia/Ho_Chi_Minh` |
| Canvas, 8 hồ sơ | 8/8 khác nhau. App đổi tương phản và gamma chữ theo seed, không sửa điểm ảnh; vẽ 4.096 điểm ảnh rồi đọc lại đúng hết |
| Mở lại 20 lần | Danh tính không đổi |
| WebRTC | Không lộ địa chỉ IP |
| Ngắt proxy giữa chừng | Trang không tải được, không đi thẳng |

## Giới hạn

- *(Ảnh WebGL đã sửa, xem mục cuối.)* **Ảnh WebGL, âm thanh và danh sách font giống nhau giữa các hồ sơ**, vì đều là của máy thật. Âm thanh thì gần như mọi máy Windows dùng Chrome đều giống nhau, nên không đáng lo. Trang web có thể dùng điểm chung này để nghi ngờ các hồ sơ cùng một máy.
- Card WebGL khai báo không khớp với ảnh do card thật vẽ. Hệ thống có dữ liệu lớn về cặp card và ảnh có thể nhận ra. Chế độ "Dùng card thật" không có mâu thuẫn này, đổi lại các hồ sơ giống nhau hơn.
- Lõi 159 không tự cập nhật. Khi Chrome ra bản mới thì phải build lại.
- Có 51 card để chọn (xem mục cuối). Quá 51 hồ sơ thì chắc chắn có hồ sơ trùng tên card.
- Chưa thử với proxy thật, chỉ thử proxy HTTP và SOCKS5 giả lập có mật khẩu.
- Các trang kiểm tra công khai không đại diện cho hệ thống chống gian lận của từng nền tảng.

## So với GPMLogin Global 5.1.4, 23/12/2026

4 hồ sơ nháp mỗi bên, cấu hình mặc định, không proxy. GPM dùng lõi 156, bản mới nhất API của nó liệt kê. Script: `tests/lab/versus.ts`.

| Mục | App mình | GPMLogin | Chrome 159 thật |
|---|---|---|---|
| Phiên bản lõi | 159 | 156 | 159 |
| Canvas khác nhau | 4/4 | giống nhau cả 4 | |
| Âm thanh | bằng Chrome thật | mỗi hồ sơ một giá trị khác Chrome thật | |
| Ảnh WebGL | giống nhau | giống nhau | |
| WebGPU | không có card | khớp hãng card với WebGL | có card |
| WebRTC | không có ứng viên nào | có, ra IP công khai | có |
| Card, RAM, CPU | hợp lý | 1/4 hồ sơ khai card Intel 4 Series (Direct3D 9) với 24 nhân | |
| Pixelscan | 4/4 đạt | 4/4 đạt | |
| CreepJS | như nhau | như nhau | |
| BrowserScan | 90% | 80% (thêm lỗi IP WebRTC khác IP web) | |
| IPhey | 4/4 Trustworthy | 4/4 Unreliable | Unreliable |

IPhey chê cả Chrome thật trên máy này nên không dùng để chấm GPM; chưa rõ nguyên nhân. WebRTC trống và WebGPU không có card là điểm khác Chrome thật của app mình.

## Lõi 159 sửa WebRTC và WebGPU (23/12/2026)

Thay cho các dòng WebRTC, WebGPU và BrowserScan của app mình ở các bảng trên.

| Phép thử | Kết quả |
|---|---|
| WebRTC, không proxy | Như Chrome thật: tên `.local` và IP mạng |
| WebRTC, có proxy (HTTP và SOCKS5 giả lập) | Chỉ tên `.local` và IP proxy; máy chủ STUN thử nhận 0 gói UDP; SDP và getStats không có địa chỉ của máy |
| WebRTC, có proxy và đã cấp quyền mic/camera | Không lộ địa chỉ của máy |
| Nối hai đầu trong cùng trang | Được, cả khi có proxy |
| WebGPU | Cùng hãng card với WebGL ở 8/8 hồ sơ, cả trong worker; tính toán đúng |
| Pixelscan, IPhey, CreepJS | 4/4 consistent, 4/4 Trustworthy, 0% headless và 0% stealth |
| BrowserScan | 80%, bằng Chrome thật trên máy này; trừ vì tên múi giờ và vì web đi IPv6 còn WebRTC thấy IPv4 |

Giới hạn:
- Có proxy thì gọi video trực tiếp bằng UDP không chạy, chỉ còn TURN qua TCP.
- Câu trả lời STUN được tạo tại chỗ. Trang tự dựng máy chủ STUN và đối chiếu sẽ biết không có gói nào tới.
- WebGPU chỉ đổi tên card; danh sách tính năng vẫn của card thật (GTX 1050 Ti không có `shader-f16`, card đời mới thường có).

## So lại với GPMLogin sau khi sửa WebRTC và WebGPU (23/12/2026)

GPMLogin Global 5.1.4, lõi 156, cấu hình mặc định; 4 hồ sơ nháp mỗi bên, không proxy. Lệnh: `tests/lab/versus.ts`, `tests/lab/versus-proxy.ts`.

| | App mình (159) | GPMLogin (156) | Chrome thật (159) |
|---|---|---|---|
| Canvas | 4/4 khác nhau | cả 4 giống nhau | |
| Âm thanh | bằng Chrome thật | mỗi hồ sơ một giá trị, khác Chrome thật | |
| WebRTC | 2 host `.local` + 2 srflx | chỉ 2 srflx, thiếu host | 2 host `.local` + 2 srflx |
| WebGPU khớp WebGL | 4/4 | hãng 4/4; HD Graphics 530 khai `gen-7`, bảng của Dawn là `gen-9` | |
| Phần cứng lạ | không thấy | RTX 4080 đi với 2 nhân và 4 GB RAM (1/4) | |
| Ảnh WebGL, font, tính năng WebGPU | giống nhau giữa các hồ sơ | giống nhau giữa các hồ sơ | |
| Pixelscan | 4/4 | 4/4 | đạt |
| CreepJS | 0% headless, 0% stealth | như nhau | như nhau |
| BrowserScan | 80% | 80% | 80% |
| IPhey | 4/4 Trustworthy | 4/4 Unreliable | Unreliable, nên không tính điểm |
| Proxy giả lập: gói UDP tới STUN trên loopback | 0 | 0 | |

## Thêm card đồ họa (23/12/2026)

App chọn card cho hồ sơ mới từ 51 card NVIDIA, Intel, AMD trong `src/core/gpus.ts` và lưu cùng hồ sơ. Mã card đối chiếu với danh sách PCI ID bản 20/12/2026, kiến trúc với bảng của Dawn trong Chromium 159. Hồ sơ cũ không có card lưu sẵn thì vẫn chọn theo seed như trước.

| Phép thử | Kết quả |
|---|---|
| Từng card, trong trang và worker (`tests/lab/cards.ts`) | 51/51: WebGL đúng tên và mã, WebGPU đúng hãng và kiến trúc |
| Tham số thiếu hoặc sai dạng | Chọn theo seed như cũ |
| 20 hồ sơ đầu tiên | Ít nhất 15 card khác nhau; CPU và RAM hợp với card |
| Pixelscan, IPhey, CreepJS, BrowserScan | 4/4 consistent, 4/4 Trustworthy, 0% headless và 0% stealth, 80% |

Giới hạn: chỉ tên, mã và vài thông số theo hãng thay đổi. Thông số WebGL lấy từ mẫu cùng hãng, không đo trên từng card. Tên card, bộ CPU và RAM đi kèm, độ phổ biến là ước lượng của người viết. Ảnh WebGL và danh sách tính năng WebGPU vẫn của card thật trên máy.

## Đo lại với GPMLogin sau khi thêm card (23/12/2026)

GPMLogin Global trên máy vẫn là 5.1.4, lõi 156. GitHub có bản GPM Chromium 158 (17/12/2026) nhưng app này chưa cho chọn, nên chưa đo được. 4 hồ sơ nháp mỗi bên, mặc định, không proxy.

| Mục | App mình | GPMLogin | Chrome 159 thật |
|---|---|---|---|
| Canvas | 4 giá trị khác nhau | 1 giá trị cho cả 4 | |
| Âm thanh | bằng Chrome thật | 4 giá trị, không cái nào bằng Chrome thật | |
| WebRTC, số ứng viên | 4 | 2, thiếu loại `.local` | 4 |
| WebGPU khớp WebGL | 4/4 | 4/4 | |
| Card khác nhau | 4/4 | 4/4 | |
| Bộ card, CPU, RAM | hợp lý 4/4 | 2/4 vô lý: RTX 3050 Ti Laptop với 2 luồng và 4 GB; Intel HD 0x5A84 (dòng Celeron, Pentium) với 16 luồng | |
| Ảnh WebGL | giống nhau, bằng Chrome thật | giống nhau, bằng Chrome thật | |
| Pixelscan, CreepJS, BrowserScan | 4/4 đạt, 0%/0%, 80% | 4/4 đạt, 0%/0%, 80% | |
| IPhey | 4/4 Trustworthy | 4/4 Unreliable | Unreliable (lần đo trước) |

## Ảnh WebGL theo hồ sơ (23/12/2026)

Lõi lệch khung nhìn Direct3D dưới 1/16 điểm ảnh (`engine/port_webgl_image.py`), không sửa điểm ảnh sau khi vẽ. Hồ sơ mới được gán một trong 255 mức, lưu cùng hồ sơ. Hồ sơ cũ và chế độ "Dùng card thật" giữ ảnh của card thật.

| Phép thử (`tests/lab/webgl-image.ts`) | Kết quả |
|---|---|
| 12 mức lệch, 3 cảnh vẽ | 12/12 ảnh khác nhau ở mỗi cảnh |
| Mở lại | Cùng ảnh |
| Hình vuông, khung nhìn nhỏ, tam giác ghép kín, chép texture, tọa độ, đọc bằng hai đường | Đúng từng điểm ảnh như Chrome thật |
| Canvas 2D | Không đổi |
| Pixelscan, IPhey, CreepJS, BrowserScan | 4/4 consistent, 4/4 Trustworthy, 0% headless và 0% stealth, 80% |

Giới hạn:
- **Dải màu phủ kín khung 256 điểm ảnh lệch 1 đơn vị ở một phần điểm ảnh.** GTX 1050 Ti và bộ vẽ WARP đều ra đúng tuyệt đối, nên trang web viết riêng phép thử này có thể nhận ra. Chưa thấy trang kiểm tra nào làm vậy.
- Ảnh tạo ra không trùng với card nào có thật. Hệ thống có dữ liệu lớn có thể thấy đây là ảnh lạ.
- Chương trình WebGL có đọc texture, và ảnh vẽ bằng WebGPU, không được đổi.
- Lệch âm làm mất hàng điểm ảnh ở mép, nên chỉ dùng lệch dương.

## anti.bot, 25/12/2026

Trang chấm khắt khe hơn Pixelscan, CreepJS, BrowserScan. Mỗi hồ sơ mở như mở tay (trang tự chấm xong mới nối vào đọc), không proxy. Giới hạn của trang: 20 lượt chấm mỗi IP trong 24 giờ.
Script: `tests/lab/antibot.ts`, `antibot-matrix.ts`, `antibot-nexium.ts`, `antibot-gpm.ts`, `antibot-gologin.ts`.

| Bên | Chống phát hiện | Đồ họa | Tự động hóa | Ghi chú |
|---|---|---|---|---|
| Chrome 159 thật | 10 | không báo lỗi | không | |
| Nexium 1.1.240, lõi 158 | 0 | nhất quán (khai GTX 1070 Mobile trên máy 1050 Ti) | không | rủi ro phiên 80 vì WebRTC lệch địa chỉ |
| App mình, card thật | 10 | nhất quán | không | canvas "cần xem xét" |
| App mình, card giả + lệch ảnh WebGL (trước khi sửa) | 90 | "FAKE WEBGL IMAGE" / mismatch, 45 | không | |
| GPMLogin 5.1.4 lõi 156, 5.2.1 lõi 159 | 10 | chưa chấm xong | 90 | mở qua API; âm thanh bị ghi giả |
| GoLogin, Orbita 159 | 90, gọi đúng tên GoLogin | đáng ngờ, 10 | không (1 trong 5 lần bị ghi) | 3–4 mục dấu vân tay bị giả |

Tách nguyên nhân (`antibot-matrix.ts`, card thật của máy là GTX 1050 Ti):

| Card khai | Lệch ảnh WebGL | Đồ họa | Chống phát hiện |
|---|---|---|---|
| GTX 1070 | không | nhất quán | 10 |
| RTX 4060 Ti | không | nhất quán | 10 |
| GTX 1060 6GB (tạo theo cách mặc định sau khi sửa) | không | nhất quán | 10 |
| AMD RX 6600 | không | đáng ngờ, 10 ("đồ họa không nhất quán") | 10 |
| Intel UHD 630 | không | đáng ngờ, 10 | 10 |
| GTX 1050 Ti | 3,5 | nhất quán | 10 |
| GTX 1050 Ti | 9,11 | mismatch, 45 | 90 |
| GTX 1070 | 3,5 | mismatch, 45 | 10 |
| RTX 4060 Ti | 7,2 | FAKE WEBGL IMAGE, 45 | 90 |

Kết luận và thay đổi: bỏ hẳn `--fingerprint-webgl-image` (app không truyền nữa, kể cả với hồ sơ cũ đã lưu độ lệch); hồ sơ mới chỉ nhận card cùng hãng với card thật (`Store.gpuVendor`, lấy từ `app.getGPUInfo`). Hồ sơ cũ giữ nguyên card đã lưu. Sau khi sửa mới đo lại được 1 hồ sơ mặc định (nhất quán, 10) trước khi chạm giới hạn 20 lượt; cần đo lại thêm khi hết giới hạn.

## So với Chrome thật bằng script bề mặt của anti.bot, 25/12/2026

`tests/lab/surface.ts` chạy `surface-v1.js` của anti.bot (tải về, để ngoài repo) trên trang trong máy, ở app mình, Chrome 159 thật và Nexium, rồi so khoảng 300 trường. Không gửi gì về anti.bot.

| Điểm lệch | Chrome thật, Nexium | App mình trước | Cách sửa |
|---|---|---|---|
| `hrefTranslate` trên thẻ `a` | có | không | `launcher.ts`: pref `translate.enabled` + biến môi trường `GOOGLE_API_KEY` giả |
| Widevine | có | không | Đã thử mượn `WidevineCdm` của Chrome qua liên kết thư mục; **gỡ bỏ ngày 26/12/2026** vì Fingerprint.com bắt được (xem cuối file) |
| Giọng đọc | 22 (3 Microsoft + 19 Google) | 3 | `engine/port_voices.py`, đã build lại lõi và cài vào app; đếm lại đủ 22 giọng, khớp Chrome thật |

Sau hai sửa đầu, app mình chỉ còn khác Chrome thật ở số giọng đọc (ngoài các giá trị theo hồ sơ). Test: `tests/e2e-parity.test.ts` (đặt `EXPECT_GOOGLE_VOICES=1` sau khi có lõi mới).
Chưa xác nhận trên anti.bot: hết 20 lượt/ngày.

## 12 trang kiểm tra công khai, 26/12/2026 (lõi 159 có giọng đọc, bỏ thanh cảnh báo)

Mỗi trang một hồ sơ nháp card giả NVIDIA (`varied`), không proxy, trang tự chạy xong mới nối vào đọc; Chrome thật 159 đo cùng lúc, cùng cách. Script: `node tests/lab/sites.ts <minh|chrome> [giây] [gpuMode] [trang,...]`, kết quả thô trong `.data/sites/`.

| Trang | App mình | Chrome thật |
|---|---|---|
| CreepJS | 0% headless, 0% stealth, 25% like headless | y hệt |
| BrowserScan | 90%, trừ vì "IP khác nhau" (web IPv6, WebRTC IPv4) | trừ 10% vì múi giờ |
| BrowserScan bot | Normal | Normal |
| Pixelscan | consistent, No masking, No automated behavior | y hệt |
| Pixelscan bot | mọi mục Clear | CDP "Detected" (do script nối vào Chrome thật) |
| IPhey | Trustworthy, 100 | Trustworthy, 100 |
| bot.sannysoft.com | đạt hết | đạt hết |
| deviceandbrowserinfo "are you a bot" | human, 22/22 mục false | y hệt |
| rebrowser bot-detector | chỉ đỏ `runtimeEnableLeak` (do script nối vào đọc) | y hệt |
| bot.incolumitas.com | 35 OK, 1 FAIL (WEBDRIVER, do script nối vào) | y hệt |
| fv.pro | không proxy, Fraud 2% | y hệt |
| Fingerprint.com playground | xem dưới | sạch, suspect 2 |

Fingerprint.com (bản demo, họ ghi rõ là bộ tín hiệu rút gọn): bot "not detected" ở mọi lần. Card thật 1 lần: sạch. Card giả 8 lần: 2 lần đo lẻ sạch (suspect 4), 1 lần đo lẻ bị "Browser Tampering", và khi mở 6 hồ sơ cùng lúc thì 5/6 bị `anti_detect_browser: true` (suspect 7). Các hồ sơ đó chung IP, chung âm thanh, font, hình canvas nhưng khác card, số luồng, RAM. Chưa tách được nguyên nhân là do card giả hay do nhiều "máy" khác nhau cùng một IP trong vài phút.

### Cùng 12 trang với GPMLogin, GoLogin, Nexium (26/12/2026)

Mỗi bên một hồ sơ, không proxy, lần lượt từng trang (`node tests/lab/sites-others.ts`). GPMLogin 5.2.1 lõi 159 và Nexium lõi 158 dùng hồ sơ nháp; GoLogin dùng hồ sơ có sẵn (Orbita 159, khai Chrome 158).

| Trang | App mình | GPMLogin | GoLogin | Nexium |
|---|---|---|---|---|
| CreepJS | 0% headless, 0% stealth | như mình | trang không tải, chưa đo | trang không tải, chưa đo |
| BrowserScan | 90% (IP web khác IP WebRTC) | 100% | 90% (cùng lý do) | 100% |
| BrowserScan bot, Pixelscan, Pixelscan bot, IPhey, sannysoft, deviceandbrowserinfo, fv.pro | sạch | sạch | sạch | sạch |
| rebrowser | đỏ `runtimeEnableLeak` (do script nối vào) | đỏ thêm `ipcFloodingProtection`, vàng `popupBlocking` | không đỏ | không đỏ |
| Fingerprint.com | 1 hồ sơ lẻ: sạch, suspect 4 (nhưng xem đoạn trên: 6/9 lần card giả bị gọi tên) | `anti_detect_browser: true`, suspect 9 | `anti_detect_browser: true`, suspect 9 | sạch, suspect 4 |

## Tìm nguyên nhân: Fingerprint.com và BrowserScan (26/12/2026, lõi 159 + `port_rtc_v4.py`)

### Fingerprint.com gắn cờ `anti_detect_browser`: do Widevine mượn của Chrome

Cách tìm, mỗi dòng là một phép đo trên demo.fingerprint.com/playground (không proxy trừ khi ghi rõ):

| Phép đo | Bị cờ |
|---|---|
| Hồ sơ mở qua app, từng cái một, card thật | 2/4 |
| Hồ sơ mở qua app, từng cái một, card giả | 2/4 |
| Cùng một seed đo hai lần (3 seed) | kết quả không lặp lại: cùng seed lúc bị lúc không |
| Hồ sơ khai đúng 48 luồng CPU của máy | 3/8 |
| Chrome thật, 5 lần liên tiếp | 0/5 |
| Lõi mình chạy thẳng, không cờ nào | 0/6 |
| Lõi mình chạy thẳng, đủ bộ cờ vân tay như app | 0/6 |
| Như trên + `GOOGLE_API_KEY=x` | 0/6 |
| Như trên + `Preferences` có `translate.enabled` | 0/6 |
| Như trên + **liên kết `WidevineCdm` của Chrome** | **6/6** |
| Qua app, 6 hồ sơ cùng lúc, trước khi sửa | 6/6 |
| Qua app, 6 hồ sơ card giả cùng lúc, **sau khi bỏ Widevine** | **0/6** |

Vậy không phải card giả, không phải ảnh Canvas chữ, không phải số nhân CPU. Cờ có điểm máy học gần 0 và `tampering_confidence: low`, tức một luật riêng chứ không phải mô hình (GPMLogin và GoLogin bị mô hình chấm 0,96).

Vì sao Widevine lộ (`tests/lab/eme.ts`): mọi câu hỏi `requestMediaKeySystemAccess` trả lời giống Chrome thật, nhưng `generateRequest` thì Chrome thật phát yêu cầu 2 byte (xin chứng chỉ dịch vụ), còn lõi mình phát thẳng yêu cầu giấy phép 1710 byte. Widevine kiểm chữ ký của Google trên `chrome.exe`; lõi tự build không có nên nó chạy ở chế độ máy chủ chưa xác thực. Chữ ký này không làm giả được, nên cách đúng là không nạp Widevine (`launcher.ts` gỡ cả liên kết cũ khi mở hồ sơ). Đổi lại: trang cần DRM (Netflix, Spotify web...) không phát được trong hồ sơ.
Lúc đo từng cái một chỉ bị khoảng 40% vì hồ sơ mới cần một lúc mới đăng ký xong Widevine; trang chạy sớm thì chưa thấy.

Hai điều khác thấy được trong lúc đo:
- Cùng một IP, Fingerprint.com ghép 14 hồ sơ khác seed, khác card thành **một** mã khách (độ tin 0,87–0,99); một hồ sơ GPMLogin cũng bị ghép chung. Mỗi hồ sơ đi một proxy Nord khác thành phố thì nhận mã khách riêng (4/4). Tức là tách hồ sơ phải có IP riêng, vân tay khác nhau chưa đủ.
- IP Nord bị nhận là VPN ở 5/5 lượt (suspect 5–33). Thuộc về IP, không phải trình duyệt.

### BrowserScan trừ 10% "IP addresses are different": không phải lỗi của lõi

Trang (`f13.js` của họ) mở hai kết nối: STUN Google cho dòng "WebRTC STUN", và TURN `aa.online-metrix.net` (chỉ có IPv4) cho dòng "WebRTC". Mạng ở máy này ra web bằng IPv6, nên dòng TURN luôn là IPv4 và khác IP web.
- Chrome thật 159 trên cùng máy: cũng bị trừ đúng mục này (80%, cộng thêm mục múi giờ). `tests/lab/rtc.ts`: ứng viên ICE của lõi mình ở chế độ không proxy giống hệt Chrome thật (host mDNS ×2, srflx IPv4 + IPv6).
- Hồ sơ có proxy: IP web và srflx trùng nhau, trang cho 100%; dòng "WebRTC" ghi "disabled" vì TURN qua UDP không đi qua proxy được (đúng ý: không gói UDP nào ra khỏi máy).
- Sửa trong đợt này (`engine/port_rtc_v4.py`): hồ sơ có proxy trước đây còn một ứng viên host IPv6 và lỗi 701 "STUN host lookup" cho ổ cắm IPv6; giờ chỉ còn một host mDNS + một srflx IPv4, như máy chỉ có IPv4. Có phép thử trong `tests/e2e-proxy.test.ts` (trượt trên lõi cũ, đạt trên lõi mới).

Đính chính bảng bốn bên ở trên: "Nexium 100%" trên BrowserScan là trang chưa tải xong (ô IP còn `---`), không phải kết quả đo. GPMLogin 100% là vì nó tắt hẳn WebRTC.

Sau khi sửa (hồ sơ card giả, không proxy): Fingerprint.com 0/6 bị cờ; CreepJS 31% like headless, 0% headless, 0% stealth (Chrome thật đo cùng lúc: y hệt); Pixelscan, Pixelscan bot, IPhey 100, sannysoft, deviceandbrowserinfo, fv.pro sạch; rebrowser và incolumitas chỉ còn mục do script đo nối vào. Bộ test 24/24.

## anti.bot đo lại, 26/12/2026 15:50 (lõi 159 + `port_rtc_v4.py`, không nạp Widevine)

Hai hồ sơ nháp, không proxy (`node tests/lab/antibot.ts varied,real 100 nvidia`). Card giả và card thật cho kết quả giống hệt nhau.

| Mục | Kết quả |
|---|---|
| Tự động hóa | không phát hiện, 0 |
| Chống phát hiện | 10 (bằng Chrome 159 thật), không nhận ra sản phẩm nào |
| Tính toàn vẹn đồ họa | nhất quán, 0 |
| Âm thanh, môi trường máy | nhất quán, 0 |
| Bề mặt trình duyệt | "suspicious", 10 |
| Tính toàn vẹn dấu vân tay | "cần xem xét", 1 nhóm (lần đo 25/12 là canvas; lần này chưa xem là nhóm nào), trang không quy ra điểm |

Bỏ Widevine không làm điểm xấu đi. Chưa đo Chrome thật cùng lượt nên chưa biết "bề mặt 10" có phải mức nền của máy này không.

### Chrome thật đo cùng lượt, 26/12/2026 (`node tests/lab/sites.ts chrome|minh 100 real antibot`, chạy song song)

Chrome 159 thật và hồ sơ app mình (card thật) cho đúng một kết quả ở mọi mục đầu trang: rủi ro phiên "xem xét · toàn vẹn", dấu vân tay "1 nhóm cần xem xét", chống phát hiện 10, tự động hóa 0, danh tính 0, bề mặt trình duyệt "suspicious" 10, đồ họa 0, âm thanh 0, lưu lượng 9. Vậy các mục còn lại là mức nền của máy và cách đo này, không phải của lõi.
Lưu ý: cả hai đều được mở kèm cổng gỡ lỗi để script đọc kết quả sau khi trang chấm xong; chưa đo Chrome mở tay hoàn toàn.

### Nexium đo cùng buổi, 26/12/2026 khoảng 16:05 (`antibot-nexium.ts`, 1 lượt; lượt lặp lại bị chặn vì hết 20 lượt/24 giờ)

Nexium 1.1.x, lõi 158.2615.10, hồ sơ nháp khai MX250: chống phát hiện 0, bề mặt trình duyệt "consistent" 0, dấu vân tay "1 nhóm cần xem xét", đồ họa chưa chấm, tự động hóa "AUTOMATED BROWSER" 90, thêm "WebRTC address differs from the address of the page" và "Anti-detect browser seen on this machine before: GoLogin".
Không so được mục tự động hóa: hồ sơ Nexium mở ra ở trang tab mới nên script phải ra lệnh chuyển trang qua kênh điều khiển trước khi trang chấm, còn Chrome thật và app mình tự mở thẳng anti.bot, không ai chạm vào trong lúc chấm. Hôm 25/12 cùng script này Nexium không bị ghi tự động hóa; chưa đo lặp lại được.

## Hồ sơ điện thoại (26/12/2026, lõi 159 + `port_mobile.py`, `port_mobile_gl.py`, `port_mobile_fonts.py`)

Hồ sơ nháp, không proxy, mạng nhà. Chưa có số liệu từ điện thoại Android thật để đối chiếu.

### Test trên máy (`tests/e2e-mobile.test.ts`, 2/2 đạt; `tests/mobile.test.ts` 3/3)

Với 3 máy mẫu chọn ngẫu nhiên mỗi lần chạy, trang đọc được đúng giá trị của máy mẫu ở: UA, `navigator.platform`, RAM, client hints (JS và tiêu đề HTTP), màn hình, tỉ lệ điểm ảnh, kích thước khung nhìn, hướng màn hình, 5 điểm chạm, con trỏ thô không hover, không plugin, `connection.type`, tên card WebGL/WebGPU; cả trong worker và trong khung con khác nguồn. Bấm chuột ra sự kiện chạm (`pointerdown:touch`, `touchstart`, `click:touch`), không có sự kiện con trỏ chuột. Trang không có thẻ viewport rộng 980. Còn nguyên sau khi công cụ tự động tắt giả lập, trong cửa sổ `window.open`, sau khi đóng mở lại. Phông: 7 họ phông Android dò ra được; Arial, Times New Roman... ánh xạ sang Roboto, Noto Serif như Android; 11 phông Windows không dò ra được, kể cả qua `local()` của CSS. Hồ sơ máy tính mở cạnh đó vẫn là Windows, 0 điểm chạm, còn phông Windows.

Bộ test hồ sơ máy tính trên lõi mới: 25/25 và 5/6 (1 bài tự bỏ qua).

### 12 trang công khai (`DEVICE=android node tests/lab/sites.ts minh ...`, 1 hồ sơ mỗi trang)

| Trang | Kết quả |
|---|---|
| Pixelscan | "Your Browser Fingerprint is consistent", Chrome 159 on Android, No masking detected, No automated behavior |
| Pixelscan bot | You're Definitely a Human |
| IPhey | Trustworthy; Mobile Chrome; Hardware và Software "Everything is fine" |
| BrowserScan bot | 18 mục Normal, không mục nào bất thường |
| BrowserScan | 100% (lúc đọc ô IP chưa tải xong, nên coi là chưa đủ) |
| CreepJS | 31% like headless, 0% headless, 0% stealth (như Chrome thật và hồ sơ máy tính); touch device: true |
| deviceandbrowserinfo | You are human, mọi cờ false |
| sannysoft | chỉ "Plugins" báo failed, đúng với điện thoại (Chrome Android không có plugin) |
| rebrowser | sạch, kể cả "mobileEmulation: No signs of mobile emulation"; mục đỏ duy nhất do script đo nối vào |
| incolumitas | chỉ mục plugin (như trên) và mục do script đo |
| fv.pro | Fraud Score 2% |
| **Fingerprint.com** | **bị cờ**: nhận là Android, Chrome Mobile, đúng mã máy; bot not detected; nhưng `tampering: true`, `anti_detect_browser: true`, điểm máy học 0,97–0,9999, suspect 16–18 (6/6 lần) |

Tách nguyên nhân Fingerprint.com (chạy lõi trực tiếp, mỗi dòng 1 lần đo): chỉ công tắc `--fingerprint-phone` đã bị cờ (0,9946); thêm danh sách tính năng Blink kiểu Android (0,9993); thêm phông Android (0,9725); tắt hẳn WebGL (0,9881). Hồ sơ máy tính cùng lõi, cùng lúc: sạch (0,18, suspect 0). Vậy cờ không đến từ phông, danh sách tính năng hay WebGL; **chưa tìm ra tín hiệu nào gây cờ**. Ứng viên chưa thử: âm thanh, cách vẽ chữ và canvas của Windows, bộ giải mã video, giọng đọc.

### anti.bot (`DEVICE=android node tests/lab/antibot.ts`, 1 lượt)

Tự động hóa 0. Chống phát hiện: "browser not identified · probably an anti-detect browser · confidence: low", 10 điểm. Bề mặt trình duyệt "suspicious" 30. Đồ họa "suspicious" 10. Dấu vân tay: 1 nhóm cần xem xét. Kém hồ sơ máy tính của chính app (xem các mục anti.bot ở trên).

### Những chỗ còn lộ, đã biết

- Ảnh vẽ và thông số WebGL là của card NVIDIA thật trên Windows; chỉ tên card là Adreno/Mali.
- Không có Noto Sans CJK: chữ Trung, Nhật, Hàn dùng phông Windows.
- Chưa làm giọng đọc Android; bộ giải mã video, âm thanh là của Windows.
- Chiều cao khung nhìn của từng máy mẫu là ước lượng.
- Trang nội bộ của trình duyệt cũng hiện kiểu điện thoại.

### So với hồ sơ Android của GoLogin (26/12/2026 tối, 1 hồ sơ, 1 lượt mỗi trang, cùng máy cùng mạng)

Hồ sơ GoLogin tạo bằng `POST /browser/quick {os: android}` (khai Moto G Stylus 5G 2024, Android 15, Adreno 710; lõi Orbita 159), đo bằng `tests/lab/sites-others.ts gologin` và `antibot-gologin.ts`. Khác cách đo: hồ sơ GoLogin được script chuyển trang lần lượt qua kênh điều khiển, hồ sơ của mình mở thẳng trang; các dòng về "tự động hóa" vì vậy chưa chắc so được.

| Trang | Hồ sơ điện thoại của mình | GoLogin Android |
|---|---|---|
| Pixelscan | consistent, Chrome 159 on Android, No automated behavior | **inconsistent**, "a Chromium-based browser on Android", Automated behavior detected (xem ghi chú cách đo) |
| IPhey | Trustworthy | Trustworthy |
| BrowserScan bot | 18 Normal | 19 Normal |
| CreepJS | 31% like headless, 0% stealth | 31% like headless, 0% stealth |
| deviceandbrowserinfo | human | human |
| rebrowser | No signs of mobile emulation | No signs of mobile emulation |
| sannysoft | "Plugins" failed (đúng với Chrome Android) | Plugins passed (tức có plugin, không giống Chrome Android) |
| fv.pro | Browser 5%, Fraud 2% | Browser 20%, Fraud 10% |
| Fingerprint.com | Chrome Mobile, đúng mã máy; `anti_detect_browser: true`, 0,97–0,9999, suspect 16–18 | "Chrome Mobile **WebView**", "Generic Smartphone"; `anti_detect_browser: true`, 0,9999, suspect 16 |
| anti.bot: chống phát hiện | "probably an anti-detect browser", độ tin thấp, 10 | **gọi đúng tên GoLogin**, 90 |
| anti.bot: dấu vân tay | 1 nhóm cần xem xét | 3/8 bị giả mạo |
| anti.bot: bề mặt | suspicious 30 | suspicious 30 |
| anti.bot: tự động hóa | 0 | 90 (xem ghi chú cách đo) |

UA của GoLogin là `Android 10; K ... Version/4.0 Chrome/159.0.0.0`, tức UA của WebView chứ không phải Chrome; đó là lý do Fingerprint.com và Pixelscan không gọi nó là Chrome.

Kết luận: Fingerprint.com gắn cờ cả hai như nhau. Ở các trang còn lại hồ sơ của mình bằng hoặc hơn GoLogin Android. Chưa bên nào trong hai bên qua được Fingerprint.com ở dạng điện thoại.

GPMLogin: API bỏ qua trường `os` (thử android, ios, macos, linux đều trả về hồ sơ `windows`), nên không tạo được hồ sơ Android qua API. Nexium: không thấy tài liệu về trường hệ điều hành. Hai bên này chưa đo.

### Sửa kèm cho hồ sơ máy tính

Máy này báo 11 điểm chạm (do phiên điều khiển từ xa). Hồ sơ máy tính giờ luôn báo 0 điểm chạm, con trỏ chuột, có hover.


### Fingerprint.com với hồ sơ điện thoại: thử sửa loại chip và bàn phím (27/12/2026)

Giả thuyết: Fingerprint bắt hồ sơ điện thoại vì phép thử loại chip (`Infinity - Infinity` ghi vào Float32Array: 255 trên Intel/AMD, 127 trên ARM). **Kết quả: giả thuyết sai.** Cùng lõi, cùng tham số, một lần đo mỗi dòng: có bản vá chip `tampering_ml_score` 0,9937, bỏ bản vá 0,9928.

Đã sửa trong lõi (chưa cài vào app, lõi thử ở `.data/engines`):

- `engine/port_mobile_nan.py`: cờ V8 `--fp-arm-nan` (app thêm qua `--js-flags` cho hồ sơ điện thoại). Fingerprint đọc `architecture: 127` thay vì 255. **Mới phủ mã chạy nguội.** `tests/lab/chip-hot.ts`: vòng lặp 300.000 lần cho 127 ở 1.322 lần đầu rồi 255; DataView và WebAssembly vẫn 255.
- `engine/port_mobile_kb.py`: `navigator.keyboard.getLayoutMap()` trả bản đồ rỗng. Trước đó Fingerprint đọc được `keyboard_layout_name: "en-US"` của Windows; sau khi vá trường này không còn trong phản hồi.

Sau cả hai bản vá, 2 hồ sơ điện thoại vẫn `tampering: true`, `anti_detect_browser: true`, `tampering_ml_score` 0,9999, `anomaly_score` 1, suspect 18.

Tách tiếp qua đúng đường mở hồ sơ của app (seed cố định, 1 lần đo mỗi dòng), tất cả vẫn 0,9999: tắt WebGL (`--disable-3d-apis`); tắt GPU; tắt WebGPU. Vậy đồ họa không phải nguyên nhân. Chưa tách được âm thanh (cờ tắt WebAudio không có tác dụng trong lần chạy đó).

Đính chính: các con số "0,63–0,67" đọc được giữa chừng là `proxy_ml_score`, không phải điểm giả mạo. Dòng "tắt hẳn WebGL (0,9881)" ở mục tách nguyên nhân phía trên đo bằng cách chạy lõi trực tiếp, khi đó hồ sơ còn lộ 5 plugin PDF và phông Times New Roman, nên không sạch bằng lần tách này.

Giá trị còn là của Windows mà Fingerprint thu (`raw_device_attributes`): `audio: 124.04347776696522`, mã băm `math`, mã băm `canvas.text`, `font_preferences`, các mã băm tham số WebGL. Không có điện thoại Android thật để biết giá trị đúng phải là bao nhiêu.

Phản hồi của Fingerprint cũng ghi `proxy: true`, loại `residential`, độ tin `low` cho IP nhà mạng đang dùng (không qua proxy nào của app); hồ sơ máy tính đo hôm trước thì `proxy: false`.

Kiểm tra lại trên lõi này: `unit, mobile, e2e-mobile, e2e-fingerprint, e2e-parity, e2e-api, e2e-data, auto, mcp` 27/27 đạt. `e2e-mobile` có thêm phép thử chip (điện thoại 127, máy tính 255) và bàn phím (điện thoại rỗng, máy tính có).

### Lấy giá trị chuẩn từ máy ảo Android (27/12/2026)

Máy ảo: giả lập chính thức của Google (emulator 37.3.10, Android 15 `google_apis_playstore` x86_64), đặt ở `E:\android-lab`, đồ họa phần mềm vì máy đang ở phiên điều khiển từ xa. Chrome có sẵn trong máy ảo là bản **124**, không phải 159. Đọc trang bằng `tests/lab/emu-go.ts` (qua `adb forward tcp:9333 localabstract:chrome_devtools_remote`).

Fingerprint.com với Chrome 124 trong máy ảo (1 lần đo): `tampering: false`, `tampering_ml_score: 0`, `anomaly_score: 0`, `anti_detect_browser: false`, `virtual_machine: true`, suspect 24.

| Giá trị Fingerprint thu | Máy ảo Android (Chrome 124, chip Intel) | Hồ sơ điện thoại của mình (lõi 159) | Ghi chú |
|---|---|---|---|
| `architecture` | 255 | 127 khi bật cờ, 255 khi tắt | Android chạy chip Intel vẫn không bị cờ: loại chip không phải tín hiệu giả mạo. **Đã tắt lại cờ `--fp-arm-nan` trong app** vì bản vá mới phủ mã chạy nguội |
| `emoji.font` (tên phông mặc định) | "Times New Roman" | trước: "Roboto"; **đã sửa** thành "Times New Roman" | Sửa trong `src/core/launcher.ts`, có phép thử trong `e2e-mobile` |
| `keyboard_layout_name` | không có | trước: "en-US"; đã sửa trong lõi thử | `engine/port_mobile_kb.py` |
| `plugins` | 0 | 0 | khớp |
| `audio` | 124.08075643483608 | 124.04347776696522 | **Lệch.** Android khác Windows dù cùng chip Intel; chưa tìm ra chỗ tính khác trong mã (không có nhánh riêng cho Android trong WebAudio) |
| `math` | 5963cfe2… | cf845af5… | Lệch, nhưng khác phiên bản (124 so với 159) nên chưa kết luận được |
| `font_preferences.default` | 164,7 | 54,8–59,8 | Không so được: Chrome 124 còn bộ phóng chữ tự động cũ, lõi 159 đã bỏ (không còn `TextAutosizer` trong mã) |
| `canvas.text`, `canvas.geometry` | khác | khác | Không so được vì khác phiên bản và khác card đồ họa |

Sau khi sửa tên phông mặc định (và có bản vá bàn phím), 2 hồ sơ điện thoại vẫn bị cờ: `tampering_ml_score` 0,9996 và 0,9987.

Không lấy được giá trị chuẩn của bản 159: bản Chromium 159 cho Android của Google (kho `chromium-browser-snapshots`, `Android_Arm64/1739876` và `AndroidDesktop_x64/1739905`) không chạy được trong máy ảo này. Bản ARM sập trong lớp dịch lệnh; bản Intel thoát với lỗi "GPU process isn't usable" ở cả ba chế độ đồ họa phần mềm đã thử. Chế độ dùng card thật (`-gpu host`) không khởi động được trong phiên điều khiển từ xa.

Kiểm tra lại sau các thay đổi này: `unit, mobile, e2e-mobile, e2e-fingerprint` 15/15 đạt.

### Thử lại phần tự động bằng Codex CLI và Antigravity CLI (27/12/2026)

Máy chủ thử có ba hồ sơ nháp (hai máy tính, một điện thoại). Mỗi AI nhận một đề bài, tự đọc hướng dẫn, xem trang thật, lưu kịch bản và chạy thử qua MCP, không ai chép dán.

| AI | Đề bài | Kết quả | Số lần lưu / chạy thử |
|---|---|---|---|
| Codex CLI 0.166 | Tra Wikipedia, lấy tiêu đề, câu đầu, số đề mục | Đạt trên cả hai loại hồ sơ | 9 / 16 |
| Antigravity CLI 1.5 | Lấy trích dẫn qua 2 trang, lưu CSV | Đạt, 14 câu ở mỗi hồ sơ | 2 lượt chạy |
| Antigravity CLI 1.5 (lõi đã sửa) | Lấy sách theo thể loại qua nhiều trang | Đạt, 32 cuốn ở mỗi hồ sơ, không phải sửa mã | 2 lượt chạy |

Lỗi tìm ra và đã sửa:

1. `script_test` chỉ chạy được một hồ sơ mỗi lần, nên AI phải chạy xen kẽ và báo là "cùng lúc". Đã thêm tham số `profiles` (tối đa 4 hồ sơ, chạy song song).
2. Hồ sơ điện thoại: mở lại đúng địa chỉ đang xem thì trang bị phóng sai (0,51 thay vì 0,40), `click()` vào nút cuối trang hết giờ với lỗi "intercepts pointer events". Lỗi của lõi, sửa bằng `engine/port_mobile_scale.py`.
3. Chạy song song, đôi khi một hồ sơ bị báo "Kịch bản thoát giữa chừng (mã 0)" dù đã trả kết quả: tin báo kết quả tới sau sự kiện thoát. `src/core/auto.ts` giờ chờ thêm 0,8 giây trước khi kết luận. Gặp 1 lần trước khi sửa; sau khi sửa 45/45 lượt đạt (15 lần x 3 hồ sơ), số này chưa đủ để nói lỗi hết hẳn.
4. Hướng dẫn cho AI thiếu lời dặn về hai bố cục máy tính và điện thoại (Codex phải viết lại 8 lần vì ô tìm kiếm và số đề mục khác nhau). Đã bổ sung.
5. Chạy không người trực cần tùy chọn riêng cho từng CLI, đã ghi trong README.

Test sau khi sửa, trên lõi mới: 22/22 đạt (`unit, mobile, e2e-mobile, e2e-fingerprint, auto, mcp, mcp-script, e2e-api`).

### Thử tải phần tự động trên 40 hồ sơ và so danh tính giữa các hồ sơ (27/12/2026)

`node tests/lab/stress-auto.ts 40 10`: 28 hồ sơ máy tính và 12 hồ sơ điện thoại, không proxy, trang thử chạy trên máy, mỗi lúc 10 hồ sơ. Kịch bản: lật 3 trang bằng nút Next, điền form, bấm nút, đo danh tính, lưu CSV và ảnh.

| Lượt | Kết quả | Thời gian |
|---|---|---|
| A. Chạy đủ 40 hồ sơ | 40 đạt, đủ 30 món, đủ 40 CSV và 40 ảnh | 75 giây |
| B. Chạy lại | 40 đạt, không hồ sơ nào đổi danh tính, cookie và bộ nhớ trang còn nguyên | 51 giây |
| C. 5 hồ sơ lỗi cố ý | 35 đạt, đúng 5 hồ sơ báo lỗi kèm lý do | 54 giây |
| D. Bấm Dừng giữa chừng | 40 hồ sơ dừng sau 2,2 giây; gọi chạy khi đang bận bị từ chối | |
| E. Chạy lại ngay sau khi dừng | 12 đạt | 21 giây |

Sau cả năm lượt (142 lần chạy kịch bản): không còn tiến trình trình duyệt hay kịch bản nào sót lại. RAM trống thấp nhất 29,8 GB trên 64 GB.

Danh tính, 28 hồ sơ máy tính: khác nhau ở canvas (28/28), card đồ họa (28/28), cookie và bộ nhớ trang (28/28), số nhân (7 giá trị), RAM (3 giá trị). Giống nhau ở mọi hồ sơ: màn hình 2560x1600 (màn hình thật của máy), kích thước cửa sổ, danh sách phông, độ rộng chữ, dấu âm thanh, ảnh WebGL, múi giờ và IP (vì không gắn proxy).

12 hồ sơ điện thoại: 4 mẫu máy, 6 card; 2 hồ sơ trùng ảnh canvas.

Chỗ đáng lưu ý:

1. Màn hình và kích thước cửa sổ giống hệt nhau ở mọi hồ sơ máy tính, lại là độ phân giải ít gặp. Đây là dấu hiệu nối các hồ sơ rõ nhất sau IP.
2. Canvas chỉ có 357 kiểu (21 mức tương phản x 17 mức gamma chữ). Tính thử: 50 hồ sơ thì trung bình 3 hồ sơ trùng, 100 hồ sơ thì 12, 200 hồ sơ thì 47.
3. Hồ sơ điện thoại chỉ có 4 mẫu máy trong lượt này, nên tổ hợp máy chỉ có 8 kiểu trên 12 hồ sơ.

### Sau khi sửa: màn hình riêng, canvas nhiều kiểu hơn, chia proxy (27/12/2026)

Làm theo ba chỗ đáng lưu ý ở mục trên.

1. Màn hình riêng cho hồ sơ máy tính mới (`engine/port_screen.py`, `pickScreen` trong `src/core/identity.ts`): lần mở đầu, hồ sơ được gán một độ phân giải hay gặp, không lớn hơn màn hình thật, rồi giữ nguyên. Lõi báo màn hình đó cho mọi trang và không cho cửa sổ lớn hơn vùng làm việc của nó, kể cả khi phóng to. Toàn màn hình (F11, video) vẫn theo màn hình thật.
2. Canvas: 8.241 kiểu thay cho 357. Lõi chỉ phân biệt được bước tương phản 0,005 và bước gamma 0,02 (`tests/lab/canvas-adjacent.mjs`), nên lưới dùng đúng hai bước này. 60 hồ sơ thử ra 60 ảnh khác nhau (`tests/lab/canvas-kinds.ts`).
3. Nút "Chia proxy" cho các hồ sơ đã chọn: chỉ gán cho hồ sơ chưa có proxy, chia đều, báo khi phải dùng chung.

Hồ sơ tạo trước ngày này (cột `screen` rỗng) giữ màn hình thật và kiểu canvas cũ.

Chạy lại bài 40 hồ sơ với màn hình thật 2560x1600: hồ sơ máy tính có 7 cỡ màn hình (nhiều nhất 11/28 hồ sơ chung 1920x1080), cửa sổ theo màn hình, canvas 28/28 và 12/12 riêng.

Lỗi "Kịch bản thoát giữa chừng (mã 0)" gặp lại ở lượt đầu (2/40 hồ sơ, kịch bản đã lưu đủ file): tin báo kết quả bị rơi khi tiến trình kịch bản thoát, bản sửa chờ 0,8 giây không trị được. Sửa lại: tiến trình kịch bản chờ tin gửi xong mới thoát và ghi kết quả ra file `.xong-<số>.json` để app đọc khi tin rơi. Sau đó chạy bài 40 hồ sơ 3 lần liên tiếp (426 lượt kịch bản): không lỗi nào.

Test trên lõi mới: 34/34 đạt (`unit, mobile, e2e-mobile, e2e-fingerprint, e2e-parity, e2e-screen, e2e-proxy, e2e-data, e2e-api, auto, mcp, mcp-script`).

### Tự cập nhật app (bản 0.1.1, 27/12/2026)

Cài đặt có nút Kiểm tra cập nhật: app hỏi bản phát hành mới nhất trên GitHub, tải ZIP, so kích thước và mã băm SHA-256, giải nén, rồi một script chạy sau khi app thoát sẽ đổi file chương trình và lõi. Thư mục `data` (hồ sơ, proxy, cài đặt) không bị đụng tới, trừ `data/engines`. Chỉ có ở bản mang đi (thư mục `data` cạnh `Antidetect.exe`). Mã: `src/core/update.ts`.

Phát hành bản mới: tăng `version` trong `package.json`, `npm run portable`, tạo bản phát hành có nhãn đúng dạng `vX.Y.Z` kèm file ZIP. Nhãn dạng khác bị bỏ qua.

Ba lỗi gặp khi thử thật, đã sửa:

- Hàm trong script đặt tên `Mv` bị PowerShell coi là bí danh của `Move-Item`, nên danh sách để hoàn tác luôn rỗng và bản cũ không được trả về. Đổi tên hàm sang dạng Động-Danh.
- Tiến trình con thường của Node chết theo app; kiểu `detached` thì PowerShell không có console và thoát ngay không làm gì. Đi qua `cmd /c start`.
- Script thừa hưởng cổng mạng đang nghe của app cũ và giữ nó lúc app mới khởi động, nên app mới không mở lại được cổng đó. Script tự mở lại chính nó qua `Start-Process` để không thừa hưởng gì.

Test: `tests/unit.test.ts` (đọc bản phát hành, từ chối địa chỉ lạ hoặc thiếu mã băm; sai mã băm, sai kích thước, gói kèm dữ liệu hồ sơ thì không cài; script đổi đúng, và trả bản cũ về khi một file bị khóa hoặc bản mới thoát ngay). `node tests/update.mjs <zip>`: cập nhật thật trên bản giải nén riêng, 10/10 bước đạt: app tự đóng, mở lại sau 2 giây, file chương trình và lõi là bản mới, hồ sơ và file riêng của người dùng còn nguyên, API cục bộ bật lại, hồ sơ mở được, bản dự phòng được dọn.

Chưa thử: cập nhật trên một máy thứ hai qua mạng thật, và trường hợp phần mềm diệt virus chặn script.

### MCP ngay trong app (bản 0.1.2, 27/12/2026)

Bản mang đi không kèm `tools/mcp.mjs` và máy khác có thể không có Node, nên app tự phục vụ MCP qua HTTP ở `POST /mcp` trên cổng API (cùng token, cùng luật chặn trang web gọi vào). Lõi dùng chung nằm ở `tools/mcp-core.mjs`; `tools/mcp.mjs` chỉ còn là lớp stdio. Cài đặt có nút Sao chép cấu hình MCP và ô cho phép AI lưu, chạy kịch bản (mặc định tắt).

Test: `tests/mcp.test.ts` (thiếu token 401, có Origin 403, GET 405, JSON hỏng 400, thông báo 202, gói nhiều lệnh, mở hồ sơ và đọc trang); `tests/ui.mjs` gọi `/mcp` của bản đóng gói. Thử thật với Antigravity CLI 1.6.4 qua mục cấu hình `serverUrl` + `headers`: liệt kê đúng 3 hồ sơ nháp; mở hồ sơ, vào trang, đọc trang, đóng hồ sơ đều chạy. Trang dùng để thử (example.com) không mở được vì chính máy thử không phân giải được tên miền đó lúc ấy (Node cũng báo EAI_FAIL); cùng hồ sơ mở Wikipedia và GitHub bình thường.

Chưa thử: Claude Desktop, Codex và ChatGPT với đường HTTP này.

### NordVPN: mỗi hồ sơ một máy chủ riêng, IP giữ nguyên (bản 0.1.3, 27/12/2026)

Đo trên tài khoản Nord thật (`tests/lab/nord-stable.ts`, `nord-limit.ts`, `nord-assign.ts`):

- Mỗi máy chủ proxy HTTPS của Nord (cổng 89) ra một IP cố định: 8/8 máy chủ ở Mỹ giữ nguyên IP qua 3 lần nối cách nhau 20 giây, và không có hai máy chủ nào chung IP. Một máy chủ dùng lại sau khoảng 10 phút vẫn ra đúng IP cũ. IP ra khác với trường `station` mà API của Nord công bố (0/8 trùng), nên không đoán trước được IP từ API. Chưa đo qua nhiều ngày.
- Tài khoản bị giới hạn khoảng 10 máy chủ khác nhau trong cùng một khoảng thời gian. Chạm giới hạn thì Nord từ chối đăng nhập ở mọi máy chủ mới (lỗi y như sai mật khẩu); trong lượt đo, khoảng 2 phút sau mới nhận lại.
- API gợi ý của Nord trả tối đa 100 máy chủ một nước, lượt đo toàn ở một thành phố (Seattle) và cùng một dải địa chỉ.

Theo đó app làm như sau:

- `nordSwitch` không lấy máy chủ đã có hồ sơ khác dùng và không nhận IP đã có hồ sơ khác dùng.
- Nút "IP NordVPN riêng" cho các hồ sơ đã chọn (`nordAssign`, API `POST /v1/nord/assign`): chỉ hồ sơ đầu được nối thử, các hồ sơ sau nhận máy chủ mà không nối thử để không ăn hết 10 suất. Hồ sơ đã có máy chủ riêng thì giữ nguyên, trừ khi chọn đổi cả.
- Mở hồ sơ mà IP của proxy khác lần trước thì cảnh báo. Nord từ chối đăng nhập thì lời báo lỗi nhắc tới giới hạn kết nối.

Chạy thật: 6 hồ sơ nháp gán trong 2 giây; 6/6 giữ nguyên IP qua hai lần mở, 6/6 IP khác nhau. Test: `tests/unit.test.ts` (máy chủ Nord giả), `tests/ui.mjs`.

### NordVPN chọn ngay trong form hồ sơ (bản 0.1.4, 28/12/2026)

- Khung NordVPN ở mục Proxy giờ chỉ lưu đăng nhập, không còn tạo sẵn 8 proxy SOCKS theo vùng (nhiều hồ sơ chọn cùng một vùng là chung IP).
- Form Tạo hồ sơ và Sửa hồ sơ: ô Proxy có đúng một lựa chọn NordVPN; chọn xong hiện ô chọn nước. App lấy cho mỗi hồ sơ một máy chủ riêng (`createNord`, `updateNord`). Sửa mà giữ nguyên nước thì giữ máy chủ và IP; đổi nước thì lấy máy chủ mới.
- Tạo mà không lấy được máy chủ thì bỏ hồ sơ vừa tạo, để không hồ sơ nào lỡ mở bằng IP thật.
- Các proxy `socks.nordhold.net` của bản cũ không bị xóa; chúng chỉ không còn hiện trong ô Proxy của form (trừ hồ sơ đang dùng).

Chạy thật (`tests/lab/nord-create.ts`): lưu đăng nhập tạo 0 proxy; tạo 3 hồ sơ ở Mỹ được 3/3, IP khác nhau 3/3, giữ nguyên qua hai lần mở 3/3; sửa cùng nước không đổi IP; sửa sang Nhật ra IP mới, lúc mở đúng IP đó. Test: `tests/unit.test.ts`, `tests/ui.mjs` (16 bước).

### WebRTC khi dùng proxy: mặc định không khai IP (bản 0.1.5, 28/12/2026)

Proxy không chở UDP nên lõi luôn chặn UDP. Trước đây lõi khai IP của proxy làm ứng viên srflx; anti.bot ghi "FAKE WEBRTC IP" vì không có gói UDP thật nào tới từ IP đó. Đo hai kiểu qua cùng một máy chủ Nord ở Mỹ (`tests/lab/antibot-rtc.ts`, `RTC=ip PROXY=<file> node tests/lab/sites.ts`):

| Trang | Khai IP proxy (kiểu cũ) | Không khai IP (mặc định mới) |
|---|---|---|
| anti.bot, rủi ro phiên | 90 (lượt người dùng mở tay) | 80 |
| anti.bot, nghi anti-detect | 90, độ tin cậy cao | 10 |
| anti.bot, WebRTC | 80, "FAKE WEBRTC IP" | 80, "probably fake" (STUN quá giờ) |
| anti.bot, nguồn IP / VPN / giao thức | 54 / 44 / 40 | như cũ (do IP Nord) |
| Fingerprint.com | suspect 18, VPN "public VPN IP, OS mismatch" | suspect 11, VPN "public VPN IP" |
| BrowserScan | 100% | 100% |
| Pixelscan | "inconsistent" vì "Proxy detected"; không che giấu, không tự động | y hệt |
| Pixelscan bot, BrowserScan bot, IPhey, sannysoft, deviceandbrowserinfo, CreepJS, fv.pro | sạch | y hệt |
| rebrowser, incolumitas | chỉ đỏ các mục do script nối vào đọc | y hệt |

Mỗi kiểu đo một lượt. Lượt kiểu cũ chạy bằng script bị anti.bot ghi "automated browser" cả hai lần (chưa rõ vì sao; kiểu mới và lượt mở tay thì không), nên điểm tổng của kiểu cũ lấy từ lượt mở tay. Dòng WebRTC 80 chỉ hết khi UDP thật sự đi ra từ đúng IP đó, tức cần đường hầm kiểu VPN cho từng hồ sơ; chưa làm.

Trong app: Cài đặt, "WebRTC khi hồ sơ dùng proxy", ô "Khai IP của proxy qua WebRTC (kiểu cũ)", mặc định tắt (`rtcMode`). Test: `tests/unit.test.ts`, `tests/e2e-proxy.test.ts` (http: kiểu cũ, socks5: mặc định), `tests/ui.mjs` (17 bước).


## KiotProxy: proxy xoay dân cư Việt Nam, mỗi hồ sơ một key (bản 0.1.6, 28/12/2026)

Cách dùng: lúc tạo hoặc sửa hồ sơ, ở ô Proxy chọn KiotProxy, dán key, chọn miền (hoặc để KiotProxy tự chọn). Mỗi key chỉ gắn cho một hồ sơ, vì một key chỉ có một IP tại một thời điểm. Key lưu mã hóa. Menu của hồ sơ có "Đổi IP KiotProxy", dùng được cả khi hồ sơ đang mở. API: `POST /profiles/{id}/kiot`.

Đo trên key thật (gói IP Viettel TP.HCM, mỗi IP 30 phút, đổi IP cách nhau tối thiểu 2 phút):

- Theo dõi một proxy mỗi phút qua lúc hết hạn mà không xin IP mới: đủ 30 phút thì API báo key không còn proxy và cổng cũ từ chối kết nối, không tự gia hạn. Vì vậy khi hồ sơ đang mở, app xin IP mới trước lúc hết hạn 20 giây rồi chuyển relay sang proxy mới; trang web sẽ thấy IP đổi.
- KiotProxy chặn key gọi API dồn dập (ba lần hỏi trong khoảng 20 giây là bị từ chối). App lưu giờ hết hạn và dùng lại IP còn sống, không hỏi lại mỗi lần mở.
- Tạo hồ sơ bằng key, mở hai lần: cùng một IP, khớp IP lúc tạo, múi giờ Asia/Ho_Chi_Minh. Key trùng và key sai bị từ chối, không để lại hồ sơ.
- Đổi IP khi chưa đủ 2 phút: KiotProxy báo còn bao nhiêu giây, IP giữ nguyên, app hiện đúng lời đó.

Sáu trang kiểm tra qua IP KiotProxy, một lượt, hồ sơ nháp máy tính (so với NordVPN ở mục trên):

| Trang | KiotProxy | NordVPN |
|---|---|---|
| Pixelscan | consistent, "No proxy detected", không che giấu, không tự động | inconsistent vì "Proxy detected" |
| Fingerprint.com | suspect 7; bot không; proxy không; vẫn ghi VPN "OS mismatch" | suspect 11 |
| BrowserScan | 100% | 100% |
| IPhey | Trustworthy | Trustworthy |
| fv.pro | Fraud 2%, No proxy | Fraud 2%, No proxy |

"OS mismatch" còn lại là do máy chủ proxy chạy Linux trong khi hồ sơ khai Windows; app không sửa được. Chưa đo anti.bot qua KiotProxy. Gói này cho phép UDP qua SOCKS5 nhưng app chưa dùng: WebRTC vẫn ở kiểu không khai IP.

Giới hạn: chỉ có IP Việt Nam; IP đổi sau mỗi 30 phút nên không hợp với tài khoản cần một IP cố định lâu dài; file sao lưu hồ sơ không mang theo key, nhập ở máy khác phải dán lại key.

Đổi IP khi hồ sơ đang mở (cùng ngày): lần chạy dài 36 phút đầu tiên cho thấy app đã xin IP mới đúng giờ nhưng trang vẫn thấy IP cũ suốt 36 phút, vì trình duyệt giữ nguyên đường hầm đã mở qua proxy cũ. Đã sửa: khi đổi proxy, relay ngắt mọi kết nối đang mở. Đo lại bằng key thật: bấm đổi IP lúc hồ sơ đang mở, cùng cửa sổ đó thấy IP mới (Viettel TP.HCM sang Viettel Đồng Nai), khớp IP mà KiotProxy báo. Việc tự lấy IP mới trước lúc hết hạn có test tự động (`tests/e2e-proxy.test.ts`) với hai proxy giả; chưa đo lại trọn 30 phút bằng key thật sau khi sửa.

## WebRTC đi UDP thật qua KiotProxy (bản 0.1.7, 28/12/2026, lõi 159 + `port_rtc_udp.py`)

Gói KiotProxy có UDP (SOCKS5 UDP ASSOCIATE, tối đa 4 phiên cùng lúc). Lõi nhận kiểu mới `--fingerprint-webrtc=udp:<cổng>`: gói UDP của trang được bọc lại, gửi tới relay của app trên 127.0.0.1 (`src/core/udp-relay.ts`), relay chuyển qua phiên UDP của proxy. Máy chủ STUN gọi bằng tên thì tên được gửi cho proxy phân giải, máy này không hỏi DNS. Mỗi ổ cắm của trình duyệt một phiên UDP riêng; hết 4 phiên thì gói bị bỏ, không đi đường khác. App tự dùng kiểu này khi KiotProxy báo proxy có UDP; bật "Khai IP của proxy qua WebRTC (kiểu cũ)" trong Cài đặt thì giữ kiểu cũ. Lõi cũ gặp `udp:<cổng>` thì xử sự như kiểu `proxy` (chặn UDP).

Phải xin UDP bằng `udp=true`. Tài liệu của họ nói `udpIfAllowed=true` là đủ, nhưng đo thật thì proxy trả về `udp=false`. App gửi `udp=true`, gặp mã 40001193/40001194/40001195 thì xin lại không kèm UDP.

Đo bằng key thật, hồ sơ nháp máy tính, mỗi trang một lượt, đọc bằng CDP thô sau khi trang chấm xong (`tests/lab/kiot-rtc.ts`):

- Ứng viên WebRTC trang thấy: một host dạng mDNS và một srflx là đúng IP của proxy (VNPT Hà Nội), do STUN của Google trả về qua UDP thật.
- BrowserScan: 100%.
- anti.bot: rủi ro phiên **40/100** "ELEVATED". Nhất quán WebRTC 0 OK, lối ra UDP ↔ TCP "consistent" 0, chống phát hiện 10 (không nhận ra sản phẩm), tự động hóa 0, nguồn gốc mạng 0, đồ họa/âm thanh/DNS/đồng hồ 0, bề mặt trình duyệt 10. Còn lại: VPN / Proxy 40 và tính toàn vẹn giao thức 40 "PROXY" (dấu vân tay TCP của máy chủ proxy không khớp Windows), không sửa được trong app.
- So với NordVPN ở mục trên (cùng lõi, kiểu không khai IP): rủi ro phiên 80, WebRTC 80. Hai lần đo khác proxy và khác ngày, nên chỉ dòng WebRTC và UDP ↔ TCP là quy được cho thay đổi này.

Test tự động: `tests/unit.test.ts` (relay với proxy SOCKS5 giả), `tests/e2e-proxy.test.ts` (trang trong hồ sơ thấy srflx do máy chủ STUN giả sau proxy trả về, tên máy chủ tới proxy, không gói nào đi thẳng, hai đầu trong cùng trang vẫn nối được).

Build lõi: bước ghép `chrome.dll` làm Windows nới file bộ nhớ ảo thêm 2–4 GB trên ổ C trong vài phút. Ổ C còn khoảng 9 GB thì chạm ngưỡng dừng 6 GB của `build.py`; lần này phải hạ tạm ngưỡng xuống 3 GB và build với 2 luồng.

### Gọi video thật qua KiotProxy (28/12/2026, `tests/lab/kiot-call.ts`)

Hai hồ sơ nháp trên cùng máy: A dùng KiotProxy (UDP qua relay), B không proxy. Mỗi bên phát hình 640x360 15 hình/giây (canvas chuyển động) và một kênh tiếng, kịch bản chuyển lời mời giữa hai bên. Một lượt, gọi 20 giây:

- Nối được sau 0,9 giây. Cặp đường đi được chọn: phía A là địa chỉ của proxy (srflx), phía B là địa chỉ mạng nhà. Hình và tiếng của A đi ra Internet qua proxy rồi mới về B.
- A nhận 307 hình, mất 0 gói, rung 1 ms; B nhận 306 hình, mất 0 gói hình và 1 gói tiếng trên 1020. Độ trễ khứ hồi 17–19 ms.
- Phía A không lộ địa chỉ nào ngoài tên mDNS và IP proxy.
- Một cuộc gọi dùng 2 ổ cắm UDP ở phía A, tức 2 trong 4 phiên UDP của key.

Chưa thử: cuộc gọi dài qua lúc proxy đổi IP (các phiên UDP cũ bị đóng nên cuộc gọi sẽ phải nối lại), gọi nhóm, và các dịch vụ gọi thật (Meet, Zalo, Messenger).

Ghi chú mạng: DNS của mạng này trả sai địa chỉ cho `example.com` (trỏ về bộ định tuyến), nên hồ sơ không proxy mở trang đó báo ERR_NAME_NOT_RESOLVED; `example.org` và các trang khác bình thường. Không phải lỗi của app.
