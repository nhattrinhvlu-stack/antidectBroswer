// Kịch bản giao việc cho Muse, chạy trên trang Muse giả (mọi địa chỉ đều bị chặn lại trong máy, không gọi Muse thật).
import assert from 'node:assert/strict'; import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { after, before, test } from 'node:test'; import { pathToFileURL } from 'node:url'; import { chromium, type Browser } from 'playwright-core';
import { Auto } from '../src/core/auto.ts'; import { MUSE_FILE, MUSE_SCRIPT } from '../src/core/muse-script.ts'; import { tempService } from './helpers.ts';
const eng = resolve('.data/engines'), exe = readdirSync(eng).map((d) => join(eng, d, 'chrome.exe')).filter((f) => existsSync(f)).at(-1)!, file = resolve('.data/test/muse-' + process.pid + '.mjs'); let b: Browser, go: (o: any) => Promise<string>;
before(async () => { writeFileSync(file, MUSE_SCRIPT); go = (await import(pathToFileURL(file).href)).default; b = await chromium.launch({ executablePath: exe }); }); after(async () => { await b?.close(); rmSync(file, { force: true }); });
/** sau: đoạn mã chạy trong trang sau khi bấm Gửi. say() thêm câu trả lời, ask() hiện khung hỏi quyền. */
const html = (sau: string) => `<!doctype html><div data-hatch-shell-hydration-state="hydrated"></div><div id="chat"></div><div data-hatch-composer-root><div id="stack"></div><textarea></textarea><button aria-label="Send">x</button></div><script>
const chat = document.querySelector('#chat'), stack = document.querySelector('#stack'); window.clicked = [];
const say = (t) => chat.insertAdjacentHTML('beforeend', '<div data-hatch-assistant-message-body>' + t + '</div>');
const ask = (t, then) => { stack.innerHTML = '<div data-hatch-composer-approval-stack><div data-hatch-approval-surface><p>' + t + '</p><button>Allow once</button><button>Deny</button></div></div>'; for (const x of stack.querySelectorAll('button')) x.onclick = () => { clicked.push(x.textContent); stack.innerHTML = ''; then?.(); }; };
document.querySelector('button[aria-label=Send]').onclick = () => { chat.insertAdjacentHTML('beforeend', '<div class="hatch-chat-groupable-bubble bg-chat-user-bubble">viec</div>'); ${sau} };</script>`;
async function run(sau: string, duyet: string, during?: (p: any, logs: string[]) => Promise<void>) {
  const p = await b.newPage(), logs: string[] = [], saved: string[] = []; await p.route('**/*', (r) => (r.request().url().endsWith('/api/session') ? r.fulfill({ json: { status: 'ok' } }) : r.fulfill({ contentType: 'text/html; charset=utf-8', body: html(sau) })));
  const job = go({ page: p, input: { viec: 'thử', phut: '2', duyet }, log: (...a: unknown[]) => logs.push(a.join(' ')), save: async (n: string) => { saved.push(n); }, sleep: (ms: number) => new Promise((r) => setTimeout(r, ms)) }).then((x) => ({ ok: x, bad: '' }), (e) => ({ ok: '', bad: String(e.message) }));
  await during?.(p, logs); const r = await job, clicked = await p.evaluate(() => (window as any).clicked); await p.close(); return { ...r, logs, clicked };
}
const until = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 100)); assert.ok(f()); };
test('Muse hỏi quyền', { concurrency: true }, async (t) => { await Promise.all([
  t.test('không ai bấm: báo việc chưa xong, không tự bấm thay', async () => { const r = await run(`say('Để mình mở trang.'); ask('Muse wants to access example.com')`, '0.1'); assert.match(r.bad, /đang chờ bạn cho phép, việc CHƯA xong.*muse\.ai\/thread.*Muse wants to access example\.com/); assert.ok(!/Allow for/.test(r.bad)); assert.deepEqual(r.clicked, []); assert.ok(r.logs.some((l) => /Muse đang chờ bạn cho phép: Muse wants/.test(l))); }),
  t.test('chưa trả lời câu nào mà đã hỏi quyền', async () => { const r = await run(`ask('Upload file a.png?')`, '0.05'); assert.match(r.bad, /Upload file a\.png/); }),
  t.test('bạn bấm cho phép thì làm tiếp, lấy đúng câu trả lời cuối', async () => { const r = await run(`ask('Cho vào trang?', () => setTimeout(() => say('Kết quả: xong hẳn rồi'), 1500))`, '1', async (p, logs) => { await until(() => logs.some((l) => /đang chờ bạn cho phép/.test(l))); await p.getByText('Allow once').click(); }); assert.equal(r.bad, ''); assert.match(r.ok, /Kết quả: xong hẳn rồi/); assert.ok(r.logs.some((l) => /làm tiếp/.test(l))); }),
  t.test('khung hỏi kiểu lạ: nhận ra nhờ cặp nút', async () => { const r = await run(`say('<p>Share your file with example.com?</p><button>Allow for this site</button><button>Deny</button>')`, '0.05'); assert.match(r.bad, /đang chờ bạn cho phép.*Share your file/); }),
  t.test('trả lời bình thường có nhắc chữ Allow, Deny: không báo nhầm', async () => { const r = await run(`say('Bấm Allow once hoặc Deny trong cài đặt. <button>Copy</button>')`, '0.05'); assert.equal(r.bad, ''); assert.match(r.ok, /Bấm Allow once/); }),
]); });
test('kịch bản có sẵn: bản cũ còn nguyên thì được thay, đã sửa hoặc đã xóa thì để yên', () => {
  const t = tempService([]), make = () => new Auto(t.svc, t.dir, () => { throw new Error('không dùng'); }); try {
    const a = make(), f = join(a.dir, MUSE_FILE); assert.equal(readFileSync(f, 'utf8'), MUSE_SCRIPT); if (existsSync('.data/old-muse.mjs')) { writeFileSync(f, readFileSync('.data/old-muse.mjs')); make(); assert.equal(readFileSync(f, 'utf8'), MUSE_SCRIPT); }
    writeFileSync(f, '// tôi đã sửa'); make(); assert.equal(readFileSync(f, 'utf8'), '// tôi đã sửa'); rmSync(f); make(); assert.ok(!existsSync(f));
  } finally { t.svc.close?.(); }
});
