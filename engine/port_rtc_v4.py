"""Hồ sơ có proxy: WebRTC chỉ dùng IPv4, như một máy chỉ có IPv4 ở sau IP của proxy.
Trước đó lõi vẫn mở thêm ổ cắm IPv6: trang thấy hai ứng viên host và một lỗi 701 "STUN host lookup" mà máy IPv4 thật không có.
Không proxy (--fingerprint-webrtc=direct) thì không đổi gì, vẫn y như Chrome. Chạy SAU port_rtc_gpu.py.
Dùng: python port_rtc_v4.py C:/cr/ucw/build/src"""
import sys
from pathlib import Path
P = Path(sys.argv[1]) / 'third_party/blink/renderer/platform/p2p'
jobs = [('filtering_network_manager.h',
         '  std::vector<const webrtc::Network*> GetNetworks() const override;\n',
         '  std::vector<const webrtc::Network*> GetNetworks() const override;\n  std::vector<const webrtc::Network*> GetAnyAddressNetworks() override;\n'),
        ('filtering_network_manager.cc',
         'webrtc::MdnsResponderInterface* FilteringNetworkManager::GetMdnsResponder()\n',
         '''std::vector<const webrtc::Network*>
FilteringNetworkManager::GetAnyAddressNetworks() {
  std::vector<const webrtc::Network*> networks =
      webrtc::NetworkManagerBase::GetAnyAddressNetworks();
  // Behind an IPv4 proxy the machine has to look IPv4-only. An IPv6 socket
  // would add a second host candidate and a failed STUN lookup that such a
  // machine never has.
  if (WebRtcUdpIsContained()) {
    std::erase_if(networks, [](const webrtc::Network* network) {
      return network->prefix().family() == AF_INET6;
    });
  }
  return networks;
}

webrtc::MdnsResponderInterface* FilteringNetworkManager::GetMdnsResponder()
''')]
out = {}
for name, old, new in jobs:
    s = (P / name).read_text(encoding='utf-8')
    if 'GetAnyAddressNetworks() override' in s or 'FilteringNetworkManager::GetAnyAddressNetworks' in s: print('đã vá sẵn', name); continue
    if s.count(old) != 1: sys.exit(f'mã nguồn đổi khác, không vá được {name}')
    out[name] = s.replace(old, new).replace('#include <utility>\n', '#include <utility>\n#include <vector>\n', 1) if name.endswith('.cc') else s.replace(old, new)
for name, s in out.items(): (P / name).write_text(s, encoding='utf-8', newline='\n'); print('đã vá', name)
