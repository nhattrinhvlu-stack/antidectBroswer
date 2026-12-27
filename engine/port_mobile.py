"""Hồ sơ điện thoại: --fingerprint-phone=<model>,<đời Android>,<rộng>,<cao>,<tỉ lệ điểm ảnh>,<cao vùng xem>,<RAM GB>
Có tham số này thì trang web thấy Chrome trên Android: User-Agent và client hints di động, navigator.platform, cảm ứng,
màn hình và tỉ lệ điểm ảnh của máy mẫu. Màn hình và cảm ứng dùng bộ giả lập thiết bị có sẵn của Chromium nhưng bật từ
trong lõi (không qua cổng điều khiển) và không tắt được từ ngoài.
Dùng: python port_mobile.py C:/cr/ucw/build/src   (sau port.py, port_rtc_gpu.py, port_gpu_card.py, port_webgl_image.py)"""
import re, sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
src = Path(sys.argv[1]).resolve(); edits = {}
CL = 'base::CommandLine::ForCurrentProcess()'
def text(f):
    if f not in edits: edits[f] = (src / f).read_text(encoding='utf-8')
    return edits[f]
def sub(f, a, b):
    s = text(f); n = s.count(a)
    if n != 1: sys.exit(f'{f}: đoạn neo xuất hiện {n} lần:\n{a}')
    edits[f] = s.replace(a, b)
def include(f, *headers):
    s = text(f); m = re.search(r'^#include "base/[^"]+\.h"\n', s, re.M) or re.search(r'^#include "[^"]+\.h"\n', s, re.M)
    add = ''.join(f'#include "{h}"\n' for h in headers if f'#include "{h}"' not in s)
    edits[f] = s[:m.end()] + add + s[m.end():]

S = 'components/ungoogled/ungoogled_switches'
if 'kFingerprintPhone' in text(S + '.cc'): sys.exit('đã vá sẵn')
sub(S + '.cc', 'const char kFingerprintWebGLImage[] = "fingerprint-webgl-image";\n', 'const char kFingerprintWebGLImage[] = "fingerprint-webgl-image";\nconst char kFingerprintPhone[] = "fingerprint-phone";\n')
sub(S + '.h', 'extern const char kFingerprintWebGLImage[];\n', 'extern const char kFingerprintWebGLImage[];\nCOMPONENT_EXPORT(UNGOOGLED) extern const char kFingerprintPhone[];\n')
sub('content/browser/renderer_host/render_process_host_impl.cc', '      switches::kFingerprintGpu,\n', '      switches::kFingerprintGpu,\n      switches::kFingerprintPhone,\n')

# 1. User-Agent và client hints (trình duyệt tính một lần, mọi trang, iframe, worker dùng chung)
f = 'components/embedder_support/user_agent_utils.cc'; include(f, 'base/strings/string_split.h')
sub(f, 'namespace embedder_support {\n\nnamespace {\n', f'''namespace embedder_support {{

namespace {{

// --fingerprint-phone=<model>,<android>,<width>,<height>,<dpr>,<view height>,
// <ram>: the profile presents itself as Chrome on an Android phone.
bool IsPhone() {{
  return {CL}->HasSwitch(switches::kFingerprintPhone);
}}

std::vector<std::string> PhoneFields() {{
  return base::SplitString(
      {CL}->GetSwitchValueASCII(
          switches::kFingerprintPhone),
      ",", base::TRIM_WHITESPACE, base::SPLIT_WANT_ALL);
}}
''')
sub(f, '    product.insert(0, "Headless");\n  }\n', '''    product.insert(0, "Headless");
  }

  if (IsPhone()) {
    // The reduced user agent of Chrome on Android never names the device.
    product += " Mobile";
    return BuildUserAgentFromOSAndProduct("Linux; Android 10; K", product);
  }
''')
sub(f, 'bool GetMobileBitForUAMetadata() {\n', 'bool GetMobileBitForUAMetadata() {\n  if (IsPhone()) {\n    return true;\n  }\n')
sub(f, 'std::string GetPlatformVersion() {\n', '''std::string GetPlatformVersion() {
  if (IsPhone()) {
    const std::vector<std::string> phone = PhoneFields();
    return (phone.size() > 1 && !phone[1].empty() ? phone[1] : "14") + ".0.0";
  }
''')
sub(f, 'std::string GetPlatformForUAMetadata() {\n', 'std::string GetPlatformForUAMetadata() {\n  if (IsPhone()) {\n    return "Android";\n  }\n')
sub(f, '  metadata.platform_version = GetPlatformVersion();\n  return metadata;\n', '''  metadata.platform_version = GetPlatformVersion();
  if (IsPhone()) {
    // Chrome on Android reports neither architecture nor bitness.
    const std::vector<std::string> phone = PhoneFields();
    metadata.architecture = std::string();
    metadata.bitness = std::string();
    metadata.wow64 = false;
    metadata.model = phone.empty() ? std::string() : phone[0];
  }
  return metadata;
''')

# 2. navigator.platform (tính trong tiến trình trang)
f = 'third_party/blink/renderer/core/execution_context/navigator_base.cc'; include(f, 'base/command_line.h')
sub(f, 'String GetReducedNavigatorPlatform() {\n', f'''String GetReducedNavigatorPlatform() {{
  if ({CL}->HasSwitch("fingerprint-phone")) {{
    return "Linux armv81";
  }}
''')

# 3. RAM của máy mẫu
f = 'third_party/blink/common/device_memory/approximated_device_memory.cc'; include(f, 'base/strings/string_split.h')
sub(f, '    physical_memory_mb_ = kGigabytes[seed % 3] * 1024;\n  }\n', '''    physical_memory_mb_ = kGigabytes[seed % 3] * 1024;
  }
  const std::vector<std::string> phone = base::SplitString(
      base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII(
          "fingerprint-phone"),
      ",", base::TRIM_WHITESPACE, base::SPLIT_WANT_ALL);
  unsigned phone_gigabytes = 0;
  if (phone.size() > 6 && base::StringToUint(phone[6], &phone_gigabytes) &&
      phone_gigabytes > 0) {
    physical_memory_mb_ = int64_t{phone_gigabytes} * 1024;
  }
''')

# 4. Cảm ứng, con trỏ, viewport di động: đặt ở tùy chọn trang, nên iframe khác nguồn cũng có
f = 'content/browser/web_contents/web_contents_impl.cc'
sub(f, '''  GetContentClient()->browser()->OverrideWebPreferences(
      this, *main_frame->GetSiteInstance(), &prefs);
  return prefs;
''', f'''  GetContentClient()->browser()->OverrideWebPreferences(
      this, *main_frame->GetSiteInstance(), &prefs);
  if ({CL}->HasSwitch("fingerprint-phone")) {{
    prefs.touch_event_feature_detection_enabled = true;
    prefs.pointer_events_max_touch_points = 5;
    prefs.available_pointer_types =
        static_cast<int>(blink::mojom::PointerType::kPointerCoarseType);
    prefs.primary_pointer_type = blink::mojom::PointerType::kPointerCoarseType;
    prefs.available_hover_types =
        static_cast<int>(blink::mojom::HoverType::kHoverNone);
    prefs.primary_hover_type = blink::mojom::HoverType::kHoverNone;
    prefs.viewport_enabled = true;
    prefs.viewport_meta_enabled = true;
    prefs.shrinks_viewport_contents_to_fit = true;
    prefs.viewport_style = blink::mojom::ViewportStyle::kMobile;
    prefs.main_frame_resizes_are_orientation_changes = true;
    prefs.default_minimum_page_scale_factor = 0.25f;
    prefs.default_maximum_page_scale_factor = 5.f;
  }} else if (base::CommandLine::ForCurrentProcess()->HasSwitch(
                 "fingerprint")) {{
    // A desktop profile is a PC with a mouse whatever the host has: a touch
    // screen, or a remote desktop session (which reports touch points), would
    // otherwise show through.
    prefs.touch_event_feature_detection_enabled = false;
    prefs.pointer_events_max_touch_points = 0;
    prefs.available_pointer_types =
        static_cast<int>(blink::mojom::PointerType::kPointerFineType);
    prefs.primary_pointer_type = blink::mojom::PointerType::kPointerFineType;
    prefs.available_hover_types =
        static_cast<int>(blink::mojom::HoverType::kHoverHoverType);
    prefs.primary_hover_type = blink::mojom::HoverType::kHoverHoverType;
  }}
  return prefs;
''')

# 5. Chuột thành chạm: bộ giả lập chạm của trình duyệt luôn bật, kể cả sau khi DevTools tắt nó
f = 'content/browser/renderer_host/render_widget_host_impl.cc'; include(f, 'ui/events/gesture_detection/gesture_provider_config_helper.h')
sub(f, '''    bool create_if_necessary) {
  if (auto* router = GetInputEventRouter()) {
    return static_cast<TouchEmulatorImpl*>(
        router->GetTouchEmulator(create_if_necessary));
  }
  return nullptr;
''', f'''    bool create_if_necessary) {{
  static const bool phone =
      {CL}->HasSwitch("fingerprint-phone");
  if (auto* router = GetInputEventRouter()) {{
    auto* emulator = static_cast<TouchEmulatorImpl*>(
        router->GetTouchEmulator(create_if_necessary || phone));
    if (phone && emulator && !emulator->IsEnabled()) {{
      emulator->Enable(input::TouchEmulator::Mode::kEmulatingTouchFromMouse,
                       ui::GestureProviderConfigType::GENERIC_MOBILE);
    }}
    return emulator;
  }}
  return nullptr;
''')

# 6. Màn hình, tỉ lệ điểm ảnh, hướng màn hình, vùng xem
f = 'third_party/blink/renderer/core/frame/web_frame_widget_impl.cc'
include(f, 'base/command_line.h', 'base/strings/string_number_conversions.h', 'base/strings/string_split.h')
sub(f, 'void WebFrameWidgetImpl::EnableDeviceEmulation(\n', f'''// The phone named by --fingerprint-phone, as device emulation parameters.
static std::optional<DeviceEmulationParams> FingerprintPhoneParams() {{
  const std::vector<std::string> phone = base::SplitString(
      {CL}->GetSwitchValueASCII(
          "fingerprint-phone"),
      ",", base::TRIM_WHITESPACE, base::SPLIT_WANT_ALL);
  int width = 0;
  int height = 0;
  int view_height = 0;
  double scale_factor = 0;
  if (phone.size() < 6 || !base::StringToInt(phone[2], &width) ||
      !base::StringToInt(phone[3], &height) ||
      !base::StringToDouble(phone[4], &scale_factor) ||
      !base::StringToInt(phone[5], &view_height) || width <= 0 ||
      height <= 0 || view_height <= 0 || scale_factor <= 0) {{
    return std::nullopt;
  }}
  DeviceEmulationParams params;
  params.screen_type = mojom::EmulatedScreenType::kMobile;
  params.screen_size = gfx::Size(width, height);
  params.view_size = gfx::Size(width, view_height);
  params.device_scale_factor = static_cast<float>(scale_factor);
  params.scale = 1;
  params.screen_orientation_type =
      display::mojom::ScreenOrientation::kPortraitPrimary;
  params.screen_orientation_angle = 0;
  params.force_android_overlay_scrollbar = true;
  params.force_viewport_meta = true;
  params.force_text_size_adjust = true;
  return params;
}}

void WebFrameWidgetImpl::EnableDeviceEmulation(
''')
sub(f, '  device_emulator_->ChangeEmulationParams(parameters, cache_behavior);\n', '''  // A phone profile keeps its own screen whatever a DevTools client asks for.
  const std::optional<DeviceEmulationParams> phone = FingerprintPhoneParams();
  device_emulator_->ChangeEmulationParams(phone ? *phone : parameters,
                                          cache_behavior);
''')
sub(f, 'void WebFrameWidgetImpl::DisableDeviceEmulation() {\n', '''void WebFrameWidgetImpl::DisableDeviceEmulation() {
  if (ForMainFrame() && FingerprintPhoneParams()) {
    return;
  }
''')
# Bật giả lập màn hình ngay khi khung chính có tài liệu: lúc gắn khung (trang mới, cửa sổ mới) và lúc nạp trang (sau khi đổi tiến trình)
f = 'third_party/blink/renderer/core/exported/web_view_impl.cc'
sub(f, '''      local_frame->View()->InitializeRootScroller();
    }
  }
}

void WebViewImpl::DidAttachRemoteMainFrame(''', '''      local_frame->View()->InitializeRootScroller();
    }
  }

  if (does_composite_) {
    EnablePhoneScreen(this);
  }
}

void WebViewImpl::DidAttachRemoteMainFrame(''')
sub(f, '''void WebViewImpl::DidAttachLocalMainFrame() {
''', '''// A phone profile (--fingerprint-phone) shows every page the phone's screen:
// device emulation goes on as soon as the main frame has a document with a
// window, before any script of the page can run. During a frame swap the
// document is not there yet (resizing then would crash); DidCommitLoad comes
// right after and turns it on.
static void EnablePhoneScreen(WebViewImpl* view) {
  if (!base::CommandLine::ForCurrentProcess()->HasSwitch("fingerprint-phone")) {
    return;
  }
  WebLocalFrameImpl* main_frame = view->MainFrameImpl();
  if (!main_frame || !main_frame->FrameWidgetImpl() || !main_frame->GetFrame()) {
    return;
  }
  Document* document = main_frame->GetFrame()->GetDocument();
  if (!document || !document->domWindow()) {
    return;
  }
  view->EnableDeviceEmulation(DeviceEmulationParams());
}

void WebViewImpl::DidAttachLocalMainFrame() {
''')
sub(f, '''void WebViewImpl::DidCommitLoad(bool is_new_navigation,
                                bool is_navigation_within_page) {
  if (!is_navigation_within_page) {
''', '''void WebViewImpl::DidCommitLoad(bool is_new_navigation,
                                bool is_navigation_within_page) {
  if (!is_navigation_within_page && does_composite_) {
    EnablePhoneScreen(this);
  }
  if (!is_navigation_within_page) {
''')

# Không dàn trang lại ngay lúc bật giả lập: lúc đó khung có thể đang được đổi tiến trình, dàn trang là sập
f = 'third_party/blink/renderer/core/inspector/dev_tools_emulator.cc'
sub(f, '''#include <algorithm>

#include "third_party/blink/public/mojom/widget/device_emulation_params.mojom-blink.h"
''', '''#include <algorithm>

#include "base/command_line.h"
#include "third_party/blink/public/mojom/widget/device_emulation_params.mojom-blink.h"
''')
sub(f, '''void DevToolsEmulator::UpdateLifecycleAfterEmulationProfileChange() {
''', '''void DevToolsEmulator::UpdateLifecycleAfterEmulationProfileChange() {
  // A phone profile (--fingerprint-phone) turns emulation on while the main
  // frame is being attached, possibly in the middle of a frame swap, when a
  // layout would crash. Nothing has been laid out yet, so nothing needs fixing.
  if (base::CommandLine::ForCurrentProcess()->HasSwitch("fingerprint-phone")) {
    return;
  }
''')

# Khung con khác nguồn (iframe chạy tiến trình riêng): nhận màn hình điện thoại ngay từ đầu, không chờ khung cha truyền xuống
f = 'content/browser/renderer_host/cross_process_frame_connector.cc'
sub(f, '#include "base/functional/bind.h"\n', '#include "base/command_line.h"\n#include "base/strings/string_number_conversions.h"\n#include "base/strings/string_split.h"\n#include "base/functional/bind.h"\n')
sub(f, 'namespace content {\n\nCrossProcessFrameConnector::CrossProcessFrameConnector(', 'namespace content {\n\n// A phone profile (--fingerprint-phone) gives an out-of-process iframe the\n// phone\'s screen from its first moment. Without this the iframe starts with\n// the real screen and only later receives the emulated one from its parent, so\n// a script in it could read the real screen first.\nstatic display::ScreenInfos PhoneScreenInfosForConnector(\n    const display::ScreenInfos& screen_infos) {\n  const std::vector<std::string> phone = base::SplitString(\n      base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII(\n          "fingerprint-phone"),\n      ",", base::TRIM_WHITESPACE, base::SPLIT_WANT_ALL);\n  int width = 0;\n  int height = 0;\n  double scale_factor = 0;\n  if (phone.size() < 5 || screen_infos.screen_infos.empty() ||\n      !base::StringToInt(phone[2], &width) ||\n      !base::StringToInt(phone[3], &height) ||\n      !base::StringToDouble(phone[4], &scale_factor) || width <= 0 ||\n      height <= 0 || scale_factor <= 0) {\n    return screen_infos;\n  }\n  display::ScreenInfos result = screen_infos;\n  display::ScreenInfo& screen = result.mutable_current();\n  screen.rect = gfx::Rect(width, height);\n  screen.available_rect = gfx::Rect(width, height);\n  screen.device_scale_factor = static_cast<float>(scale_factor);\n  screen.orientation_type = display::mojom::ScreenOrientation::kPortraitPrimary;\n  screen.orientation_angle = 0;\n  return result;\n}\n\nCrossProcessFrameConnector::CrossProcessFrameConnector(')
sub(f, '  screen_infos_ = current_child_frame_host()\n                      ->GetOutermostMainFrameOrEmbedder()\n                      ->GetRenderWidgetHost()\n                      ->GetScreenInfos();\n', '  screen_infos_ =\n      PhoneScreenInfosForConnector(current_child_frame_host()\n                                       ->GetOutermostMainFrameOrEmbedder()\n                                       ->GetRenderWidgetHost()\n                                       ->GetScreenInfos());\n')
f = 'content/browser/renderer_host/render_widget_host_view_child_frame.cc'
sub(f, '#include "base/check.h"\n', '#include "base/check.h"\n#include "base/command_line.h"\n#include "base/strings/string_number_conversions.h"\n#include "base/strings/string_split.h"\n')
sub(f, 'RenderWidgetHostViewChildFrame::RenderWidgetHostViewChildFrame(\n    RenderWidgetHost* widget_host,\n    const display::ScreenInfos& parent_screen_infos)\n', '// A phone profile (--fingerprint-phone) gives an out-of-process iframe the\n// phone\'s screen from its first moment. Without this the iframe starts with\n// the real screen and only later receives the emulated one from its parent, so\n// a script in it could read the real screen first.\nstatic display::ScreenInfos PhoneScreenInfosForChildView(\n    const display::ScreenInfos& screen_infos) {\n  const std::vector<std::string> phone = base::SplitString(\n      base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII(\n          "fingerprint-phone"),\n      ",", base::TRIM_WHITESPACE, base::SPLIT_WANT_ALL);\n  int width = 0;\n  int height = 0;\n  double scale_factor = 0;\n  if (phone.size() < 5 || screen_infos.screen_infos.empty() ||\n      !base::StringToInt(phone[2], &width) ||\n      !base::StringToInt(phone[3], &height) ||\n      !base::StringToDouble(phone[4], &scale_factor) || width <= 0 ||\n      height <= 0 || scale_factor <= 0) {\n    return screen_infos;\n  }\n  display::ScreenInfos result = screen_infos;\n  display::ScreenInfo& screen = result.mutable_current();\n  screen.rect = gfx::Rect(width, height);\n  screen.available_rect = gfx::Rect(width, height);\n  screen.device_scale_factor = static_cast<float>(scale_factor);\n  screen.orientation_type = display::mojom::ScreenOrientation::kPortraitPrimary;\n  screen.orientation_angle = 0;\n  return result;\n}\n\nRenderWidgetHostViewChildFrame::RenderWidgetHostViewChildFrame(\n    RenderWidgetHost* widget_host,\n    const display::ScreenInfos& parent_screen_infos)\n')
sub(f, '  screen_infos_ = parent_screen_infos;\n', '  screen_infos_ = PhoneScreenInfosForChildView(parent_screen_infos);\n')

# Công cụ tự động bấm chuột: chuột đã thành chạm nên không chờ hồi đáp kiểu chuột nữa (không có bản vá này lệnh click treo mãi)
f = 'content/browser/devtools/protocol/input_handler.cc'
sub(f, '                    InputEventSource source) override {\n    input_queued_ = true;\n  }\n', '                    InputEventSource source) override {\n    // A phone profile (--fingerprint-phone) turns mouse input into touch. The\n    // touch and gesture events that come out of an injected mouse event are\n    // never acknowledged as mouse events, so waiting on them would leave\n    // Input.dispatchMouseEvent without an answer.\n    if (!blink::WebInputEvent::IsMouseEventType(event.GetType()) &&\n        !blink::WebInputEvent::IsKeyboardEventType(event.GetType()) &&\n        event.GetType() != blink::WebInputEvent::Type::kMouseWheel &&\n        base::CommandLine::ForCurrentProcess()->HasSwitch(\n            "fingerprint-phone")) {\n      return;\n    }\n    input_queued_ = true;\n  }\n')
sub(f, '#include "base/check.h"\n', '#include "base/command_line.h"\n#include "base/check.h"\n')

# 7. Loại mạng: điện thoại báo wifi
f = 'third_party/blink/renderer/modules/netinfo/network_information.cc'; include(f, 'base/command_line.h')
sub(f, 'V8ConnectionType NetworkInformation::type() const {\n', f'''V8ConnectionType NetworkInformation::type() const {{
  if ({CL}->HasSwitch("fingerprint-phone")) {{
    return V8ConnectionType(V8ConnectionType::Enum::kWifi);
  }}
''')

for f, s in edits.items(): (src / f).write_text(s, encoding='utf-8', newline='\n')
print('XONG', len(edits), 'file')
