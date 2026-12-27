# Kế hoạch xây dựng trình duyệt antidetect

Cập nhật: 23/12/2026. Trạng thái: GĐ 1 và GĐ 2 đã xong; GĐ 4 có Local API. GĐ 3 (tự build) chưa làm. Kết quả đo: [KIEM-TRA.md](KIEM-TRA.md).

## 1. Tóm tắt quyết định

**Mục tiêu:** tạo nhiều hồ sơ, mỗi hồ sơ là một trình duyệt sạch và tách biệt. Dùng cá nhân.

**Ràng buộc:** phần mềm 0 đồng, không mua sản phẩm hay gói tháng nào. Chromium phải được cập nhật.

| Vấn đề | Đề xuất | Lý do chính |
|---|---|---|
| Lõi lúc đầu | fingerprint-chromium 150, tải sẵn | Miễn phí, mã mở, chạy được ngay để đo |
| Lõi lâu dài | **Tự build:** ungoogled-chromium mới nhất + bộ bản vá fingerprint mã mở | Không phải chờ tác giả gốc cập nhật |
| Số hồ sơ | Không giới hạn trong app; số chạy cùng lúc tùy RAM | Không có máy chủ hay giấy phép |
| App quản lý | Electron + React + TypeScript, chỉ Windows | Một ngôn ngữ cho giao diện, API và tự động hóa |
| Dữ liệu | SQLite trên máy, thông tin nhạy cảm được mã hóa | Không cần máy chủ |

### "Sạch" gồm bốn phần

| Phần | Ai quyết định |
|---|---|
| Fingerprint nhất quán, ổn định, không lạ | Lõi trình duyệt |
| Không lộ IP thật, DNS, WebRTC | App và lõi |
| IP có uy tín, đúng quốc gia | **Nhà cung cấp proxy**, phần mềm không sửa được |
| Lịch sử và hành vi tài khoản | **Người dùng**, phần mềm không sửa được |

Trình duyệt tốt đến đâu cũng không cứu được một proxy xấu, và không công cụ nào bảo đảm không bị khóa tài khoản.

### Phần duy nhất không chắc miễn phí: proxy

Tạo nhiều hồ sơ không tạo ra nhiều IP. Không có proxy thì mọi hồ sơ vẫn chung IP nhà bạn, và trang web có thể thấy điều đó. Proxy miễn phí công khai thường không an toàn và IP đã bị đánh dấu, không nên đăng nhập tài khoản qua đó. App sẽ cho chọn "không proxy" theo từng hồ sơ và cảnh báo khi nhiều hồ sơ chung một IP.

## 2. Rút ra gì từ các sản phẩm

Số liệu lấy từ trang chính thức ngày 23/12/2026, là lời của nhà cung cấp, chưa được kiểm chứng độc lập.

| | GoLogin | GPMLogin | AdsPower | Hidemium |
|---|---|---|---|---|
| Lõi | Chromium (Orbita) | Chromium + Firefox | Chromium (SunBrowser) + Firefox (FlowerBrowser) | Chromium |
| Máy chạy | Windows, macOS, Linux, web, Android, iOS | Windows, macOS ARM | Windows, macOS, Ubuntu | Có bản tải Windows, macOS |
| Fingerprint | "53 tham số" | Phần cứng, Canvas, WebGL, âm thanh... | "50+" ở trang chủ, "20+" ở trang bảo mật | Canvas, WebGL, Audio, ClientRects, font, WebRTC... |
| Proxy | Có sẵn + tự thêm | Không thấy thông tin | HTTP, HTTPS, SOCKS5, SSH + bán sẵn | HTTP, HTTPS, SOCKS5, kiểm tra, nhập hàng loạt |
| Tự động hóa | REST API, SDK, MCP | Local API, MCP, kéo-thả, chợ ứng dụng | Local API, RPA, MCP, AI agent | Local API, kéo-thả, xuất ra code, chợ script, AI |
| Đồng bộ thao tác | Có | Không thấy thông tin | Có | Có, từ gói Basic |
| Nhóm | Quyền chạy / sửa / toàn quyền, khóa phiên | Chia sẻ, phân quyền | 3 vai trò, nhật ký thao tác | Vai trò theo gói |
| Miễn phí | 3 hồ sơ | Dùng thử 7 ngày | 2 hồ sơ | 5 hồ sơ |
| Trả phí | Từ khoảng 9 USD/tháng, giảm 50% nếu trả năm (1) | Trọn đời từ 3.000.000đ/máy, không giới hạn hồ sơ | Theo số hồ sơ, 5 USD/thành viên/tháng | Từ 12,75 USD/tháng khi trả năm, 30 hồ sơ |

(1) Trang giá hiện hai số 4,50 và 9 USD mà không ghi nhãn; đây là cách hiểu hợp lý nhất.

### Điểm hay nên học

- **GoLogin:** tạo hồ sơ một chạm, thư mục, nhãn, ghi chú, thao tác hàng loạt; khóa phiên để hai người không mở cùng một hồ sơ.
- **GPMLogin:** giá trọn đời, không giới hạn hồ sơ, có lựa chọn tự đặt máy chủ.
- **AdsPower:** nhật ký thao tác chia theo loại, nhóm được cấp cho từng thành viên, khôi phục hồ sơ đã xóa trong 7 ngày.
- **Hidemium:** quy trình kéo-thả có thể xuất ra code; hiển thị trạng thái "Consistent" ngay trên danh sách hồ sơ.

### Điểm yếu cần tránh

- **Chuỗi cung ứng.** Tháng 1/2025, tiện ích ví tiền mã hóa phân phối qua AdsPower bị tráo bằng bản độc hại trong khoảng ba ngày. Thiệt hại ước tính khoảng 4,7 triệu USD từ năm ví. Vì vậy phải ghim phiên bản và kiểm tra mã băm của lõi và tiện ích.
- **API trên máy.** Trang công khai của Hidemium cho thấy API ở `127.0.0.1:2222`; tôi không thấy tài liệu về xác thực. API của ta bắt buộc có token từ bản đầu tiên.
- **Niềm tin khi cài đặt.** GPMLogin phải cảnh báo rằng phần mềm diệt virus có thể báo nhầm vì mã bị làm rối. Tự làm thì bạn đọc được toàn bộ mã của app quản lý.

### Về bài Tinh tế

Bài do tài khoản "hedemi" đăng, xếp Hidemium hạng nhất và kết bằng lời mời tải Hidemium, nên phải xem là **bài quảng bá**. Một số giá cũng đã cũ. Ba tiêu chí fingerprint trong bài thì vẫn hữu ích, và được dùng làm tiêu chí nghiệm thu ở mục 6:

1. Nhất quán, không rò rỉ hay mâu thuẫn.
2. Khác với thiết bị gốc.
3. Không độc nhất: giống nhiều máy thật khác, thay vì là một tổ hợp lạ.

Bài còn nhắc tới Multilogin, Hidemyacc, Dolphin Anty, Undetectable, Octo, Ghost Browser và Incogniton. Ý đáng lưu ý là Ghost Browser cho mỗi tab một danh tính, và Undetectable không giới hạn hồ sơ lưu trên máy. Tôi chưa kiểm tra trang chính thức của bảy sản phẩm này.

## 3. Phạm vi

**Dùng cho:** quản lý nhiều hồ sơ cá nhân hoặc công việc hợp lệ, tách danh tính, riêng tư.

**Không làm:** giải hoặc vượt CAPTCHA, tạo tài khoản hàng loạt, tương tác giả, lấy cắp phiên đăng nhập, dò mật khẩu, vượt xác minh danh tính. Nhiều nền tảng cấm đa tài khoản, nên hãy đọc điều khoản của nơi bạn dùng.

## 4. Tính năng

| Nhóm | Bản dùng được (GĐ 2) | Sau đó |
|---|---|---|
| Fingerprint | Danh tính cố định theo hồ sơ, múi giờ và ngôn ngữ theo proxy | Tự kiểm tra lại mỗi khi đổi lõi |
| Kiểm tra | IP, DNS, WebRTC, tính nhất quán; cảnh báo trước khi mở | Lịch sử kết quả |
| Hồ sơ | Tạo, sửa, nhân bản (sinh danh tính mới), thư mục, nhãn, ghi chú, tìm kiếm, thùng rác | Mẫu hồ sơ |
| Proxy | HTTP, HTTPS, SOCKS5 có mật khẩu; nhập hàng loạt; kiểm tra | Proxy xoay |
| Dữ liệu | Nhập/xuất cookie JSON; sao lưu có mật khẩu | Chuyển sang máy khác |
| Tự động hóa | Chưa có | Local API, Playwright, MCP, đồng bộ thao tác |

## 5. Kiến trúc

```mermaid
flowchart TB
  UI["Giao diện React"] -->|IPC có kiểm tra| Core["Tiến trình chính Electron"]
  Ext["Script / AI agent"] -->|HTTP + token| API["Local API 127.0.0.1"]
  API --> Core
  Core --> DB[("SQLite")]
  Core --> Vault["Kho bí mật"]
  Core --> Launcher["Trình khởi chạy"]
  Launcher --> Relay["Proxy relay riêng mỗi hồ sơ"]
  Launcher --> Engine["Engine adapter"]
  Engine --> B1["Hồ sơ A: thư mục riêng"]
  Engine --> B2["Hồ sơ B: thư mục riêng"]
  B1 --> Relay
  B2 --> Relay
  Relay --> Net["Proxy của người dùng"]
```

### Lõi trình duyệt

| Lựa chọn | Tình trạng ngày 23/12/2026 | Vai trò |
|---|---|---|
| fingerprint-chromium | Bản chạy sẵn: Chromium 150 (2/10/2026). Mã nguồn bản vá: mới có tới 148 | **Dùng trước** |
| Tự build | ungoogled-chromium cho Windows đã có 159 (20/12/2026) | **Mục tiêu lâu dài** |
| Camoucat | Firefox 159, MPL-2.0, mỗi lần mở một danh tính mới | Dự phòng |
| CloakBrowser | Gói miễn phí chỉ mở được một hồ sơ cùng lúc, đóng mã nguồn | **Loại** |

**Vì sao tự build khả thi.** Bộ bản vá fingerprint ở bản 148 gồm 18 file riêng biệt, giấy phép BSD-3: User-Agent, âm thanh, số nhân CPU, font, GPU, Canvas, ClientRects, WebGL, múi giờ... Việc của ta là chuyển chúng từ Chromium 148 lên 159, rồi lặp lại khi có bản mới. Nhẹ hơn nhiều so với tự viết từ đầu.

**Máy này:** 24 nhân / 48 luồng, RAM 64 GB, ổ E còn 152 GB. Chromium yêu cầu tối thiểu 100 GB trống. Đủ để build, nhưng có hai điểm cần xử lý:

- Ổ C chỉ còn 9 GB. Visual Studio 2026 (bản Community miễn phí) luôn cần một phần ở ổ C, nên phải dọn trước.
- Ổ E sẽ gần đầy khi build. Hồ sơ và bản sao lưu cần được chừa chỗ.

**Phần chưa chắc:** các bản vá có thể xung đột sau 11 phiên bản Chromium, và mỗi lần nâng cấp đều tốn công. Mục tiêu cập nhật hợp lý là theo kịp bản vá bảo mật, không nhất thiết đúng ngày Chrome phát hành.

Adapter chỉ cần bốn hàm để đổi lõi mà không sửa phần còn lại: `install`, `launch`, `capabilities`, `stop`.

### Các điểm kỹ thuật dễ sai

- **Proxy có mật khẩu:** Chromium không nhận mật khẩu proxy qua tham số dòng lệnh. Cần một relay cục bộ cho mỗi hồ sơ, chỉ nghe trên `127.0.0.1`.
- **Mất proxy phải chặn mạng:** không bao giờ tự rơi về IP thật. Phải kiểm tra riêng DNS, WebRTC và QUIC/UDP.
- **Chuyển hồ sơ sang máy khác:** trên Windows, Chromium mã hóa cookie gắn với tài khoản máy. Chép nguyên thư mục thường làm mất đăng nhập. Phải xuất cookie khi trình duyệt đang chạy rồi mã hóa lại.
- **Một thư mục chỉ mở một lần:** cần khóa hồ sơ và xử lý khi app bị tắt đột ngột.
- **Cổng điều khiển:** ai truy cập được cổng CDP là điều khiển được hồ sơ. Dùng cổng ngẫu nhiên, chỉ mở khi người dùng bật tự động hóa.
- **Múi giờ:** cách đặt theo từng hồ sơ trên Windows cần thử nghiệm ở GĐ 1 trước khi cam kết.

### Dữ liệu chính

| Bảng | Trường quan trọng |
|---|---|
| `profiles` | id, tên, thư mục, lõi + phiên bản, proxy_id, cấu hình fingerprint, trạng thái, deleted_at |
| `proxies` | id, loại, host, cổng, tham chiếu bí mật, IP/quốc gia lần kiểm tra cuối |
| `folders`, `tags`, `profile_tags` | tổ chức hồ sơ |
| `sessions` | profile_id, tiến trình, bắt đầu, kết thúc, lý do dừng |
| `extensions` | id, phiên bản, mã băm SHA-256, nguồn |
| `checks` | profile_id, phiên bản lõi, kết quả kiểm tra, thời điểm |

### Local API (GĐ 4)

| Phương thức | Đường dẫn | Việc |
|---|---|---|
| GET / POST | `/v1/profiles` | Liệt kê, tạo |
| PATCH / DELETE | `/v1/profiles/{id}` | Sửa, chuyển vào thùng rác |
| POST | `/v1/profiles/{id}/start` | Mở, trả về địa chỉ CDP |
| POST | `/v1/profiles/{id}/stop` | Đóng an toàn |
| POST | `/v1/proxies/{id}/check` | Kiểm tra proxy |

API tắt mặc định, yêu cầu token, kiểm tra `Host` và `Origin` để trang web không gọi trộm được, có giới hạn tốc độ.

### Cấu trúc thư mục

```text
apps/desktop/        Electron + React
packages/core/       hồ sơ, proxy, phiên chạy
packages/engines/    adapter cho từng lõi
packages/relay/      proxy relay
packages/checker/    kiểm tra rò rỉ và tính nhất quán
packages/local-api/  API trên máy
tests/e2e/           kiểm thử với trình duyệt thật
docs/                tài liệu
```

## 6. Chiến lược fingerprint

Nguyên tắc: **ít nhưng khớp nhau** tốt hơn nhiều nhưng mâu thuẫn. Số lượng "50+ tham số" không phải mục tiêu.

1. Chọn nguyên một mẫu thiết bị hợp lý, không ghép ngẫu nhiên từng tham số.
2. Giữ hệ điều hành của hồ sơ cùng loại với máy thật trong bản đầu. Giả lập khác hệ điều hành dễ lệch font và đồ họa.
3. Phiên bản trong User-Agent phải đúng với phiên bản lõi đang chạy.
4. Múi giờ, ngôn ngữ và vị trí đi theo IP proxy, người dùng có thể sửa.
5. Giá trị ổn định qua các lần mở. Brave đổi hạt giống nhiễu theo phiên và trang web để chống theo dõi; hồ sơ dài hạn của ta cần hạt giống cố định theo hồ sơ.
6. Xử lý trong lõi, không chèn JavaScript để ghi đè, vì cách chèn dễ thiếu sót ở iframe và worker.
7. Dữ liệu mẫu thiết bị phải có nguồn hợp pháp và được đồng ý; không âm thầm thu thập từ người dùng.

**Đạt khi:** giá trị giống nhau ở trang chính, iframe và worker; không đổi sau 20 lần mở lại; hai hồ sơ khác nhau cho kết quả khác nhau; không có mâu thuẫn trong bộ kiểm tra nội bộ.

## 7. Bảo mật

- **Lõi:** chỉ tải từ trang phát hành chính thức, ghim phiên bản, kiểm tra mã băm hoặc chữ ký. Thử lõi lạ bằng tài khoản không quan trọng trước.
- **Lõi cũ:** Chromium chậm nhiều phiên bản có lỗ hổng đã công khai. Không dùng lõi như vậy cho ngân hàng, ví tiền hoặc email chính.
- **Tiện ích:** ghim phiên bản, không tự cập nhật.
- **Bí mật:** mật khẩu proxy và token mã hóa bằng kho khóa của Windows, không ghi vào log.
- **Electron:** bật `contextIsolation` và sandbox, tắt Node trong giao diện, đặt CSP. Trang web chỉ chạy trong lõi riêng, không trong cửa sổ quản lý.
- **Sao lưu:** tự động, có mật khẩu, thử khôi phục định kỳ.

## 8. Lộ trình

### GĐ 1: Đo lõi có sẵn

Dựng bộ kiểm tra trên máy này, so fingerprint-chromium 150 với Chrome thật làm mốc.

| Phép thử | Đạt khi |
|---|---|
| Ổn định | Cùng hồ sơ, mở lại 20 lần, kết quả không đổi |
| Tách biệt | Hai hồ sơ cho Canvas, WebGL, Audio khác nhau |
| Nhất quán | Trang chính, iframe và worker khớp nhau; User-Agent đúng phiên bản lõi; font và GPU hợp với Windows |
| Không lộ | Không thấy IP thật qua HTTP, DNS, WebRTC, QUIC, kể cả khi proxy ngắt giữa chừng |
| Kiểm chứng ngoài | CreepJS, BrowserScan, PixelScan không báo mâu thuẫn mà Chrome thật không có |

GoLogin có gói miễn phí 3 hồ sơ, có thể dùng làm mốc so sánh nếu bạn muốn.

### GĐ 2: App tạo và quản lý hồ sơ

- Cột "Bản dùng được" ở mục 4.
- **Đạt khi:** tạo hàng loạt hồ sơ, mỗi hồ sơ một danh tính riêng; app bị tắt đột ngột không làm hỏng hồ sơ; cookie còn nguyên sau 20 lần mở lại; hồ sơ có lỗi kiểm tra được cảnh báo trước khi mở.

### GĐ 3: Tự build Chromium mới (xong với bản 159, ngày 23/12/2026)

1. Build ungoogled-chromium 159 nguyên bản, để chắc bộ công cụ chạy được.
2. Chuyển từng bản vá fingerprint từ 148 lên, chạy bộ kiểm tra GĐ 1 sau mỗi bản vá.
3. Viết script để các lần nâng cấp sau tự ghép, build và kiểm tra.

- **Đạt khi:** lõi 159 trở lên qua hết các phép thử của GĐ 1.
- **Nếu bị kẹt:** tiếp tục dùng bản fingerprint-chromium mới nhất, chấp nhận chậm hơn.

### GĐ 4: Tự động hóa

- Local API có token, Playwright, MCP, đồng bộ thao tác nhiều cửa sổ.

### Khi đổi lõi

- Chạy lại toàn bộ kiểm tra trên hồ sơ nháp trước, giữ lõi cũ để quay lại.

## 9. Chi phí

| Khoản | Chi phí |
|---|---|
| Lõi, app, Visual Studio Community | 0 đồng |
| Máy chủ | Không cần |
| Proxy | Tùy bạn, phần mềm không bắt buộc |

## 10. Rủi ro lớn nhất

| Rủi ro | Cách giảm |
|---|---|
| Lõi có sẵn chưa đủ tốt | Đo ở GĐ 1, sửa bản vá ở GĐ 3 |
| Không chuyển được bản vá lên Chromium mới | Chuyển từng bản vá một, giữ fingerprint-chromium làm dự phòng |
| Tác giả gốc ngừng công bố bản vá | Giữ bản sao mã nguồn, tự duy trì |
| Đổi lõi làm fingerprint thay đổi, tài khoản bị nghi ngờ | Ghim lõi theo hồ sơ, thử trên hồ sơ nháp |
| File chạy tải sẵn có hành vi lạ | Kiểm tra SHA-256, theo dõi kết nối mạng ở GĐ 1, không dùng tài khoản quan trọng lúc đầu |
| Mất dữ liệu hồ sơ | Sao lưu tự động, thử khôi phục |

## 11. Cần bạn cung cấp

1. Bạn đã có proxy nào chưa? Phần đầu dùng proxy giả lập được.
2. Trước GĐ 3: dọn bớt ổ C.

## 12. Nguồn và giới hạn

Sản phẩm:
[GoLogin](https://gologin.com/features/) ([giá](https://gologin.com/pricing/)),
[GPMLogin](https://gpmloginapp.com/) ([tài liệu](https://docs.gpmloginapp.com/)),
[AdsPower](https://www.adspower.com/) ([giá](https://www.adspower.com/pricing), [vai trò](https://help.adspower.com/docs/members), [nhật ký](https://help.adspower.com/docs/action_logs)),
[Hidemium](https://hidemium.io/) ([giá](https://hidemium.io/pricing/)),
[bài Tinh tế](https://tinhte.vn/thread/top-10-antidetect-browser-tot-nhat-cach-lua-chon-trinh-duyet-phu-hop.4016867/).

Kỹ thuật:
[ungoogled-chromium](https://github.com/ungoogled-software/ungoogled-chromium),
[fingerprint-chromium](https://github.com/adryfish/fingerprint-chromium),
[Camoucat](https://github.com/daijro/camoufox),
[CloakBrowser](https://cloakbrowser.dev/),
[CloakBrowser Manager](https://github.com/CloakHQ/CloakBrowser-Manager),
[ungoogled-chromium cho Windows](https://github.com/ungoogled-software/ungoogled-chromium-windows/releases),
[bản vá fingerprint 148](https://github.com/adryfish/fingerprint-chromium/tree/148.0.7778.215/patches/extra/fingerprint),
[giấy phép CloakBrowser](https://github.com/CloakHQ/CloakBrowser/blob/main/BINARY-LICENSE.md),
[build Chromium trên Windows](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/windows_build_instructions.md),
[chu kỳ hai tuần của Chrome](https://developer.chrome.com/blog/chrome-two-week-release),
[bảo mật Electron](https://www.electronjs.org/docs/latest/tutorial/security),
[Playwright](https://playwright.dev/docs/api/class-browsertype),
[Brave](https://github.com/brave/brave-browser/wiki/Fingerprinting-Protections).

Sự cố:
[Halborn về AdsPower](https://www.halborn.com/blog/post/explained-the-adspower-hack-january-2025).

Giới hạn:

- Chỉ đọc trang công khai, chưa cài và dùng thử sản phẩm nào.
- Trang giá riêng và trang tài liệu API của GPMLogin báo lỗi 404; "không thấy thông tin" không có nghĩa là sản phẩm thiếu tính năng.
- Chưa có nguồn độc lập nào xác nhận chất lượng fingerprint của các lõi.
- Chưa kiểm chứng các lõi trên Windows 10; tài liệu chỉ ghi Windows.
- Các nhận định ở phần "Các điểm kỹ thuật dễ sai" là kiến thức kỹ thuật, sẽ được kiểm chứng ở GĐ 1.

## 13. Mục "Điện thoại": hồ sơ trình duyệt di động (kế hoạch, 26/12/2026)

### 13.1 Mục tiêu và phạm vi

Thêm loại hồ sơ thứ hai trong app: **Chrome trên Android**. Mỗi hồ sơ điện thoại vẫn là một cửa sổ chạy trên máy tính, dùng chung lõi Chromium 159, proxy, cookie, API, MCP và tab Tự động; khác ở chỗ trang web thấy một chiếc điện thoại Android.

Không làm:
- **iPhone / Safari.** Safari chạy nhân WebKit, khác Chromium ở động cơ JavaScript, CSS, WebGL và cả cách bắt tay TLS. Lấy Chromium đổi tên thành iPhone thì trang kiểm tra nào cũng bắt được. Muốn có iPhone thật thì phải dựng nhánh WebKit riêng, là một dự án khác.
- **Máy ảo Android.** Đã thử và dừng ngày 24/12/2026 vì lộ máy ảo ở tầng phần cứng.
- **Ứng dụng di động** (app Facebook, TikTok...). Mục này chỉ là trình duyệt.

### 13.2 Trần chất lượng, nói trước

Hồ sơ máy tính của mình trùng Chrome thật ở mọi mục đã đo. Hồ sơ điện thoại **không thể đạt mức đó**, vì ba thứ do phần cứng thật của máy tính quyết định:

| Thứ lộ | Vì sao | Xử lý được tới đâu |
|---|---|---|
| Ảnh WebGL / canvas | Card NVIDIA vẽ, trong khi điện thoại dùng Adreno, Mali | Khai tên card điện thoại được; ảnh vẽ ra vẫn mang nét NVIDIA. anti.bot đã bắt đúng kiểu lệch này ở card khác hãng (mục 10 điểm). Đây là trần cứng. |
| Cảm biến | Điện thoại có gia tốc kế, con quay, la bàn; máy tính không | Giả được số liệu đứng yên; trang đòi chuyển động thật thì lộ |
| Giải mã video, DRM | Bộ giải mã phần cứng và Widevine của Android khác Windows | Khai danh sách codec được; không có Widevine (đã bỏ từ 26/12) |

Mức thực tế đặt ra: qua được các trang chỉ xét User-Agent, màn hình, cảm ứng, client hints, phông chữ, múi giờ, IP (tức đa số trang thường và các trang kiểm tra phổ thông); **có thể bị gắn cờ "đồ họa không khớp"** ở trang soi kỹ như anti.bot, Fingerprint.com. GoLogin và các bên khác cũng cùng trần này với hồ sơ Android chạy trên máy tính.

### 13.3 Những gì trang web phải thấy

Lấy số liệu gốc từ **điện thoại Android thật** (xem 13.5 bước 0), không tự bịa.

| Nhóm | Giá trị cần khớp |
|---|---|
| User-Agent | `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 ... Chrome/159.0.0.0 Mobile Safari/537.36` (Chrome rút gọn: luôn "Android 10; K") |
| Client hints | `Sec-CH-UA-Mobile: ?1`, `Sec-CH-UA-Platform: "Android"`, platformVersion, model (ví dụ `SM-S911B`), `navigator.userAgentData.mobile = true` |
| navigator | `platform = "Linux armv8l"` (hoặc `aarch64`), `maxTouchPoints = 5`, `hardwareConcurrency` 8, `deviceMemory` 4–8, không có `navigator.plugins` kiểu máy tính |
| Màn hình | kích thước theo máy (ví dụ 360×780, tỉ lệ điểm ảnh 3), `screen.orientation` dọc, `window.orientation`, thanh địa chỉ co giãn |
| Nhập liệu | sự kiện chạm (`ontouchstart`), `pointer: coarse`, `hover: none`, không có `mousemove` trước lần chạm |
| Bố cục | tôn trọng thẻ `<meta name="viewport">`, thanh cuộn nổi, phóng to bằng hai ngón |
| Phông chữ | chỉ có Roboto, Noto (Sans, Serif, CJK, Color Emoji), Droid Sans Mono; không lộ Segoe UI, Arial, Calibri của Windows |
| Card đồ họa | tên kiểu `ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)`, thông số và danh sách phần mở rộng WebGL của GLES, không có WebGPU nếu máy mẫu không có |
| API có/không | có `navigator.share`, `navigator.connection.type` (wifi/cellular), `ondeviceorientation`; không có `window.chrome.webstore`, Serial, HID, cửa sổ bật lên kiểu máy tính |
| Âm thanh, giọng đọc | số kênh, tần số mẫu theo máy; giọng đọc của Google TTS Android thay cho giọng Microsoft |
| Mạng | TLS giống Chrome máy tính (cùng BoringSSL) nên không cần sửa; tầng TCP: Windows trả TTL 128, Android 64 → **hồ sơ điện thoại nên bắt buộc đi qua proxy** (khi đó trang thấy TCP của máy chủ proxy, thường là Linux, hợp với Android) |
| IP | lý tưởng là proxy di động (4G/5G); IP trung tâm dữ liệu như NordVPN đi với "điện thoại" là tổ hợp hiếm |

### 13.4 Thiết kế

**App (TypeScript, không cần build lõi):**
- `Profile.device: 'desktop' | 'android'` và `Profile.phone` (mẫu máy đã chọn, cố định suốt đời hồ sơ như card đồ họa hiện nay). Cơ sở dữ liệu thêm cột, hồ sơ cũ mặc định `desktop`.
- `src/core/phones.ts`: danh sách mẫu máy có thật (Samsung S23/S24, A54, Pixel 7/8, Xiaomi 13, Redmi Note 12, Oppo Reno 10...), mỗi mẫu: model, kích thước màn hình, tỉ lệ điểm ảnh, RAM, số nhân, tên card, đời Android. Chọn theo hạt giống của hồ sơ, giống `gpus.ts`.
- `identity.ts`: sinh cờ khởi động cho hồ sơ điện thoại; cửa sổ mở đúng kích thước màn hình máy mẫu, không cho kéo giãn tùy ý.
- Giao diện: nút Tạo hồ sơ có lựa chọn "Máy tính / Điện thoại Android"; mục **Điện thoại** ở thanh bên lọc riêng các hồ sơ này; cột hiện tên máy mẫu. Cảnh báo khi hồ sơ điện thoại không có proxy.
- API, MCP, tab Tự động: thêm trường `device` khi tạo hồ sơ; còn lại dùng chung. Bản hướng dẫn cho AI thêm một đoạn: trên hồ sơ điện thoại dùng `page.tap`, trang là bản di động.

**Lõi (C++, phải build lại, mỗi lần khoảng 5–40 phút):** các bản vá mới trong `engine/`, theo đúng cách đã làm với card và WebRTC:

| Bản vá | Nội dung | Độ khó |
|---|---|---|
| `port_mobile_ua.py` | `--fingerprint-platform=android`: UA di động, client hints (mobile, platform, model, platformVersion), `navigator.platform`, áp cho cả trang, iframe, worker, service worker | vừa (phần nền đã có sẵn cho windows/linux/macos) |
| `port_mobile_input.py` | bật chạm ở tầng lõi: `maxTouchPoints`, sự kiện chạm sinh từ chuột, `pointer: coarse`, `hover: none`, viewport di động, thanh cuộn nổi | vừa (Chromium có sẵn các công tắc `--touch-events`, `--enable-viewport`, `--use-mobile-user-agent`; cần gom và vá chỗ còn lộ) |
| `port_mobile_screen.py` | `screen.*`, tỉ lệ điểm ảnh, `orientation`, `visualViewport` theo máy mẫu, độc lập với màn hình thật | vừa |
| `port_mobile_fonts.py` | chỉ cho trang thấy bộ phông Android đóng kèm (Roboto, Noto; giấy phép mở), chặn phông Windows | khó (đụng tầng phông của Skia/DirectWrite) |
| `port_mobile_gl.py` | chuỗi card, thông số, phần mở rộng WebGL theo GLES của máy mẫu | vừa (mở rộng `port_rtc_gpu.py`); ảnh vẽ thì không sửa được |
| `port_mobile_api.py` | ẩn API chỉ có trên máy tính, thêm `connection.type`, cảm biến đứng yên, giọng đọc Android | vừa, nhiều chỗ lặt vặt |

Không dùng chế độ giả lập thiết bị của DevTools (CDP `Emulation.*`): nó không phủ worker và service worker, và để lại dấu vết mà các trang kiểm tra đã biết.

### 13.5 Lộ trình

**Tình trạng 26/12/2026:** bước 1, 2, 3, 6 xong; bước 4 xong phần tên card (thông số và ảnh WebGL vẫn của card thật); bước 5 xong phần 12 trang + anti.bot cho app mình. Bước 0 (đo trên điện thoại Android thật) **chưa làm** vì không có máy, nên mọi giá trị là theo tài liệu và mã nguồn Chromium, chưa đối chiếu với máy thật. Đã so với hồ sơ Android của GoLogin (1 hồ sơ); GPMLogin không tạo được hồ sơ Android qua API, Nexium chưa đo. Kết quả: `docs/KIEM-TRA.md`, mục "Hồ sơ điện thoại".

| Bước | Làm gì | Xong khi | Ước lượng |
|---|---|---|---|
| 0. Lấy số liệu gốc | Mở trang đo của mình (`tests/lab/probe.js` mở rộng) và 5 trang kiểm tra trên **một điện thoại Android thật** chạy Chrome mới nhất; lưu toàn bộ giá trị | Có file `tests/lab/android-that.json` làm mốc | 0,5 ngày, cần bạn cầm máy |
| 1. Khung trong app | Loại hồ sơ, danh sách máy mẫu, giao diện mục Điện thoại, cờ khởi động; tạm dùng các công tắc có sẵn của Chromium | Tạo, mở, đóng hồ sơ điện thoại; trang thường hiện bản di động | 1–2 ngày |
| 2. UA, client hints, chạm, màn hình trong lõi | 3 bản vá đầu, build, đo | Trùng mốc bước 0 ở nhóm UA, navigator, màn hình, nhập liệu; kể cả trong worker | 3–4 ngày |
| 3. Phông chữ và API | 2 bản vá | Danh sách phông và danh sách API trùng mốc | 3–5 ngày |
| 4. Card đồ họa | Chuỗi và thông số GLES | Thông số WebGL trùng mốc; ghi rõ ảnh vẽ còn lệch | 1–2 ngày |
| 5. Đo và so | 12 trang đã dùng + anti.bot, cạnh điện thoại thật và cạnh hồ sơ Android của GoLogin | Bảng so sánh trong `docs/KIEM-TRA.md`; biết rõ còn lộ ở đâu | 1–2 ngày |
| 6. Tự động hóa và đóng gói | `page.tap`, hướng dẫn AI, test, ZIP | Test đạt trên bản đóng gói | 1 ngày |

Tổng: khoảng **2–3 tuần làm việc**, phần lớn là build và đo lại. Sau bước 2 đã dùng được cho trang thường; bước 3–4 là để qua các trang soi kỹ hơn.

### 13.6 Kiểm tra

- Test tự động mới: `tests/e2e-mobile.test.ts` so từng giá trị với `android-that.json` ở trang chính, iframe, worker, service worker.
- Test cũ phải vẫn đạt: hồ sơ máy tính không được đổi một giá trị nào (so `e2e-fingerprint`, `e2e-parity`).
- Mỗi bản vá lõi: đo lại 12 trang với một hồ sơ máy tính và một hồ sơ điện thoại.

### 13.7 Rủi ro

- **Ảnh WebGL** (trần cứng, mục 13.2). Nếu nền tảng bạn dùng soi tới mức này thì hồ sơ điện thoại kém sạch hơn hồ sơ máy tính, và nên dùng hồ sơ máy tính.
- **Phông chữ** là bản vá khó nhất, có thể kéo dài; nếu không xong thì hồ sơ lộ phông Windows.
- **Ổ C còn khoảng 16 GB**, mỗi lần build cần trên 6 GB trống.
- Mỗi đời Chromium mới phải chuyển thêm 6 bản vá này.

### 13.8 Cần bạn quyết định và cung cấp

1. Một điện thoại Android thật có Chrome để lấy số liệu gốc (bước 0). Không có thì dùng số liệu công khai, kém chắc hơn.
2. Nền tảng chính bạn định dùng hồ sơ điện thoại là gì; nếu nó có bản web cho máy tính dùng tốt thì cân nhắc lại có cần mục này không.
3. Có proxy di động không, hay dùng NordVPN.
