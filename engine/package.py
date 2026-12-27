"""Chép các file chạy được của lõi vừa build. Dùng: python package.py <ucw> <thư mục engines>"""
import shutil, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
root, dest = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(); src = root / 'build/src'; out = src / 'out/Default'
sys.path.insert(0, str(root / 'ungoogled-chromium/utils'))
import filescfg
ver = (root / 'ungoogled-chromium/chromium_version.txt').read_text().strip(); d = dest / ver
if d.exists(): sys.exit(f'{d} đã có, không ghi đè')
tmp = dest / f'.{ver}.tmp'; shutil.rmtree(tmp, ignore_errors=True); n = 0
skip = {'mini_installer.exe', 'setup.exe', 'chrome.packed.7z', 'chromedriver.exe', 'policy_templates.zip'}
for f in sorted(set(filescfg.filescfg_generator(src / 'chrome/tools/build/win/FILES.cfg', out, '64bit'))):
    f = Path(f); f = f if f.is_absolute() else out / f
    if not f.is_file() or f.name in skip or f.suffix in ('.pdb', '.zip') or 'test' in f.name: continue
    t = tmp / f.relative_to(out); t.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(f, t); n += 1
tmp.rename(d); print(d, n, 'file', round(sum(x.stat().st_size for x in d.rglob('*') if x.is_file()) / 2**20), 'MB')
