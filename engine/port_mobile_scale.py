"""Hồ sơ điện thoại: mỗi lần tải trang (kể cả mở lại đúng địa chỉ đang xem) đặt lại tỉ lệ thu phóng theo màn hình điện thoại.
Trước đó, mở lại cùng địa chỉ trên trang không có thẻ viewport giữ tỉ lệ tính theo cửa sổ Windows (0,51 thay vì 0,40),
khung nhìn lệch khỏi trang nên cú bấm của kịch bản tự động rơi sai chỗ.
Dùng: python port_mobile_scale.py C:/cr/ucw/build/src   (sau port_mobile.py)"""
import sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
f = Path(sys.argv[1]).resolve() / 'third_party/blink/renderer/core/exported/web_view_impl.cc'; s = f.read_text(encoding='utf-8')
if 'phone_profile_reload' in s: sys.exit('đã vá sẵn')
a = '''    if (is_new_navigation) {
      GetPageScaleConstraintsSet().SetNeedsReset(true);
    }
'''
if s.count(a) != 1: sys.exit(f'đoạn neo xuất hiện {s.count(a)} lần')
s = s.replace(a, '''    // A phone profile lays every load out for the phone's screen, so a load of
    // the address already shown starts from the page's initial scale as well.
    const bool phone_profile_reload =
        does_composite_ &&
        base::CommandLine::ForCurrentProcess()->HasSwitch("fingerprint-phone");
    if (is_new_navigation || phone_profile_reload) {
      GetPageScaleConstraintsSet().SetNeedsReset(true);
    }
''')
f.write_text(s, encoding='utf-8', newline='\n'); print('đã vá:', f)
