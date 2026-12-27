"""Hồ sơ máy tính khai một màn hình riêng: --fingerprint-screen=rộng,cao,thanh_tác_vụ (điểm CSS).
1. Trình duyệt báo cho mọi trang đúng một màn hình cỡ đó (screen.*, availHeight trừ thanh tác vụ, media query device-width, không khai màn hình phụ).
2. Cửa sổ không lớn hơn vùng làm việc của màn hình đó, kể cả khi phóng to, để innerWidth không vượt screen.width.
Không áp dụng cho hồ sơ điện thoại (--fingerprint-phone). Toàn màn hình (F11, video) vẫn theo màn hình thật.
Dùng: python port_screen.py C:/cr/ucw/build/src"""
import sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
src = Path(sys.argv[1]).resolve()
def patch(rel, pairs):
    f = src / rel; s = f.read_text(encoding='utf-8')
    if 'fingerprint-screen' in s: print('đã vá sẵn:', rel); return
    for a, b in pairs:
        if s.count(a) != 1: sys.exit(f'{rel}: đoạn neo xuất hiện {s.count(a)} lần:\n{a}')
        s = s.replace(a, b)
    f.write_text(s, encoding='utf-8', newline='\n'); print('đã vá:', rel)
PARSE = '''
// --fingerprint-screen=width,height,taskbar in DIPs: the screen a desktop
// profile shows to pages. Returns false when absent, malformed, or when the
// profile is a phone (--fingerprint-phone has its own screen).
static bool FingerprintScreen(int* width, int* height, int* taskbar) {
  const base::CommandLine* command_line =
      base::CommandLine::ForCurrentProcess();
  if (command_line->HasSwitch("fingerprint-phone") ||
      !command_line->HasSwitch("fingerprint-screen")) {
    return false;
  }
  const std::vector<std::string> parts = base::SplitString(
      command_line->GetSwitchValueASCII("fingerprint-screen"), ",",
      base::TRIM_WHITESPACE, base::SPLIT_WANT_ALL);
  return parts.size() == 3 && base::StringToInt(parts[0], width) &&
         base::StringToInt(parts[1], height) &&
         base::StringToInt(parts[2], taskbar) && *width >= 640 &&
         *height >= 480 && *taskbar >= 0 && *taskbar < *height;
}
'''
INC = '#include "base/command_line.h"\n#include "base/strings/string_number_conversions.h"\n#include "base/strings/string_split.h"\n'
patch('content/browser/renderer_host/render_widget_host_view_base.cc', [
    ('#include "base/check.h"\n', '#include "base/check.h"\n' + INC),
    ('display::ScreenInfos RenderWidgetHostViewBase::GetNewScreenInfosForUpdate() {', PARSE.lstrip('\n') + '\ndisplay::ScreenInfos RenderWidgetHostViewBase::GetNewScreenInfosForUpdate() {'),
    ('''  // Set system cursor size separately as it's not a property of screen or
  // display.
  screen_infos.system_cursor_size = system_cursor_size_;
''', '''  // A desktop profile with its own screen: pages see that one screen only.
  int fp_width = 0;
  int fp_height = 0;
  int fp_taskbar = 0;
  if (FingerprintScreen(&fp_width, &fp_height, &fp_taskbar)) {
    display::ScreenInfo one = screen_infos.current();
    one.rect = gfx::Rect(fp_width, fp_height);
    one.available_rect = gfx::Rect(fp_width, fp_height - fp_taskbar);
    one.is_extended = false;
    one.is_primary = true;
    screen_infos.screen_infos = {one};
    screen_infos.current_display_id = one.display_id;
  }

  // Set system cursor size separately as it's not a property of screen or
  // display.
  screen_infos.system_cursor_size = system_cursor_size_;
'''),
])
patch('ui/views/win/hwnd_message_handler.cc', [
    ('#include "base/auto_reset.h"\n', '#include "base/auto_reset.h"\n#include "base/command_line.h"\n#include "base/strings/string_number_conversions.h"\n#include "base/strings/string_split.h"\n'),
    ('void HWNDMessageHandler::OnGetMinMaxInfo(MINMAXINFO* minmax_info) {', 'namespace {\n' + PARSE.lstrip('\n') + '}  // namespace\n\nvoid HWNDMessageHandler::OnGetMinMaxInfo(MINMAXINFO* minmax_info) {'),
    ('''    minmax_info->ptMaxTrackSize.x = max_window_size.width();
    minmax_info->ptMaxTrackSize.y = max_window_size.height();
  }
  SetMsgHandled(FALSE);
}''', '''    minmax_info->ptMaxTrackSize.x = max_window_size.width();
    minmax_info->ptMaxTrackSize.y = max_window_size.height();
  }
  // A desktop profile with its own screen: a top-level window is never larger
  // than that screen's work area, and maximizing fills exactly that area (plus
  // the frame that a maximized window keeps off-screen), as on a real monitor
  // of that size.
  int fp_width = 0;
  int fp_height = 0;
  int fp_taskbar = 0;
  if (!::GetParent(hwnd()) &&
      !(::GetWindowLong(hwnd(), GWL_STYLE) & WS_CHILD) &&
      FingerprintScreen(&fp_width, &fp_height, &fp_taskbar)) {
    const gfx::Size work_area = delegate_->DIPToScreenSize(
        gfx::Size(fp_width, fp_height - fp_taskbar));
    const int frame = ::GetSystemMetrics(SM_CXSIZEFRAME) +
                      ::GetSystemMetrics(SM_CXPADDEDBORDER);
    minmax_info->ptMaxSize.x = work_area.width() + 2 * frame;
    minmax_info->ptMaxSize.y = work_area.height() + 2 * frame;
    minmax_info->ptMaxPosition.x = -frame;
    minmax_info->ptMaxPosition.y = -frame;
    minmax_info->ptMaxTrackSize = minmax_info->ptMaxSize;
  }
  SetMsgHandled(FALSE);
}'''),
])
