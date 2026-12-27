"""Hồ sơ điện thoại: tên hãng và tên GPU của máy mẫu (trường 8 và 9 của --fingerprint-phone) cho WebGL và WebGPU.
Chỉ đổi tên; giới hạn và ảnh vẽ ra vẫn của card thật, nên trang soi kỹ vẫn thấy lệch (docs/PLAN.md mục 13.2).
Dùng: python port_mobile_gl.py C:/cr/ucw/build/src   (sau port_mobile.py)"""
import sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
f = Path(sys.argv[1]).resolve() / 'third_party/blink/renderer/modules/webgl/webgl_fingerprint.cc'; s = f.read_text(encoding='utf-8')
if 'PhoneGpu' in s: sys.exit('đã vá sẵn')
def sub(a, b):
    global s
    if s.count(a) != 1: sys.exit(f'đoạn neo xuất hiện {s.count(a)} lần:\n{a}')
    s = s.replace(a, b)
sub('''std::string ActiveRenderer(const WebGLConfig& config) {
''', '''// Vendor and renderer of the phone named by --fingerprint-phone (fields 8 and
// 9); empty for a desktop profile.
const std::pair<std::string, std::string>& PhoneGpu() {
  static const base::NoDestructor<std::pair<std::string, std::string>> gpu(
      []() -> std::pair<std::string, std::string> {
        const std::vector<std::string> phone = base::SplitString(
            base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII(
                "fingerprint-phone"),
            ",", base::TRIM_WHITESPACE, base::SPLIT_WANT_ALL);
        if (phone.size() < 9 || phone[8].empty()) {
          return {};
        }
        return {phone[7], phone[8]};
      }());
  return *gpu;
}

std::string ActiveRenderer(const WebGLConfig& config) {
''')
sub('''  if (pname == kUnmaskedRendererWebgl) {
    *out = WebGLAny(script_state, String::FromUtf8(ActiveRenderer(*config)));
    return true;
  }
''', '''  if (!PhoneGpu().second.empty() &&
      (pname == kUnmaskedVendorWebgl || pname == kUnmaskedRendererWebgl)) {
    *out = WebGLAny(script_state,
                    String::FromUtf8(pname == kUnmaskedVendorWebgl
                                         ? PhoneGpu().first
                                         : PhoneGpu().second));
    return true;
  }
  if (pname == kUnmaskedRendererWebgl) {
    *out = WebGLAny(script_state, String::FromUtf8(ActiveRenderer(*config)));
    return true;
  }
''')
sub('''  const std::optional<Card>& card = GetCard();
  if (card && ConfigForCard(*card) == config) {
    out->vendor = String::FromUtf8(card->vendor);
''', '''  if (const std::string& renderer = PhoneGpu().second; !renderer.empty()) {
    // Names as in third_party/dawn/src/dawn/gpu_info.json. Chrome on Android
    // reports neither device nor description.
    const bool adreno = renderer.find("Adreno") != std::string::npos;
    *out = {adreno ? "qualcomm" : "arm",
            !adreno ? "valhall"
            : renderer.find(") 7") != std::string::npos ? "adreno-7xx"
                                                        : "adreno-6xx",
            g_empty_string, g_empty_string, 4, 128};
    return true;
  }
  const std::optional<Card>& card = GetCard();
  if (card && ConfigForCard(*card) == config) {
    out->vendor = String::FromUtf8(card->vendor);
''')
f.write_text(s, encoding='utf-8', newline='\n'); print('đã vá webgl_fingerprint.cc')
