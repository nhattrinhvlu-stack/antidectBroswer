// Cập nhật app cho bản mang đi (thư mục data nằm cạnh Antidetect.exe): hỏi GitHub Releases, tải ZIP, so mã băm, giải nén,
// rồi một script chạy sau khi app thoát sẽ đổi file. Đổi không trọn hoặc bản mới không khởi động thì script trả bản cũ về.
import { execFile } from 'node:child_process'; import { createHash } from 'node:crypto'; import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path'; import { compareVersions } from './engine.ts';

export const UPDATE_API = 'https://api.github.com/repos/nhattrinhvlu-stack/antidectBroswer/releases/latest';
const ASSET_PREFIX = 'https://github.com/nhattrinhvlu-stack/antidectBroswer/releases/download/';
export interface AppRelease { version: string; url: string; size: number; sha256: string; notes: string }

/** Địa chỉ hỏi bản mới. Chỉ nhận địa chỉ thay thế trên chính máy này (để thử), không nhận máy chủ lạ. */
export function updateApi(override = process.env.ANTIDETECT_UPDATE_API): string { return override && /^http:\/\/127\.0\.0\.1:\d+\//.test(override) ? override : UPDATE_API; }

/** Đọc câu trả lời của GitHub. Trả null khi không có bản nào mới hơn. Thiếu file ZIP hoặc thiếu mã băm thì báo lỗi, không cài mù. */
export function parseRelease(json: any, current: string, api = UPDATE_API): AppRelease | null {
  const m = /^v(\d+\.\d+\.\d+)$/.exec(String(json?.tag_name ?? '')); if (!m || json.draft || json.prerelease) return null;
  const version = m[1]!; if (compareVersions(version, current) <= 0) return null;
  const a = (Array.isArray(json.assets) ? json.assets : []).find((x: any) => /^Antidetect-[\w.-]+\.zip$/.test(String(x?.name)));
  if (!a) throw new Error(`Bản ${version} chưa có file cài đặt`);
  const url = String(a.browser_download_url ?? ''), local = api !== UPDATE_API && url.startsWith(new URL(api).origin + '/');
  if (!url.startsWith(ASSET_PREFIX) && !local) throw new Error('Địa chỉ tải bản mới không thuộc kho của app');
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(String(a.digest ?? ''))?.[1]; if (!sha256) throw new Error(`Bản ${version} thiếu mã băm để kiểm tra, không cài`);
  const size = Number(a.size); if (!Number.isInteger(size) || size < 1 || size > 2 ** 31) throw new Error('Kích thước bản mới không hợp lệ');
  return { version, url, size, sha256, notes: String(json.body ?? '').slice(0, 2000) };
}

export async function checkUpdate(current: string, api = updateApi()): Promise<AppRelease | null> {
  const r = await fetch(api, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'antidetect-app' }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r) throw new Error('Không kết nối được GitHub để hỏi bản mới'); if (r.status === 404) return null;
  if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'GitHub tạm giới hạn số lần hỏi, thử lại sau ít phút' : `GitHub trả lỗi ${r.status}`);
  return parseRelease(await r.json(), current, api);
}

/** Tải ZIP vào dir, so kích thước và mã băm, giải nén, kiểm tra hình dạng gói. Trả về thư mục bản mới đã giải nén. */
export async function stageUpdate(rel: AppRelease, dir: string, onProgress: (ratio: number) => void): Promise<string> {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const free = statfsSync(dir), need = rel.size * 4; if (free.bavail * free.bsize < need) throw new Error(`Ổ đĩa cần trống ít nhất ${Math.ceil(need / 2 ** 30 * 10) / 10} GB để cập nhật`);
  const zip = join(dir, 'ban-moi.zip'), r = await fetch(rel.url, { headers: { 'user-agent': 'antidetect-app' } }).catch(() => null);
  if (!r?.ok || !r.body) throw new Error('Không tải được bản mới' + (r ? ` (lỗi ${r.status})` : ''));
  const hash = createHash('sha256'), out = createWriteStream(zip), closed = new Promise<void>((ok) => out.once('close', () => ok())); out.on('error', () => {}); let got = 0;
  try {
    for await (const c of r.body as any as AsyncIterable<Uint8Array>) { got += c.length; if (got > rel.size) throw new Error('File tải về lớn hơn kích thước đã công bố'); hash.update(c); if (!out.write(c)) await new Promise((ok) => out.once('drain', ok)); onProgress(got / rel.size * 0.9); }
  } catch (e) { out.destroy(); await closed; rmSync(dir, { recursive: true, force: true }); throw (e as Error).message.startsWith('File') ? e : new Error('Tải bản mới bị ngắt giữa chừng'); }
  await new Promise<void>((ok, no) => { out.once('error', no); out.end(ok); });
  if (got !== rel.size || hash.digest('hex') !== rel.sha256) { rmSync(dir, { recursive: true, force: true }); throw new Error('File tải về không khớp mã băm đã công bố, không cài'); }
  const into = join(dir, 'moi'); mkdirSync(into);
  await new Promise<void>((ok, no) => execFile(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', 'ban-moi.zip', '-C', 'moi'], { cwd: dir, windowsHide: true }, (e) => (e ? no(new Error('Không giải nén được bản mới')) : ok())));
  rmSync(zip, { force: true }); onProgress(1);
  const root = join(into, 'Antidetect'), data = join(root, 'data');
  if (!existsSync(join(root, 'Antidetect.exe')) || !existsSync(join(root, 'resources', 'app.asar')) || (existsSync(data) && readdirSync(data).some((f) => f !== 'engines'))) { rmSync(dir, { recursive: true, force: true }); throw new Error('Gói bản mới không đúng cấu trúc, không cài'); }
  return root;
}

/** Tham số dòng lệnh được giữ lại khi app mở lại sau cập nhật: chỉ các cờ dạng đơn giản. */
export const keepArgs = (argv: string[]) => argv.filter((a) => /^--[a-z][\w-]*(=[\w.:\/-]+)?$/i.test(a)).join(' ');

/**
 * Script đổi file, chạy tách khỏi app. Chỉ thay những mục có trong gói mới (và lõi trong data/engines), không đụng gì khác trong data.
 * Tên hàm trong script phải dạng Động-Danh: PowerShell ưu tiên bí danh có sẵn (mv, rm...) hơn hàm cùng tên.
 * Dòng đầu mở lại chính script qua Start-Process (ShellExecute) rồi thoát: tiến trình mới không thừa hưởng handle nào của app cũ.
 * Nếu thừa hưởng, nó giữ các cổng app cũ đang nghe trong lúc app mới khởi động, và app mới không mở lại được cổng đó (đã gặp).
 * Mỗi mục cũ được dời sang thư mục dự phòng trước; lỗi ở bất kỳ bước nào, hoặc bản mới thoát ngay sau khi mở, thì dời ngược lại hết.
 */
export const SWAP_PS1 = `if(-not $env:ANTIDETECT_SWAP){ $env:ANTIDETECT_SWAP='1'; Start-Process -FilePath (Get-Process -Id $PID).Path -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',('"'+$PSCommandPath+'"'); exit }
Remove-Item Env:ANTIDETECT_SWAP
$c=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'tham-so.json')) | ConvertFrom-Json
$App=$c.app; $New=$c.staged; $Backup=$c.backup; $Exe=$c.exe; $ProcId=[int]$c.pid; $Result=$c.result; $Version=$c.version; $ArgLine=[string]$c.argLine; $Wait=[int]$c.wait
$ErrorActionPreference='Stop'
function Write-Result($o){ [IO.File]::WriteAllText($Result,($o|ConvertTo-Json -Compress),(New-Object Text.UTF8Encoding $false)) }
[IO.File]::WriteAllText((Join-Path (Split-Path $Result) 'bat-dau.txt'),[string]$PID)
try { Wait-Process -Id $ProcId -Timeout 120 -ErrorAction SilentlyContinue } catch {}
Start-Sleep -Milliseconds 800
$moved=New-Object System.Collections.ArrayList
function Move-Tracked($a,$b){ for($i=0;;$i++){ try{ Move-Item -LiteralPath $a -Destination $b; break } catch { if($i -ge 16){ throw }; Start-Sleep -Milliseconds 500 } }; [void]$moved.Add(@($a,$b)) }
function Undo-Moves(){ for($i=$moved.Count-1;$i -ge 0;$i--){ $m=$moved[$i]; for($k=0;$k -lt 10;$k++){ try{ Move-Item -LiteralPath $m[1] -Destination $m[0]; break }catch{ Start-Sleep -Milliseconds 500 } } } }
function Start-App(){ $x=Join-Path $App $Exe; if($ArgLine){ Start-Process -FilePath $x -WorkingDirectory $App -ArgumentList $ArgLine -PassThru } else { Start-Process -FilePath $x -WorkingDirectory $App -PassThru } }
try {
  New-Item -ItemType Directory -Force -Path $Backup,(Join-Path $Backup 'engines'),(Join-Path $App 'data\\engines') | Out-Null
  $pairs=@()
  foreach($it in Get-ChildItem -LiteralPath $New -Force){ if($it.Name -ne 'data'){ $pairs += ,@($it.FullName,(Join-Path $App $it.Name),(Join-Path $Backup $it.Name)) } }
  $ne=Join-Path $New 'data\\engines'
  if(Test-Path -LiteralPath $ne){ foreach($it in Get-ChildItem -LiteralPath $ne -Directory){ $pairs += ,@($it.FullName,(Join-Path $App ('data\\engines\\'+$it.Name)),(Join-Path $Backup ('engines\\'+$it.Name))) } }
  foreach($p in $pairs){ if(Test-Path -LiteralPath $p[1]){ Move-Tracked $p[1] $p[2] } }
  foreach($p in $pairs){ Move-Tracked $p[0] $p[1] }
} catch { $e=$_.Exception.Message; Undo-Moves; Write-Result @{ok=$false;error=$e}; try{ Start-App | Out-Null }catch{}; exit 1 }
Write-Result @{ok=$true;version=$Version}
$pr=$null; try{ $pr=Start-App }catch{}
Start-Sleep -Seconds $Wait
if(($null -eq $pr) -or $pr.HasExited){ Undo-Moves; Write-Result @{ok=$false;error='start'}; try{ Start-App | Out-Null }catch{}; exit 1 }
`;

/**
 * Ghi script (kèm BOM để PowerShell 5.1 đọc đúng chữ có dấu) và tham số ra đĩa, trả về hai cách chạy:
 * direct để chạy rồi chờ (test), detached để chạy tách khỏi app. Tiến trình con thường của Node chết theo app, còn kiểu detached không có
 * cửa sổ console thì PowerShell thoát ngay không làm gì; nên đi qua "cmd /c start", là cách đã đo thấy sống tiếp sau khi app thoát.
 */
export function swapCommand(o: { appDir: string; staged: string; workDir: string; pid: number; version: string; argLine: string; exe?: string; wait?: number }) {
  const ps1 = join(o.workDir, 'doi-ban.ps1'), sys = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32'), ps = join(sys, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (/[%"]/.test(ps1)) throw new Error('Đường dẫn thư mục app có ký tự % nên không tự cập nhật được. Hãy cập nhật tay: giải nén bản mới đè lên thư mục cũ.');
  writeFileSync(ps1, '\ufeff' + SWAP_PS1.replace(/\n/g, '\r\n'));
  writeFileSync(join(o.workDir, 'tham-so.json'), JSON.stringify({ app: o.appDir, staged: o.staged, backup: join(o.workDir, 'cu'), exe: o.exe ?? 'Antidetect.exe', pid: o.pid, result: join(o.workDir, 'ket-qua.json'), version: o.version, argLine: o.argLine, wait: o.wait ?? 8 }));
  const base = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1];
  return { direct: { file: ps, args: base, env: { ...process.env, ANTIDETECT_SWAP: '1' } }, detached: { file: join(sys, 'cmd.exe'), args: ['/d', '/s', '/c', `"start "" /min "${ps}" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "${ps1}""`], options: { detached: true, stdio: 'ignore' as const, windowsHide: true, windowsVerbatimArguments: true } } };
}
