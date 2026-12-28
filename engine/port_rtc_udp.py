"""WebRTC đi UDP thật qua proxy: --fingerprint-webrtc=udp:<cổng>.
Gói UDP của trang không ra mạng trực tiếp mà được bọc lại, gửi tới relay của app ở 127.0.0.1:<cổng>; relay chuyển qua
SOCKS5 UDP ASSOCIATE của proxy. Trang nhận ứng viên srflx là IP của proxy, do máy chủ STUN thật trả về.
Khung bọc mang dáng một thông điệp STUN (loại + độ dài + cookie) vì tầng mạng của Chromium chỉ cho gửi STUN tới địa chỉ chưa
bắt tay; 12 byte mã giao dịch là nhãn cố định; thân: IPv4(4) cổng(2) độ dài tên(1) tên máy chủ, rồi gói gốc.
Tên máy chủ được gửi kèm để proxy tự phân giải (máy này không hỏi DNS). Chạy SAU port_rtc_gpu.py và port_rtc_v4.py.
Dùng: python port_rtc_udp.py C:/cr/ucw/build/src"""
import sys
from pathlib import Path
P = Path(sys.argv[1]) / 'third_party/blink/renderer/platform/p2p'
jobs = [('webrtc_fingerprint.h', 'WebRtcUdpRelayPort', [(
'''}  // namespace blink

#endif''', '''// "udp:<port>": UDP is carried by a relay on this machine, which forwards it
// through the proxy. 0 when the mode is anything else.
inline int WebRtcUdpRelayPort() {
  const std::string mode = WebRtcFingerprintMode();
  if (mode.size() < 5 || mode.compare(0, 4, "udp:") != 0) {
    return 0;
  }
  int port = 0;
  for (size_t i = 4; i < mode.size(); ++i) {
    if (mode[i] < '0' || mode[i] > '9') {
      return 0;
    }
    port = port * 10 + (mode[i] - '0');
    if (port > 65535) {
      return 0;
    }
  }
  return port;
}

}  // namespace blink

#endif''')]),
('ipc_socket_factory.cc', 'SendViaUdpRelay', [(
'''  void DeliverStunAnswer(Vector<uint8_t> answer, webrtc::SocketAddress server);
''', '''  void DeliverStunAnswer(Vector<uint8_t> answer, webrtc::SocketAddress server);
  // Used with --fingerprint-webrtc=udp:<port>: wraps the packet for the relay.
  int SendViaUdpRelay(const void* data,
                      size_t data_size,
                      const webrtc::SocketAddress& address,
                      const webrtc::AsyncSocketPacketOptions& options,
                      int relay_port);
'''), (
'''  if (type_ == network::P2P_SOCKET_UDP && WebRtcUdpIsContained() &&
      (address.IsUnresolvedIP() ||''', '''  if (type_ == network::P2P_SOCKET_UDP && WebRtcUdpIsContained() &&
      !IsUdpRelayAddress(address) &&
      (address.IsUnresolvedIP() ||'''), (
'''    MaybeAnswerStun(
        UNSAFE_TODO(base::span(static_cast<const uint8_t*>(data), data_size)),
        address);
    return base::checked_cast<int>(data_size);
''', '''    if (const int relay_port = WebRtcUdpRelayPort()) {
      return SendViaUdpRelay(data, data_size, address, options, relay_port);
    }
    MaybeAnswerStun(
        UNSAFE_TODO(base::span(static_cast<const uint8_t*>(data), data_size)),
        address);
    return base::checked_cast<int>(data_size);
'''), (
'''void IpcPacketSocket::MaybeAnswerStun(base::span<const uint8_t> request,
''', '''int IpcPacketSocket::SendViaUdpRelay(
    const void* data,
    size_t data_size,
    const webrtc::SocketAddress& address,
    const webrtc::AsyncSocketPacketOptions& options,
    int relay_port) {
  // A server given by name keeps its name: the proxy resolves it, this machine
  // never asks DNS. An address given as a literal has no name to send.
  std::string name = address.hostname();
  net::IPAddress literal;
  if (name.size() > 255 || literal.AssignFromIPLiteral(name)) {
    name.clear();
  }
  const bool has_v4 =
      !address.IsUnresolvedIP() && address.ipaddr().family() == AF_INET;
  if (!has_v4 && name.empty()) {
    return base::checked_cast<int>(data_size);
  }
  const size_t body = 7 + name.size() + data_size;
  if (body > 0xffff) {
    return base::checked_cast<int>(data_size);
  }
  Vector<uint8_t> packet = {0x00,
                            0x01,
                            static_cast<uint8_t>(body >> 8),
                            static_cast<uint8_t>(body & 0xff),
                            0x21,
                            0x12,
                            0xA4,
                            0x42};
  for (uint8_t byte : kUdpRelayTag) {
    packet.push_back(byte);
  }
  if (has_v4) {
    const net::IPAddress v4 =
        webrtc::RtcIPAddressToNetIPAddress(address.ipaddr());
    for (uint8_t byte : v4.bytes()) {
      packet.push_back(byte);
    }
  } else {
    for (int i = 0; i < 4; ++i) {
      packet.push_back(0);
    }
  }
  packet.push_back(static_cast<uint8_t>(address.port() >> 8));
  packet.push_back(static_cast<uint8_t>(address.port() & 0xff));
  packet.push_back(static_cast<uint8_t>(name.size()));
  for (char c : name) {
    packet.push_back(static_cast<uint8_t>(c));
  }
  for (uint8_t byte :
       UNSAFE_TODO(base::span(static_cast<const uint8_t*>(data), data_size))) {
    packet.push_back(byte);
  }
  const int sent =
      SendToInternal(packet.data(), packet.size(),
                     webrtc::SocketAddress("127.0.0.1", relay_port), options);
  return sent < 0 ? sent : base::checked_cast<int>(data_size);
}

void IpcPacketSocket::MaybeAnswerStun(base::span<const uint8_t> request,
'''), (
'''  NotifyPacketReceived(webrtc::ReceivedIpPacket(
      data, address_lj,
      webrtc::Timestamp::Micros(timestamp.since_origin().InMicroseconds()),
      ecn));
''', '''  if (type_ == network::P2P_SOCKET_UDP && IsUdpRelayAddress(address_lj)) {
    // From the relay: the real sender is in the wrapper.
    constexpr size_t kFixed = 20 + 7;
    if (data.size() < kFixed ||
        !std::ranges::equal(data.subspan(8u, 12u), kUdpRelayTag) ||
        data.size() < kFixed + data[26]) {
      return;
    }
    const uint32_t ip = (static_cast<uint32_t>(data[20]) << 24) |
                        (static_cast<uint32_t>(data[21]) << 16) |
                        (static_cast<uint32_t>(data[22]) << 8) | data[23];
    address_lj = webrtc::SocketAddress(ip, data[24] * 256 + data[25]);
    data = data.subspan(kFixed + data[26]);
    if (data.empty()) {
      return;
    }
  }
  NotifyPacketReceived(webrtc::ReceivedIpPacket(
      data, address_lj,
      webrtc::Timestamp::Micros(timestamp.since_origin().InMicroseconds()),
      ecn));
'''), (
'''class IpcPacketSocket : public webrtc::AsyncPacketSocket,
''', '''// Marks a packet wrapped for (or by) the UDP relay of the app.
constexpr std::array<uint8_t, 12> kUdpRelayTag = {'a', 'd', 'u', 'd', 'p', 'r',
                                                  'e', 'l', 'a', 'y', 0,   1};

bool IsUdpRelayAddress(const webrtc::SocketAddress& address) {
  const int port = WebRtcUdpRelayPort();
  return port != 0 && address.port() == port && address.IsLoopbackIP();
}

class IpcPacketSocket : public webrtc::AsyncPacketSocket,
''')])]
out = {}
for name, mark, subs in jobs:
    s = (P / name).read_text(encoding='utf-8')
    if mark in s: print('đã vá sẵn', name); continue
    for old, new in subs:
        if s.count(old) != 1: sys.exit(f'mã nguồn đổi khác, không vá được {name}: {old[:60]!r} khớp {s.count(old)} lần')
        s = s.replace(old, new)
    out[name] = s
for name, s in out.items(): (P / name).write_text(s, encoding='utf-8', newline='\n'); print('đã vá', name)
