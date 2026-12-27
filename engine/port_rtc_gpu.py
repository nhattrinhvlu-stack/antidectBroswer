"""WebRTC và WebGPU cho lõi tự build. Chạy SAU port.py: python port_rtc_gpu.py <src>
Mỗi thay đổi neo vào một đoạn mã duy nhất; mã nguồn đổi khác (hoặc đã áp rồi) thì dừng ngay, không ghi gì.

--fingerprint-webrtc=direct   không proxy: WebRTC chạy y như Chrome.
--fingerprint-webrtc=<IPv4>   có proxy: không gói UDP nào ra khỏi máy; câu trả lời STUN được tạo tại chỗ với IP của proxy.
--fingerprint-webrtc=proxy    có proxy nhưng chưa biết IPv4: như trên, không có ứng viên srflx.
Không có tham số: giữ mặc định của ungoogled (không có ứng viên nào), nên quên truyền cũng không lộ IP.
WebGPU khai cùng card với WebGL; chỉ đổi tên, việc vẽ vẫn do card thật làm."""
import sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
src = Path(sys.argv[1]).resolve()
edits = {}
def text(f):
    if f not in edits: edits[f] = (src / f).read_text(encoding='utf-8')
    return edits[f]
def sub(f, a, b):
    n = text(f).count(a)
    if n != 1: sys.exit(f'{f}: đoạn neo xuất hiện {n} lần:\n{a}')
    edits[f] = edits[f].replace(a, b)

S = 'components/ungoogled/ungoogled_switches'
sub(S + '.cc', 'const char kFingerprintTimezone[] = "timezone";\n', 'const char kFingerprintTimezone[] = "timezone";\nconst char kFingerprintWebRtc[] = "fingerprint-webrtc";\n')
sub(S + '.h', 'extern const char kFingerprintTimezone[];\n', 'extern const char kFingerprintTimezone[];\nCOMPONENT_EXPORT(UNGOOGLED) extern const char kFingerprintWebRtc[];\n')
sub('content/browser/renderer_host/render_process_host_impl.cc', '      switches::kFingerprintTimezone,\n', '      switches::kFingerprintTimezone,\n      switches::kFingerprintWebRtc,\n')

P = 'third_party/blink/renderer/platform/p2p/'
# Hàm dùng chung
(new := {})[P + 'webrtc_fingerprint.h'] = '''// WebRTC behaviour selected by --fingerprint-webrtc.
#ifndef THIRD_PARTY_BLINK_RENDERER_PLATFORM_P2P_WEBRTC_FINGERPRINT_H_
#define THIRD_PARTY_BLINK_RENDERER_PLATFORM_P2P_WEBRTC_FINGERPRINT_H_

#include <string>

#include "base/command_line.h"
#include "components/ungoogled/ungoogled_switches.h"

namespace blink {

inline std::string WebRtcFingerprintMode() {
  return base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII(
      ::switches::kFingerprintWebRtc);
}

// True when a proxy is in use: UDP must never leave this machine.
inline bool WebRtcUdpIsContained() {
  const std::string mode = WebRtcFingerprintMode();
  return !mode.empty() && mode != "direct";
}

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_PLATFORM_P2P_WEBRTC_FINGERPRINT_H_
'''
INC = '#include "third_party/blink/renderer/platform/p2p/webrtc_fingerprint.h"\n'
sub('third_party/blink/renderer/platform/BUILD.gn', '    "p2p/socket_dispatcher.h",\n', '    "p2p/socket_dispatcher.h",\n    "p2p/webrtc_fingerprint.h",\n')

# Chính sách: có tham số thì liệt kê ứng viên như Chrome
f = 'third_party/blink/renderer/modules/peerconnection/peer_connection_dependency_factory.cc'
a = '#include "third_party/blink/renderer/platform/p2p/socket_dispatcher.h"\n'; sub(f, a, a + INC)
sub(f, '      DVLOG(1) << "Active WebRtcIPHandlingPolicy: "\n', '''      if (!WebRtcFingerprintMode().empty()) {
        webrtc_ip_handling_policy =
            mojom::blink::WebRtcIpHandlingPolicy::kDefault;
        allow_mdns_obfuscation = true;
      }
      DVLOG(1) << "Active WebRtcIPHandlingPolicy: "
''')

# Cấp quyền mic/camera cũng không được lộ địa chỉ mạng thật khi dùng proxy
f = P + 'filtering_network_manager.cc'
a = '#include "third_party/blink/renderer/platform/p2p/ipc_network_manager.h"\n'; sub(f, a, a + INC)
sub(f, '  if (granted)\n', '  if (granted && !WebRtcUdpIsContained())\n')

sub(f, '    started_permission_check_ = true;\n    set_enumeration_permission(ENUMERATION_ALLOWED);\n', '''    started_permission_check_ = true;
    set_enumeration_permission(WebRtcUdpIsContained() ? ENUMERATION_BLOCKED
                                                      : ENUMERATION_ALLOWED);
''')

# ungoogled tắt mDNS, nên WebRTC sẽ khai thẳng địa chỉ thật của máy. Tạo tên .local ngay trong tiến trình trang:
# trang web thấy như Chrome, hai đầu trong cùng trang vẫn nối được, và không có gói mDNS nào ra mạng LAN.
M = P + 'mdns_responder_adapter'
sub(M + '.h', '  ~MdnsResponderAdapter() override;\n', '''  ~MdnsResponderAdapter() override;

  // Address behind a ".local" name created in this process, if any.
  static std::optional<net::IPAddress> ResolveLocalName(
      const std::string& name);
  // Whether |address| belongs to this machine and was given such a name.
  static bool IsNamedLocalAddress(const net::IPAddress& address);
''')
sub(M + '.h', '  mojo::SharedRemote<network::mojom::blink::MdnsResponder>\n      shared_remote_client_;\n', '''  mojo::SharedRemote<network::mojom::blink::MdnsResponder>
      shared_remote_client_;
  // Names created by this adapter; only used when mDNS is not compiled in.
  std::map<webrtc::IPAddress, std::string> names_;
''')
i = text(M + '.h').index('#include "'); edits[M + '.h'] = text(M + '.h')[:i] + '#include <map>\n#include <optional>\n#include <string>\n\n#include "net/base/ip_address.h"\n#include "third_party/webrtc/rtc_base/ip_address.h"\n' + text(M + '.h')[i:]
sub(M + '.cc', '#include "components/webrtc/net_address_utils.h"\n', '''#include "base/no_destructor.h"
#include "base/synchronization/lock.h"
#include "base/task/single_thread_task_runner.h"
#include "base/uuid.h"
#include "components/webrtc/net_address_utils.h"
''')
sub(M + '.cc', '#include "net/base/ip_endpoint.h"\n', '#include "net/base/ip_endpoint.h"\n#include "net/net_buildflags.h"\n')
sub(M + '.cc', '}  // namespace\n\nMdnsResponderAdapter::MdnsResponderAdapter(MojoBindingContext& context) {\n', '''struct LocalNames {
  base::Lock lock;
  std::map<std::string, net::IPAddress> addresses;
};

LocalNames& GetLocalNames() {
  static base::NoDestructor<LocalNames> names;
  return *names;
}

}  // namespace

// static
std::optional<net::IPAddress> MdnsResponderAdapter::ResolveLocalName(
    const std::string& name) {
  LocalNames& local = GetLocalNames();
  base::AutoLock hold(local.lock);
  auto it = local.addresses.find(name);
  if (it == local.addresses.end()) {
    return std::nullopt;
  }
  return it->second;
}

// static
bool MdnsResponderAdapter::IsNamedLocalAddress(const net::IPAddress& address) {
  LocalNames& local = GetLocalNames();
  base::AutoLock hold(local.lock);
  for (const auto& [name, own] : local.addresses) {
    if (own == address) {
      return true;
    }
  }
  return false;
}

MdnsResponderAdapter::MdnsResponderAdapter(MojoBindingContext& context) {
  if (!BUILDFLAG(ENABLE_MDNS)) {
    return;
  }
''')
sub(M + '.cc', 'MdnsResponderAdapter::~MdnsResponderAdapter() = default;\n', '''MdnsResponderAdapter::~MdnsResponderAdapter() {
  LocalNames& local = GetLocalNames();
  base::AutoLock hold(local.lock);
  for (const auto& [address, name] : names_) {
    local.addresses.erase(name);
  }
}
''')
sub(M + '.cc', '                                                NameCreatedCallback callback) {\n', '''                                                NameCreatedCallback callback) {
  if (!BUILDFLAG(ENABLE_MDNS)) {
    std::string& name = names_[addr];
    if (name.empty()) {
      name = base::Uuid::GenerateRandomV4().AsLowercaseString() + ".local";
      LocalNames& local = GetLocalNames();
      base::AutoLock hold(local.lock);
      local.addresses[name] = webrtc::RtcIPAddressToNetIPAddress(addr);
    }
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, BindOnce(&OnNameCreatedForAddress, callback, addr,
                            String::FromUtf8(name), true));
    return;
  }
''')
sub(M + '.cc', '                                                NameRemovedCallback callback) {\n', '''                                                NameRemovedCallback callback) {
  if (!BUILDFLAG(ENABLE_MDNS)) {
    // Names live as long as the adapter, so a page keeps seeing the same ones.
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, BindOnce(&OnNameRemovedForAddress, callback, true, true));
    return;
  }
''')
f = 'third_party/blink/renderer/modules/peerconnection/peer_connection_dependency_factory.cc'
sub(f, '#if BUILDFLAG(ENABLE_MDNS)\n  if (base::FeatureList::IsEnabled(\n', '  if (base::FeatureList::IsEnabled(\n')
sub(f, '#endif  // BUILDFLAG(ENABLE_MDNS)\n  PostCrossThreadTask(\n', '  PostCrossThreadTask(\n')

# Tên máy chủ STUN/TURN không được tra bằng DNS của máy. Địa chỉ trả về chỉ là chỗ giữ chỗ:
# UDP không bao giờ gửi, còn TCP đi qua proxy bằng tên miền.
f = P + 'host_address_request.cc'
a = '#include "third_party/blink/renderer/platform/p2p/socket_dispatcher.h"\n'; sub(f, a, '#include "third_party/blink/renderer/platform/p2p/mdns_responder_adapter.h"\n' + a + INC)
sub(f, '#include "base/location.h"\n', '#include "base/hash/hash.h"\n#include "base/location.h"\n#include "base/strings/string_util.h"\n#include "base/task/single_thread_task_runner.h"\n')
sub(f, '  std::optional<net::AddressFamily> family = std::nullopt;\n  if (address_family.has_value()) {\n    family = net::ToAddressFamily(*address_family);\n  }\n', '''  std::optional<net::AddressFamily> family = std::nullopt;
  if (address_family.has_value()) {
    family = net::ToAddressFamily(*address_family);
  }

  const std::string name = host_name.hostname();
  const bool is_local =
      base::EndsWith(name, ".local", base::CompareCase::INSENSITIVE_ASCII);
  const std::optional<net::IPAddress> own =
      is_local ? MdnsResponderAdapter::ResolveLocalName(name) : std::nullopt;
  if (own || WebRtcUdpIsContained()) {
    Vector<net::IPAddress> placeholder;
    if (own) {
      if (!family || net::GetAddressFamily(*own) == *family) {
        placeholder.push_back(*own);
      }
    } else if (!is_local && family != net::ADDRESS_FAMILY_IPV6) {
      const uint32_t hash = base::PersistentHash(name);
      placeholder.push_back(net::IPAddress(
          74, 125, static_cast<uint8_t>(hash >> 8),
          static_cast<uint8_t>(1 + hash % 254)));
    }
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(
        FROM_HERE,
        blink::BindOnce(&P2PAsyncAddressResolver::OnResponse,
                        scoped_refptr<P2PAsyncAddressResolver>(this),
                        std::move(placeholder)),
        base::Milliseconds(20 + base::PersistentHash(name) % 30));
    dispatcher_ = nullptr;
    return;
  }
''')

# Ổ cắm UDP: chặn mọi gói ra ngoài, tự trả lời STUN bằng IP của proxy
f = P + 'ipc_socket_factory.cc'
a = '#include "third_party/blink/renderer/platform/p2p/socket_dispatcher.h"\n'; sub(f, a, '#include "third_party/blink/renderer/platform/p2p/mdns_responder_adapter.h"\n' + a + INC)
sub(f, '#include "base/strings/stringprintf.h"\n', '#include "base/strings/stringprintf.h"\n#include "base/task/single_thread_task_runner.h"\n')
sub(f, '  void TraceSendThrottlingState() const;\n\n', '''  void TraceSendThrottlingState() const;

  // Used when UDP is contained: answers a plain STUN binding request locally.
  void MaybeAnswerStun(base::span<const uint8_t> request,
                       const webrtc::SocketAddress& server);
  void DeliverStunAnswer(Vector<uint8_t> answer, webrtc::SocketAddress server);

''')
sub(f, '  size_t max_discard_bytes_sequence_;\n  size_t current_discard_bytes_sequence_;\n};\n', '''  size_t max_discard_bytes_sequence_;
  size_t current_discard_bytes_sequence_;

  base::WeakPtrFactory<IpcPacketSocket> weak_factory_{this};
};
''')
sub(f, '  if (data_size > send_bytes_available_) {\n', '''  // With a proxy, UDP may only reach this machine itself (two peers in one
  // browser). Everything else is dropped here, before it gets to the network.
  if (type_ == network::P2P_SOCKET_UDP && WebRtcUdpIsContained() &&
      (address.IsUnresolvedIP() ||
       !MdnsResponderAdapter::IsNamedLocalAddress(
           webrtc::RtcIPAddressToNetIPAddress(address.ipaddr())))) {
    MaybeAnswerStun(
        UNSAFE_TODO(base::span(static_cast<const uint8_t*>(data), data_size)),
        address);
    return base::checked_cast<int>(data_size);
  }

  if (data_size > send_bytes_available_) {
''')
sub(f, 'int IpcPacketSocket::Close() {\n', '''void IpcPacketSocket::MaybeAnswerStun(base::span<const uint8_t> request,
                                      const webrtc::SocketAddress& server) {
  constexpr size_t kHeader = 20;
  constexpr std::array<uint8_t, 4> kCookie = {0x21, 0x12, 0xA4, 0x42};
  if (request.size() < kHeader || request[0] != 0 || request[1] != 1 ||
      !std::ranges::equal(request.subspan(4u, 4u), kCookie)) {
    return;
  }
  // Connectivity checks between peers carry USERNAME (0x0006). They are not for
  // a STUN server, so they stay unanswered.
  for (size_t at = kHeader; at + 4 <= request.size();) {
    if (request[at] == 0 && request[at + 1] == 6) {
      return;
    }
    const size_t length = request[at + 2] * 256u + request[at + 3];
    at += 4 + (length + 3) / 4 * 4;
  }
  net::IPAddress exit_ip;
  if (local_address_.family() != AF_INET ||
      !exit_ip.AssignFromIPLiteral(WebRtcFingerprintMode()) ||
      !exit_ip.IsIPv4()) {
    return;
  }

  const uint16_t port = local_address_.port();
  Vector<uint8_t> answer = {0x01, 0x01, 0, 12};
  for (uint8_t byte : request.subspan(4u, 16u)) {
    answer.push_back(byte);
  }
  // XOR-MAPPED-ADDRESS, IPv4.
  for (uint8_t byte : {0x00, 0x20, 0x00, 0x08, 0x00, 0x01}) {
    answer.push_back(byte);
  }
  answer.push_back(static_cast<uint8_t>((port >> 8) ^ kCookie[0]));
  answer.push_back(static_cast<uint8_t>((port & 0xff) ^ kCookie[1]));
  for (size_t i = 0; i < 4; ++i) {
    answer.push_back(exit_ip.bytes()[i] ^ kCookie[i]);
  }
  base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(
      FROM_HERE,
      blink::BindOnce(&IpcPacketSocket::DeliverStunAnswer,
                      weak_factory_.GetWeakPtr(), std::move(answer), server),
      base::Milliseconds(45 + port % 40));
}

void IpcPacketSocket::DeliverStunAnswer(Vector<uint8_t> answer,
                                        webrtc::SocketAddress server) {
  if (state_ != kIsOpen) {
    return;
  }
  NotifyPacketReceived(webrtc::ReceivedIpPacket(
      base::span<const uint8_t>(answer), server,
      webrtc::Timestamp::Micros(
          base::TimeTicks::Now().since_origin().InMicroseconds()),
      webrtc::EcnMarking::kNotEct));
}

int IpcPacketSocket::Close() {
''')

# WebGPU: cùng card với WebGL
W = 'third_party/blink/renderer/modules/webgl/webgl_fingerprint'
sub(W + '.h', '}  // namespace blink\n', '''// Identity WebGPU must report so that it names the same card as WebGL.
struct WebGPUFingerprint {
  String vendor;
  String architecture;
  String device;
  String description;
  uint32_t subgroup_min_size;
  uint32_t subgroup_max_size;
};

// Returns false when WebGL spoofing is off; the real adapter is reported then.
bool TryGetWebGPUFingerprint(WebGPUFingerprint* out);

}  // namespace blink
''')
a = '#include "third_party/blink/renderer/platform/wtf/text/wtf_string.h"\n'; sub(W + '.cc', a, '#include "third_party/blink/renderer/platform/wtf/text/format.h"\n' + a)
s = text(W + '.cc'); i = s.rindex('}  // namespace blink')
edits[W + '.cc'] = s[:i] + '''bool TryGetWebGPUFingerprint(WebGPUFingerprint* out) {
  const WebGLConfig* config = GetActiveWebGLConfig();
  if (!config) {
    return false;
  }
  std::string renderer;
  for (const auto& e : config->gl1.str) {
    if (e.pname == kUnmaskedRendererWebgl) {
      renderer = e.value;
    }
  }
  // "ANGLE (Intel, <name> (0x00009A49) Direct3D11 ..."
  const size_t comma = renderer.find(", ");
  const size_t open = renderer.find(" (0x");
  uint32_t id = 0;
  if (comma == std::string::npos || open == std::string::npos ||
      open < comma ||
      !base::HexStringToUInt(renderer.substr(open + 2, 10), &id)) {
    // Never fall back to the real card.
    *out = {g_empty_string, g_empty_string, g_empty_string, g_empty_string, 4,
            128};
    return true;
  }
  out->device = Format("0x{:04x}", id);
  out->description =
      String::FromUtf8(renderer.substr(comma + 2, open - comma - 2));

  // Names as in third_party/dawn/src/dawn/gpu_info.json.
  const uint32_t family = id & 0xFF00;
  if (renderer.find("(NVIDIA") != std::string::npos) {
    out->vendor = "nvidia";
    out->architecture = family == 0x2800   ? "lovelace"
                        : family == 0x2500 ? "ampere"
                                           : "";
    out->subgroup_min_size = out->subgroup_max_size = 32;
  } else if (renderer.find("(AMD") != std::string::npos) {
    // Dawn has no entry for 0x1638, so Chrome reports an empty architecture.
    out->vendor = "amd";
    out->architecture = "";
    out->subgroup_min_size = out->subgroup_max_size = 64;
  } else {
    out->vendor = "intel";
    out->architecture = family == 0x7D00 ? "xe-lpg"
                        : family == 0x3E00 || family == 0x9B00
                            ? "gen-9"
                        : family == 0x4600 || family == 0x9A00 ||
                                family == 0xA700
                            ? "gen-12lp"
                            : "";
    out->subgroup_min_size = 8;
    out->subgroup_max_size = 32;
  }
  return true;
}

''' + s[i:]
f = 'third_party/blink/renderer/modules/webgpu/gpu_adapter.cc'
sub(f, '#include "third_party/blink/renderer/modules/webgpu/gpu_device_lost_info.h"\n', '#include "third_party/blink/renderer/modules/webgl/webgl_fingerprint.h"\n#include "third_party/blink/renderer/modules/webgpu/gpu_device_lost_info.h"\n')
sub(f, '  power_preference_ = powerProperties.powerPreference;\n', '''  power_preference_ = powerProperties.powerPreference;

  WebGPUFingerprint fingerprint;
  if (TryGetWebGPUFingerprint(&fingerprint)) {
    vendor_ = fingerprint.vendor;
    architecture_ = fingerprint.architecture;
    device_ = fingerprint.device;
    description_ = fingerprint.description;
    driver_ = g_empty_string;
    subgroup_min_size_ = fingerprint.subgroup_min_size;
    subgroup_max_size_ = fingerprint.subgroup_max_size;
  }
''')

for f in new:
    if (src / f).exists(): sys.exit(f'{f}: đã có, có vẻ đã áp rồi')
if len(sys.argv) > 2:
    for f in edits: b = Path(sys.argv[2]) / f; b.parent.mkdir(parents=True, exist_ok=True); b.write_bytes((src / f).read_bytes())
for f, s in {**new, **edits}.items(): (src / f).write_text(s, encoding='utf-8', newline='\n')
print('Đã sửa', len(edits), 'file, thêm', len(new))
