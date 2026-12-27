"""Hồ sơ điện thoại: navigator.keyboard.getLayoutMap() trả bản đồ rỗng như Chrome trên Android
(Android không có bố cục bàn phím vật lý; trước đó trang đọc được bố cục "en-US" của Windows).
Dùng: python port_mobile_kb.py C:/cr/ucw/build/src   (sau port_mobile.py)"""
import sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
f = Path(sys.argv[1]).resolve() / 'content/browser/keyboard_lock/keyboard_lock_service_impl.cc'; s = f.read_text(encoding='utf-8')
if 'fingerprint-phone' in s: sys.exit('đã vá sẵn')
def sub(a, b):
    global s
    if s.count(a) != 1: sys.exit(f'đoạn neo xuất hiện {s.count(a)} lần:\n{a}')
    s = s.replace(a, b)
sub('#include "base/check.h"\n', '#include "base/check.h"\n#include "base/command_line.h"\n')
sub('''  response->layout_map = frame_host_impl.GetPage().GetKeyboardLayoutMap();
''', '''  // A phone profile has no physical keyboard layout: empty map, as on Android.
  if (!base::CommandLine::ForCurrentProcess()->HasSwitch("fingerprint-phone")) {
    response->layout_map = frame_host_impl.GetPage().GetKeyboardLayoutMap();
  }
''')
f.write_text(s, encoding='utf-8', newline='\n'); print('đã vá:', f)
