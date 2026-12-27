# Antidetect

App Windows để tạo và quản lý nhiều hồ sơ trình duyệt tách biệt. Dữ liệu nằm trên máy, không cần tài khoản hay máy chủ.

## Mở app

Chạy `release/win-unpacked/Antidetect.exe`. Dữ liệu nằm ở `userdata/`; xóa thư mục này là mất toàn bộ hồ sơ.

1. **Proxy**: dán danh sách, bấm Kiểm tra tất cả.
2. **Tạo hồ sơ**: chọn số lượng, có thể chia đều proxy cho các hồ sơ.
3. **Mở**: mỗi hồ sơ là một cửa sổ Chromium riêng.
4. **Thêm → Kiểm tra độ sạch**: mở CreepJS, BrowserScan, Pixelscan và IPhey trong hồ sơ đang chạy.

## Cài trên máy khác

`npm run portable` tạo `release/Antidetect-<bản>-loi-<lõi>.zip`: app kèm lõi mới nhất, không kèm hồ sơ nào. Giải nén rồi chạy `Antidetect.exe`; mọi dữ liệu nằm trong thư mục `data` cạnh nó. Mỗi máy có danh sách hồ sơ riêng.

Chuyển hồ sơ giữa hai máy bằng **Sao lưu** và **Khôi phục từ file**, đừng chép thư mục `data`, vì Windows khóa cookie và mật khẩu proxy theo từng máy. File sao lưu có thông tin hồ sơ, proxy và cookie; không có localStorage, lịch sử, dấu trang và tiện ích.

## Hồ sơ điện thoại

Khi tạo hồ sơ chọn loại **Điện thoại** và một máy mẫu (Samsung, Pixel, Xiaomi, OPPO). Hồ sơ mở ra là một cửa sổ hẹp trên máy tính; trang web thấy Chrome trên Android: UA và client hints, màn hình và tỉ lệ điểm ảnh của máy mẫu, cảm ứng (bấm chuột thành chạm), giao diện bản di động, phông Android, tên card Adreno/Mali.

Dùng cho việc gì: xem và thao tác trang ở bản di động với một danh tính riêng. 11 trên 12 trang kiểm tra công khai coi nó là Chrome Android bình thường. **Chưa qua được** Fingerprint.com (báo "Browser Tampering") và anti.bot (báo "có thể là antidetect, độ tin thấp"); hồ sơ máy tính thì sạch ở cả hai. Chi tiết và những chỗ còn lộ: `docs/KIEM-TRA.md`, mục "Hồ sơ điện thoại".

## Cách hoạt động

- Mỗi hồ sơ có một seed cố định, nên danh tính giữ nguyên qua các lần mở.
- Múi giờ và ngôn ngữ đi theo IP, trừ khi bạn tự chọn.
- Proxy hỏng thì hồ sơ không mở. Proxy ngắt giữa chừng thì mất mạng, không rơi về IP thật.
- Lõi đang dùng là Chromium 159 tự build từ [ungoogled-chromium](https://github.com/ungoogled-software/ungoogled-chromium-windows), cách build ở `engine/README.md`. Trên máy mới, app tải [fingerprint-chromium](https://github.com/adryfish/fingerprint-chromium) 150 và đối chiếu SHA-256.

## Tự động: nhờ AI viết kịch bản

Tab **Tự động** chạy một file kịch bản `.mjs` trên nhiều hồ sơ, mỗi hồ sơ một tiến trình riêng.

1. Bấm **Chép hướng dẫn cho AI** (nội dung là `docs/HUONG-DAN-AI.md`), dán vào ChatGPT hoặc Gemini, rồi tả việc cần làm.
2. Chép khối mã AI trả về, bấm **Thêm kịch bản**, dán vào. File nằm ở `scripts\` trong thư mục dữ liệu.
3. Bấm **Chạy**, điền các ô nhập, chọn hồ sơ và số hồ sơ chạy cùng lúc.

Kết quả từng lần chạy nằm ở `automation\<kịch bản>\<thời điểm>\`: `ket-qua.json`, `nhat-ky.txt` và các file kịch bản tự lưu. Hồ sơ đang mở bằng tay thì kịch bản không đụng vào. Kịch bản chạy với toàn quyền trên máy, nên chỉ chạy mã đã đọc qua.
### Để AI tự lưu, tự chạy thử, tự sửa (MCP)

Cách nối nhanh nhất (từ bản 0.1.2), không cần Node hay file nào: trong app vào Cài đặt, bật API, bấm **Sao chép cấu hình MCP**, dán vào file cấu hình MCP của AI. App phục vụ MCP qua HTTP ở `http://127.0.0.1:35111/mcp` với cùng token của API. Với Antigravity, file là `.gemini/config/mcp_config.json` trong thư mục người dùng, mục có dạng `{ "serverUrl": "http://127.0.0.1:35111/mcp", "headers": { "Authorization": "Bearer <token>" } }` (đã thử với Antigravity CLI 1.6.4). Ô "Cho AI lưu và chạy kịch bản" trong Cài đặt thay cho biến `ANTIDETECT_SCRIPTS=1`. Đường stdio bên dưới vẫn dùng được khi chạy từ mã nguồn.

Chạy `tools/mcp.mjs` với biến `ANTIDETECT_SCRIPTS=1` thì AI có thêm các lệnh `script_guide`, `script_list`, `script_read`, `script_save`, `script_test`, `script_status`, `script_stop`. AI xem trang thật bằng `page_read`, viết kịch bản, lưu thẳng vào tab Tự động, chạy thử trên một hồ sơ (`profile`) hoặc cùng lúc trên tối đa 4 hồ sơ (`profiles`, ví dụ một hồ sơ máy tính và một hồ sơ điện thoại), đọc nhật ký rồi sửa tới khi đúng; không cần chép dán. Mặc định tắt, vì bật lên nghĩa là cho AI đó chạy mã trên máy này. Cần app đang mở và đã bật API.
API tương ứng: `GET /v1/scripts`, `GET /v1/scripts/guide`, `GET /v1/scripts/<file>`, `POST /v1/scripts` `{name, code, overwrite}`, `POST /v1/scripts/<file>/run` `{profiles, input, parallel, closeAfter}`, `GET /v1/run`, `POST /v1/stop-run`.

Chạy không người trực (đã thử 27/12/2026 với Codex CLI 0.166 và Antigravity CLI 1.5): các CLI này mặc định từ chối lệnh MCP có ghi dữ liệu khi không có ai bấm đồng ý, nên phải cho phép riêng máy chủ MCP này và đóng đường nhập.

- Codex: `codex exec -c 'mcp_servers.antidetect.default_tools_approval_mode="approve"' "<việc cần làm>" < /dev/null` (thiếu `< /dev/null` thì nó đứng chờ nhập; thiếu tùy chọn kia thì `script_save`, `script_test` bị từ chối).
- Antigravity: `agy -p "<việc cần làm>" --settings '{"permissions":{"allow":["mcp(antidetect/*)"]}}' < /dev/null`. Trong đề bài phải dặn rõ "chỉ dùng công cụ MCP, không đọc hay ghi file trên đĩa": lượt thử đầu nó tự đi đọc file, bị từ chối và không in ra câu trả lời cuối dù kịch bản đã lưu và chạy xong; lượt sau dặn rõ thì trả lời đầy đủ.

Mã: `src/core/auto.ts`, `src/runner.ts`; test: `tests/auto.test.ts`, `tests/mcp-script.test.ts`.

## API cho script

Bật trong Cài đặt. API làm được mọi việc với hồ sơ, proxy, cookie, thùng rác và sao lưu, và trả `wsEndpoint` để điều khiển bằng Playwright hoặc Puppeteer. Xem [docs/API.md](docs/API.md) và ví dụ Python, Node trong [examples](examples).

## Phát triển

```powershell
npm install
npm start
npm run dist
```

`npm test` chạy test nhanh. `npm run test:e2e` cần lõi trong `.data/engines/`.
