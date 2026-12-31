// Thử với Google thật bằng dữ liệu nháp, không đụng app đang chạy. In địa chỉ đăng nhập để mở trong Chrome. Dùng: node tests/lab/google-that.ts [pick]
import { readFileSync } from 'node:fs'; import { Google, parseClient } from '../../src/core/google.ts';
const g = new Google(), pick = process.argv[2] === 'pick'; g.client = parseClient(readFileSync('.data/google-client.json', 'utf8'));
const t = await g.login(pick, (u) => console.log('MỞ: ' + u)); console.log('đăng nhập được, số bảng chọn:', t.ids.length); const l = await g.open(t.refresh, t.ids[0]); console.log('bảng:', l.title, l.id);
const o = { own: () => true, machine: 'thu' }, a = await g.sync(l, [], o); console.log('đọc:', a.rows.length, 'dòng mới,', a.live.length, 'đang giữ');
if (!pick) { const id = 'thu#' + Date.now(); await g.sync(l, [], { ...o, logs: [{ id, profile: 'thử', script: 'thử', task: 'thử', status: 'Đã xong', startedAt: '', endedAt: '', note: '=1+1' }] }); console.log('ghi Nhật ký: được'); }
