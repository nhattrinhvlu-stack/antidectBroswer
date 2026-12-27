import type { Readable, Writable } from 'node:stream';
/** CDP qua ống nối riêng của tiến trình: không mở cổng mạng nào, chương trình khác không chen vào được. */
export class CdpPipe {
  #id = 0; #buf = ''; #out: Writable; #wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  constructor(out: Writable, input: Readable) {
    this.#out = out; input.setEncoding('utf8');
    input.on('data', (d: string) => { this.#buf += d; let i; while ((i = this.#buf.indexOf('\0')) >= 0) { const m = JSON.parse(this.#buf.slice(0, i)); this.#buf = this.#buf.slice(i + 1); const w = this.#wait.get(m.id); if (w) { this.#wait.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); } } });
    const end = () => { for (const w of this.#wait.values()) w.no(new Error('Trình duyệt đã đóng')); this.#wait.clear(); };
    input.on('close', end).on('error', end); out.on('error', end);
  }
  send(method: string, params: object = {}, sessionId?: string, timeout = 15_000): Promise<any> {
    const id = ++this.#id;
    return new Promise((ok, no) => {
      const t = setTimeout(() => { this.#wait.delete(id); no(new Error('Trình duyệt không trả lời: ' + method)); }, timeout);
      this.#wait.set(id, { ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } });
      this.#out.write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }
}
