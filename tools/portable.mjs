// Đóng gói bản mang sang máy khác: app + lõi mới nhất, không kèm hồ sơ nào. Chạy sau npm run dist.
import { execFileSync } from 'node:child_process'; import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path';
const { version } = JSON.parse(readFileSync('package.json', 'utf8')), num = (v) => v.split('.').map((x) => x.padStart(6, '0')).join('.');
const engine = readdirSync('.data/engines').filter((v) => /^\d+(\.\d+){3}$/.test(v)).sort((a, b) => (num(a) < num(b) ? 1 : -1))[0]; if (!engine) throw new Error('Không có lõi trong .data/engines');
const root = resolve('release/portable'), dir = join(root, 'Antidetect'), zip = resolve(`release/Antidetect-${version}-loi-${engine.split('.')[0]}.zip`), tmp = zip + '.tmp.zip';
rmSync(root, { recursive: true, force: true }); mkdirSync(join(dir, 'data/engines'), { recursive: true });
cpSync('release/win-unpacked', dir, { recursive: true }); cpSync(join('.data/engines', engine), join(dir, 'data/engines', engine), { recursive: true });
cpSync('docs/API.md', join(dir, 'API/docs/API.md')); cpSync('examples', join(dir, 'API/examples'), { recursive: true });
writeFileSync(join(dir, 'HUONG-DAN.txt'), '\ufeff' + `ANTIDETECT - CÀI TRÊN MÁY KHÁC

Cần Windows 10 hoặc 11 bản 64-bit, còn trống khoảng 2 GB.

1. Giải nén cả thư mục Antidetect vào một chỗ cố định, ví dụ D:\\Antidetect. Đừng chạy thẳng trong file ZIP.
2. Chạy Antidetect.exe. Windows có thể báo ứng dụng lạ vì app chưa ký số: bấm "Thông tin thêm" rồi "Vẫn chạy".
3. Hồ sơ của máy này nằm trong thư mục data. Đừng xóa, và nên sao lưu định kỳ.

CHUYỂN HỒ SƠ TỪ MÁY KHÁC QUA
- Đừng chép thư mục data: Windows khóa cookie và mật khẩu proxy theo từng máy, chép qua sẽ mất đăng nhập.
- Ở máy cũ: chọn hồ sơ, bấm Sao lưu, đặt mật khẩu. Ở máy mới: Cài đặt, bấm Khôi phục từ file.
- Sau đó chỉ mở hồ sơ ở MỘT máy. Mở cùng lúc ở hai máy dễ bị trang web nghi ngờ.

NỐI AI (ANTIGRAVITY, CLAUDE, CODEX...) VÀO APP
- Trong app: Cài đặt, bấm Bật API, rồi bấm Sao chép cấu hình MCP.
- Antigravity: dán vào file .gemini\\config\\mcp_config.json trong thư mục người dùng, rồi mở lại Antigravity. Không cần cài thêm gì.
- App phải đang mở thì AI mới nối được. Đoạn cấu hình có token, đừng gửi cho người khác.

CẬP NHẬT
- Trong app: Cài đặt, bấm Kiểm tra cập nhật, rồi Tải và cập nhật. App tự đóng, thay bản mới và mở lại. Hồ sơ trong data được giữ nguyên.
- Cách tay: tắt app, giải nén bản mới đè lên thư mục cũ.
`.replace(/\n/g, '\r\n'));
rmSync(tmp, { force: true }); execFileSync(join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-cf', tmp, 'Antidetect'], { cwd: root, stdio: 'ignore' });
rmSync(zip, { force: true }); renameSync(tmp, zip); rmSync(root, { recursive: true, force: true }); console.log(zip, Math.round(statSync(zip).size / 2 ** 20), 'MB, lõi', engine, existsSync(zip));
