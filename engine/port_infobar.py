"""Không hiện thanh "bạn đang dùng cờ dòng lệnh không được hỗ trợ: --host-resolver-rules".
App luôn truyền cờ này khi hồ sơ có proxy (chặn tra tên miền ngoài proxy), nên thanh hiện ở mọi hồ sơ có proxy.
Thanh chỉ là giao diện, trang web không thấy; cờ vẫn hoạt động như cũ.
Dùng: python port_infobar.py C:/cr/ucw/build/src"""
import sys
from pathlib import Path
f = Path(sys.argv[1]) / 'chrome/browser/ui/startup/bad_flags_prompt.cc'
s = f.read_text(encoding='utf-8')
old = '    // These flags allow redirecting user traffic.\n    network::switches::kHostResolverRules,\n    network::switches::kHostRules,\n'
new = '    // These flags allow redirecting user traffic.\n    network::switches::kHostRules,\n'
if new in s and old not in s: print('đã vá sẵn'); sys.exit(0)
if s.count(old) != 1: sys.exit('mã nguồn đổi khác, không vá được bad_flags_prompt.cc')
f.write_text(s.replace(old, new), encoding='utf-8', newline='\n'); print('đã vá bad_flags_prompt.cc')
