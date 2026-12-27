"""Đưa phần fingerprint vào cây mã Chromium đã áp bản vá ungoogled. Dùng: python port.py <src> <thư mục patches148>
Mỗi thay đổi neo vào một đoạn mã duy nhất; mã nguồn đổi khác thì dừng ngay, không áp sai chỗ."""
import re, subprocess, sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
src, old = Path(sys.argv[1]).resolve(), Path(sys.argv[2])
CL = 'base::CommandLine::ForCurrentProcess()'
INC = '#include "base/command_line.h"\n#include "components/ungoogled/ungoogled_switches.h"\n'
edits = {}
def text(f):
    if f not in edits: edits[f] = (src / f).read_text(encoding='utf-8')
    return edits[f]
def sub(f, a, b):
    s = text(f); n = s.count(a)
    if n != 1: sys.exit(f'{f}: đoạn neo xuất hiện {n} lần:\n{a}')
    edits[f] = s.replace(a, b)
def include(f):
    s = text(f); m = re.search(r'^#include "[^"]+\.h"\n', s, re.M); add = ''.join(l + '\n' for l in INC.splitlines() if l not in s)
    edits[f] = s[:m.end()] + add + s[m.end():]

S = 'components/ungoogled/ungoogled_switches'
sub(S + '.cc', '}  // namespace switches', '''const char kFingerprint[] = "fingerprint";
const char kFingerprintBrand[] = "fingerprint-brand";
const char kFingerprintPlatform[] = "fingerprint-platform";
const char kDisableSpoofing[] = "disable-spoofing";
const char kFingerprintHardwareConcurrency[] = "fingerprint-hardware-concurrency";
const char kFingerprintTimezone[] = "timezone";

}  // namespace switches''')
names = ['kFingerprint', 'kFingerprintBrand', 'kFingerprintPlatform', 'kDisableSpoofing', 'kFingerprintHardwareConcurrency', 'kFingerprintTimezone']
sub(S + '.h', 'extern const char kFingerprintingCanvasImageDataNoise[];\n', 'extern const char kFingerprintingCanvasImageDataNoise[];\n' + ''.join(f'COMPONENT_EXPORT(UNGOOGLED) extern const char {n}[];\n' for n in names))
sub('content/browser/renderer_host/render_process_host_impl.cc', '      switches::kFingerprintingCanvasImageDataNoise,\n', '      switches::kFingerprintingCanvasImageDataNoise,\n' + ''.join(f'      switches::{n},\n' for n in names))

# Số nhân, RAM, webdriver
f = 'third_party/blink/renderer/core/frame/navigator_concurrent_hardware.cc'; include(f)
sub(f, '#include "base/system/sys_info.h"\n', '#include "base/strings/string_number_conversions.h"\n#include "base/system/sys_info.h"\n')
sub(f, 'hardwareConcurrency() const {\n', f'''hardwareConcurrency() const {{
  unsigned cores = 0;
  if (base::StringToUint({CL}->GetSwitchValueASCII(
                             switches::kFingerprintHardwareConcurrency),
                         &cores) &&
      cores > 0) {{
    return cores;
  }}
''')
# RAM: sửa ở nguồn chung, để JavaScript và header Device-Memory luôn khớp nhau
f = 'third_party/blink/common/device_memory/approximated_device_memory.cc'
sub(f, '#include "base/check_op.h"\n', '#include "base/check_op.h"\n#include "base/command_line.h"\n')
sub(f, '#include "base/system/sys_info.h"\n', '#include "base/strings/string_number_conversions.h"\n#include "base/system/sys_info.h"\n')
sub(f, 'AmountOfTotalPhysicalMemory().InMiB();\n', '''AmountOfTotalPhysicalMemory().InMiB();
  unsigned seed = 0;
  if (base::StringToUint(base::CommandLine::ForCurrentProcess()
                             ->GetSwitchValueASCII("fingerprint"),
                         &seed)) {
    static constexpr int64_t kGigabytes[] = {8, 16, 32};
    physical_memory_mb_ = kGigabytes[seed % 3] * 1024;
  }
''')
sub('third_party/blink/renderer/core/frame/navigator.cc', '  if (RuntimeEnabledFeatures::AutomationControlledEnabled())\n    return true;\n\n', '')

# Tên trình duyệt: số phiên bản là số thật của lõi
f = 'components/embedder_support/user_agent_utils.cc'; include(f)
m = re.search(r'(  std::optional<std::string> brand;\n)(#if !BUILDFLAG\(CHROMIUM_BRANDING\)\n  brand = version_info::GetProductName\(\);\n#endif\n)', text(f))
if not m: sys.exit(f + ': không thấy chỗ đặt tên trình duyệt')
sub(f, m[0], m[0] + f'''  if (base::EqualsCaseInsensitiveASCII(
          {CL}->GetSwitchValueASCII(
              switches::kFingerprintBrand),
          "chrome")) {{
    brand = "Google Chrome";
  }}
''')
if 'base/strings/string_util.h' not in text(f): sub(f, '#include "base/command_line.h"\n', '#include "base/command_line.h"\n#include "base/strings/string_util.h"\n')

# Múi giờ
f = 'third_party/blink/renderer/core/timezone/timezone_controller.cc'; include(f)
sub(f, 'String GetCurrentTimezoneId() {\n', f'''// Múi giờ do --timezone đặt; rỗng nếu không dùng.
String FixedTimezone() {{
  return String::FromUtf8({CL}->GetSwitchValueASCII(
      ::switches::kFingerprintTimezone));
}}

String GetCurrentTimezoneId() {{
  if (const String fixed = FixedTimezone(); !fixed.empty()) {{
    return fixed;
  }}
''')
sub(f, '    host_timezone_id_ = GetCurrentTimezoneId();\n  }\n}\n', '''    host_timezone_id_ = GetCurrentTimezoneId();
  }
  if (const String fixed = FixedTimezone(); !fixed.empty()) {
    SetIcuTimeZoneAndNotifyV8(fixed);
  }
}
''')
sub(f, 'SetIcuTimeZoneAndNotifyV8(const String& timezone_id) {\n  DCHECK(!timezone_id.empty());\n', '''SetIcuTimeZoneAndNotifyV8(const String& requested_id) {
  const String fixed = FixedTimezone();
  const String& timezone_id = fixed.empty() ? requested_id : fixed;
  DCHECK(!timezone_id.empty());
''')
# Các chỗ bản vá 148 không còn khớp ở 159
sub('v8/src/inspector/v8-runtime-agent-impl.cc', '  const String16 contextName = context->humanReadableName();\n  if (!m_enabled) return;\n', '  const String16 contextName = context->humanReadableName();\n  if (!m_enabled || !enabled()) return;\n')
f = 'components/embedder_support/BUILD.gn'; s = text(f); i = s.index('  deps = [\n', s.index('static_library("user_agent")')) + 11
edits[f] = s[:i] + '    "//components/ungoogled:ungoogled_switches",\n' + s[i:]
for f, s in edits.items(): (src / f).write_text(s, encoding='utf-8', newline='\n')

# Thông số WebGL và phần ẩn CDP: dùng nguyên bản vá BSD của fingerprint-chromium
sub_gn = src / 'components/ungoogled/BUILD.gn'; g = sub_gn.read_text(encoding='utf-8'); a = '"ungoogled_switches.h",'; assert g.count(a) == 1
sub_gn.write_text(g.replace(a, '"webgl_config_data.h",\n    ' + a), encoding='utf-8', newline='\n')
patch = src / 'third_party/git/usr/bin/patch.exe'; bad = 0
for name, skip in (('001-disable-runtime.enable', None), ('011-gpu-info', 'components/ungoogled/BUILD.gn'), ('020-webgl-getparameter-timing', None)):
    t = (old / f'{name}.patch').read_bytes().replace(b'\r\n', b'\n').decode('utf-8')
    if name.startswith('001'): t = re.sub(r'(?ms)^@@ -1056,27 .*?(?=^@@ )', '', t)  # đã sửa bằng sub() ở trên
    parts = [p for p in re.split(r'(?=^diff --git )', t, flags=re.M) if p.strip() and not (skip and skip in p.split('\n', 1)[0])]
    r = subprocess.run([str(patch), '-p1', '--no-backup-if-mismatch', '--forward', '-d', str(src)], input=''.join(parts).encode(), capture_output=True)
    print(name, r.returncode, r.stdout.decode(errors='replace')[-900:]); bad += r.returncode != 0
print('XONG' if not bad else f'CÒN {bad} BẢN VÁ LỖI'); sys.exit(bad)
