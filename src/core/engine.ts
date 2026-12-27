import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

export interface EngineRelease { version: string; url: string; sha256: string; size: number }
/** Lõi đã đo và ghim sẵn. Mã băm lấy từ trang phát hành chính thức. */
export const PINNED: EngineRelease = {
  version: '150.0.7871.186', size: 193_000_000,
  url: 'https://github.com/adryfish/fingerprint-chromium/releases/download/150.0.7871.186/ungoogled-chromium_150.0.7871.186-1.1_windows_x64.zip',
  sha256: '4d549c326e51ebbabf562fd365eb5380d9d4a81200da2c60f075c688d9a77e03',
};
export const compareVersions = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };

export class Engines {
  root: string;
  constructor(root: string) { this.root = root; mkdirSync(root, { recursive: true }); }
  exe(version: string): string | null {
    if (!/^\d+(\.\d+){3}$/.test(version)) return null;
    const dir = join(this.root, version);
    if (!existsSync(dir)) return null;
    for (const d of ['', ...readdirSync(dir)]) { const f = join(dir, d, 'chrome.exe'); if (existsSync(f)) return f; }
    return null;
  }
  installed(): string[] { return readdirSync(this.root).filter((v) => this.exe(v)).sort((a, b) => compareVersions(b, a)); }

  async latest(): Promise<EngineRelease> {
    const r = await fetch('https://api.github.com/repos/adryfish/fingerprint-chromium/releases/latest', { headers: { accept: 'application/vnd.github+json', 'user-agent': 'antidetect-app' }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error('Không hỏi được GitHub: mã ' + r.status);
    const j: any = await r.json(), a = j.assets?.find((x: any) => /windows_x64\.zip$/.test(x.name)), sha256 = a?.digest?.replace('sha256:', '');
    if (!a || !/^[0-9a-f]{64}$/.test(sha256 ?? '') || !/^\d+(\.\d+){3}$/.test(j.tag_name) || !a.browser_download_url.startsWith('https://github.com/adryfish/fingerprint-chromium/releases/')) throw new Error('Bản mới nhất không có file Windows kèm mã băm');
    return { version: j.tag_name, url: a.browser_download_url, sha256, size: a.size };
  }

  async install(rel: EngineRelease, onProgress: (ratio: number) => void = () => {}): Promise<void> {
    if (this.exe(rel.version)) return;
    const zip = join(this.root, `.${rel.version}.zip`), tmp = join(this.root, `.${rel.version}.tmp`), hash = createHash('sha256');
    rmSync(zip, { force: true }); rmSync(tmp, { recursive: true, force: true });
    try {
      const r = await fetch(rel.url); if (!r.ok || !r.body) throw new Error('Tải lõi thất bại: mã ' + r.status);
      const total = Number(r.headers.get('content-length')) || rel.size; let got = 0;
      await pipeline(Readable.fromWeb(r.body as any), new Transform({ transform(c, _e, cb) { hash.update(c); got += c.length; onProgress(Math.min(got / total, 1)); cb(null, c); } }), createWriteStream(zip));
      if (hash.digest('hex') !== rel.sha256) throw new Error('Mã SHA-256 không khớp. File đã bị từ chối.');
      mkdirSync(tmp);
      // tar.exe không hiểu đường dẫn có dấu tiếng Việt, nên chỉ truyền tên file trong thư mục hiện tại
      await promisify(execFile)(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', basename(zip), '-C', basename(tmp)], { windowsHide: true, cwd: this.root });
      renameSync(tmp, join(this.root, rel.version));
      if (!this.exe(rel.version)) { rmSync(join(this.root, rel.version), { recursive: true, force: true }); throw new Error('Gói lõi không có chrome.exe'); }
    } finally { rmSync(zip, { force: true }); rmSync(tmp, { recursive: true, force: true }); }
  }
}
export async function sha256File(f: string) { const h = createHash('sha256'); for await (const c of createReadStream(f)) h.update(c); return h.digest('hex'); }
