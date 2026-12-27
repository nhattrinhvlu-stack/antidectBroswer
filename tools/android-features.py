"""In ra các tính năng Blink mà Chrome trên Android bật/tắt khác Windows, đọc từ runtime_enabled_features.json5 của mã nguồn lõi.
Dùng: python tools/android-features.py C:/cr/ucw/build/src   -> ghi src/core/android-features.ts"""
import sys; sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
src = Path(sys.argv[1]); sys.path.insert(0, str(src / 'third_party/pyjson5/src'))
import json5
data = json5.loads((src / 'third_party/blink/renderer/platform/runtime_enabled_features.json5').read_text(encoding='utf-8'))['data']
def on(f, platform):
    s = f.get('status', '')
    if isinstance(s, dict): s = s.get(platform, s.get('default', ''))
    return s == 'stable'
names = {f['name']: f for f in data}
enable = sorted(f['name'] for f in data if on(f, 'Android') and not on(f, 'Win'))
disable = sorted(f['name'] for f in data if on(f, 'Win') and not on(f, 'Android'))
version = (src / 'chrome/VERSION').read_text().split()
out = f"""/** Tạo bằng tools/android-features.py từ mã nguồn Chromium {'.'.join(v.split('=')[1] for v in version)}. Đừng sửa tay.
 * Tính năng Blink mà Chrome trên Android bật còn Windows thì không, và ngược lại. Hồ sơ điện thoại bật/tắt theo đúng danh sách này. */
export const ANDROID_ON = {enable!r};
export const ANDROID_OFF = {disable!r};
""".replace("'", '"')
Path('src/core/android-features.ts').write_text(out, encoding='utf-8', newline='\n'); print('bật', len(enable), enable); print('tắt', len(disable), disable)
