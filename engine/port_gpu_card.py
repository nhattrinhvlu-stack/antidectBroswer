"""Cho app chọn card đồ họa. Chạy SAU port_rtc_gpu.py: python port_gpu_card.py <src>
--fingerprint-gpu=<hãng>,<mã PCI hex>,<kiến trúc WebGPU>,<subgroup nhỏ nhất>,<lớn nhất>,<tên driver báo>
Thông số WebGL trên Direct3D 11 giống nhau trong cùng hãng, nên dùng lại bộ thông số có sẵn của hãng đó và chỉ đổi tên, mã card.
Không có tham số hoặc sai dạng: chọn theo seed như cũ. Danh sách card nằm ở src/core/gpus.ts, thêm card không phải build lại."""
import sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
src = Path(sys.argv[1]).resolve(); edits = {}
def sub(f, a, b):
    if f not in edits: edits[f] = (src / f).read_text(encoding='utf-8')
    n = edits[f].count(a)
    if n != 1: sys.exit(f'{f}: đoạn neo xuất hiện {n} lần:\n{a}')
    edits[f] = edits[f].replace(a, b)
S = 'components/ungoogled/ungoogled_switches'
sub(S + '.cc', 'const char kFingerprintWebRtc[] = "fingerprint-webrtc";\n', 'const char kFingerprintWebRtc[] = "fingerprint-webrtc";\nconst char kFingerprintGpu[] = "fingerprint-gpu";\n')
sub(S + '.h', 'extern const char kFingerprintWebRtc[];\n', 'extern const char kFingerprintWebRtc[];\nCOMPONENT_EXPORT(UNGOOGLED) extern const char kFingerprintGpu[];\n')
sub('content/browser/renderer_host/render_process_host_impl.cc', '      switches::kFingerprintWebRtc,\n', '      switches::kFingerprintWebRtc,\n      switches::kFingerprintGpu,\n')
W = 'third_party/blink/renderer/modules/webgl/webgl_fingerprint.cc'
sub(W, '#include <array>\n', '#include <array>\n#include <optional>\n')
sub(W, '#include "base/strings/string_number_conversions.h"\n', '#include "base/no_destructor.h"\n#include "base/strings/string_number_conversions.h"\n#include "base/strings/string_split.h"\n#include "base/strings/stringprintf.h"\n')
sub(W, '''// Returns the active per-device config, or nullptr when WebGL spoofing is off
''', '''// The card named by --fingerprint-gpu.
struct Card {
  std::string vendor;
  uint32_t id = 0;
  std::string architecture;
  uint32_t subgroup_min_size = 0;
  uint32_t subgroup_max_size = 0;
  std::string name;
};

std::optional<Card> ParseCard() {
  const std::vector<std::string> parts = base::SplitString(
      base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII(
          switches::kFingerprintGpu),
      ",", base::TRIM_WHITESPACE, base::SPLIT_WANT_ALL);
  Card card;
  if (parts.size() != 6 || !base::HexStringToUInt(parts[1], &card.id) ||
      !base::StringToUint(parts[3], &card.subgroup_min_size) ||
      !base::StringToUint(parts[4], &card.subgroup_max_size) ||
      parts[5].empty() ||
      (parts[0] != "nvidia" && parts[0] != "intel" && parts[0] != "amd")) {
    return std::nullopt;
  }
  card.vendor = parts[0];
  card.architecture = parts[2];
  card.name = parts[5];
  return card;
}

const std::optional<Card>& GetCard() {
  static const base::NoDestructor<std::optional<Card>> card(ParseCard());
  return *card;
}

std::string RendererOf(const WebGLConfig& config) {
  for (const auto& e : config.gl1.str) {
    if (e.pname == 0x9246) {
      return e.value;
    }
  }
  return std::string();
}

// Under Direct3D 11 the limits depend on the vendor (and, for Intel, on the
// generation), not on the model, so a card reuses its vendor's config.
const WebGLConfig* ConfigForCard(const Card& card) {
  const std::string_view wanted =
      card.vendor == "nvidia"        ? "(NVIDIA, "
      : card.vendor == "amd"         ? "(AMD, "
      : card.architecture == "gen-9" ? "(0x00003EA0)"
                                     : "(0x00009A49)";
  for (const WebGLConfig& config : kWindowsWebGLConfigs) {
    if (RendererOf(config).find(wanted) != std::string::npos) {
      return &config;
    }
  }
  return nullptr;
}

// Returns the active per-device config, or nullptr when WebGL spoofing is off
''')
sub(W, '''  if (platform == "windows") {
''', '''  if (platform == "windows") {
    if (GetCard()) {
      if (const WebGLConfig* config = ConfigForCard(*GetCard())) {
        return config;
      }
    }
''')
sub(W, '''  const WebGLParamSet& params = ActiveParamSet(*config, is_webgl2);

  for (const auto& e : params.i32) {
    if (e.pname == pname) {
      *out = WebGLAny(''', '''  if (pname == kUnmaskedRendererWebgl) {
    *out = WebGLAny(script_state, String::FromUtf8(ActiveRenderer(*config)));
    return true;
  }
  const WebGLParamSet& params = ActiveParamSet(*config, is_webgl2);

  for (const auto& e : params.i32) {
    if (e.pname == pname) {
      *out = WebGLAny(''')
sub(W, '// Full lookup over the active config\'s parameter set (includes UNMASKED_*).\n', '''std::string ActiveRenderer(const WebGLConfig& config) {
  const std::optional<Card>& card = GetCard();
  if (!card || ConfigForCard(*card) != &config) {
    return RendererOf(config);
  }
  const char* vendor = card->vendor == "nvidia" ? "NVIDIA"
                       : card->vendor == "amd"  ? "AMD"
                                                : "Intel";
  return base::StringPrintf(
      "ANGLE (%s, %s (0x%08X) Direct3D11 vs_5_0 ps_5_0, D3D11)", vendor,
      card->name.c_str(), card->id);
}

// Full lookup over the active config's parameter set (includes UNMASKED_*).
''')
sub(W, '''  std::string renderer;
  for (const auto& e : config->gl1.str) {
    if (e.pname == kUnmaskedRendererWebgl) {
      renderer = e.value;
    }
  }
''', '''  const std::optional<Card>& card = GetCard();
  if (card && ConfigForCard(*card) == config) {
    out->vendor = String::FromUtf8(card->vendor);
    out->architecture = String::FromUtf8(card->architecture);
    out->device = Format("0x{:04x}", card->id);
    out->description = String::FromUtf8(card->name);
    out->subgroup_min_size = card->subgroup_min_size;
    out->subgroup_max_size = card->subgroup_max_size;
    return true;
  }
  const std::string renderer = RendererOf(*config);
''')
sub(W, '''    // Dawn has no entry for 0x1638, so Chrome reports an empty architecture.
    out->vendor = "amd";
    out->architecture = "";
''', '''    out->vendor = "amd";
    out->architecture = id == 0x1638 ? "gcn-5" : "";
''')
for f, s in edits.items(): (src / f).write_text(s, encoding='utf-8', newline='\n')
print('Đã sửa', len(edits), 'file')
