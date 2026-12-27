export type GpuMode = 'varied' | 'real';
export type ProxyKind = 'http' | 'https' | 'socks5';

export interface Profile {
  id: string; name: string; folder: string; tags: string; notes: string;
  seed: number; gpuMode: GpuMode;
  /** Card đã gán (xem gpus.ts). Rỗng: hồ sơ tạo trước khi có danh sách card, lõi chọn theo seed. */ gpu: string;
  /** Máy mẫu của hồ sơ điện thoại (xem phones.ts). Rỗng: hồ sơ máy tính. Đặt lúc tạo, không đổi được. */ phone: string;
  /** Màn hình hồ sơ khai với trang web: 'rộng,cao' (điểm CSS). 'auto': chọn ở lần mở đầu theo màn hình thật. Rỗng: hồ sơ tạo trước 27/12/2026, giữ màn hình thật và kiểu canvas cũ. */ screen: string;
  /** Độ lệch ảnh WebGL của hồ sơ cũ; không còn dùng khi mở hồ sơ. */ webglImage: string;
  /** 'auto' = theo IP */ timezone: string;
  /** 'auto' = theo quốc gia của IP */ language: string;
  proxyId: string | null; engine: string; extensions: string; startUrl: string;
  lastIp: string; lastCountry: string; lastTimezone: string; lastOpened: number | null;
  createdAt: number; deletedAt: number | null;
}
export interface Proxy {
  id: string; name: string; kind: ProxyKind; host: string; port: number; username: string;
  hasPassword: boolean; lastIp: string; lastCountry: string; lastTimezone: string; lastMs: number | null; lastError: string; checkedAt: number | null;
}
export interface ProxyInput { kind: ProxyKind; host: string; port: number; username: string; password: string; name?: string }
export interface Geo { ip: string; country: string; timezone: string; ms: number }
export interface Cookie { name: string; value: string; domain: string; path: string; expires?: number; httpOnly?: boolean; secure?: boolean; sameSite?: 'Strict' | 'Lax' | 'None' }
export type ProfileEdit = Partial<Pick<Profile, 'name' | 'folder' | 'tags' | 'notes' | 'gpuMode' | 'timezone' | 'language' | 'proxyId' | 'extensions' | 'startUrl' | 'engine'>>;
/** Loại hồ sơ lúc tạo: máy tính (mặc định) hay điện thoại Android. */
export type Device = 'desktop' | 'android';
export type ProfileCreate = ProfileEdit & { device?: Device };
export interface Secrets { seal(plain: string): string; open(sealed: string): string }
