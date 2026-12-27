"""Bật các giọng đọc Google (tiện ích có sẵn trong mã nguồn) cho bản không mang nhãn Chrome.
Chrome thật liệt kê 3 giọng Microsoft + 19 giọng Google; bản tự build chỉ có 3, trang web đếm ra được.
Dùng: python port_voices.py C:/cr/ucw/build/src"""
import sys
from pathlib import Path
f = Path(sys.argv[1]) / 'chrome/browser/extensions/component_loader.cc'
s = f.read_text(encoding='utf-8')
old = '#if BUILDFLAG(GOOGLE_CHROME_BRANDING) && !BUILDFLAG(IS_CHROMEOS)\n  AddNetworkSpeechSynthesisExtension();\n#endif  // BUILDFLAG(GOOGLE_CHROME_BRANDING) && !BUILDFLAG(IS_CHROMEOS)'
new = '#if !BUILDFLAG(IS_CHROMEOS)\n  AddNetworkSpeechSynthesisExtension();\n#endif  // !BUILDFLAG(IS_CHROMEOS)'
if new in s: print('đã vá sẵn'); sys.exit(0)
if s.count(old) != 1: sys.exit('mã nguồn đổi khác, không vá được component_loader.cc')
f.write_text(s.replace(old, new), encoding='utf-8', newline='\n'); print('đã vá component_loader.cc')
