# Tự build lõi

Cần: Visual Studio 2026 Build Tools (C++, ATL, MFC), Windows SDK 10.0.28000 kèm Debugging Tools, Python 3.12 với `httplib2==0.22.0` và `clang==21.1.7` trong một venv, khoảng 60 GB trống trên SSD. Bản 159 mất 5 giờ 7 phút với 40 luồng.

1. Clone `ungoogled-chromium-windows` kèm submodule vào đường dẫn ngắn như `C:/cr/ucw`.
2. Tải các file trong hai `downloads.ini` bằng `ungoogled-chromium/utils/downloads.py retrieve`, rồi bung mã nguồn Chromium vào `build/src`. `tar.exe` của Windows bị treo với file `.xz`; dùng `xz -dc file | tar -xf -`.
3. `python prepare.py C:/cr/ucw <cache> <7za.exe>`: cắt nhị phân, bung công cụ, áp bản vá nền.
4. `python port.py C:/cr/ucw/build/src patches`: ghép phần fingerprint. Mã nguồn đổi khác thì script dừng.
   Rồi `python port_rtc_gpu.py C:/cr/ucw/build/src`: WebRTC và WebGPU. Bắt buộc chạy, vì app truyền `--fingerprint-webrtc` cho mọi lõi từ 159.
   Rồi `python port_gpu_card.py C:/cr/ucw/build/src`: nhận card qua `--fingerprint-gpu`. Cũng bắt buộc.
   Rồi `python port_voices.py C:/cr/ucw/build/src`: giọng đọc Google như Chrome thật.
   Rồi `python port_infobar.py C:/cr/ucw/build/src`: bỏ thanh cảnh báo cờ `--host-resolver-rules`.
   Rồi `python port_rtc_v4.py C:/cr/ucw/build/src`: hồ sơ có proxy chỉ dùng IPv4 cho WebRTC (không còn ứng viên và lỗi STUN của IPv6).
   Rồi `python port_webgl_image.py C:/cr/ucw/build/src`: ảnh WebGL theo hồ sơ. Build xong chạy `node tests/lab/webgl-image.ts <chrome.exe>`.
   Rồi ba script của hồ sơ điện thoại, theo đúng thứ tự: `python port_mobile.py C:/cr/ucw/build/src` (công tắc `--fingerprint-phone`: UA, màn hình, chạm, khung con, lệnh bấm của công cụ tự động; hồ sơ máy tính luôn là máy dùng chuột), `python port_mobile_gl.py C:/cr/ucw/build/src` (tên card), `python port_mobile_fonts.py C:/cr/ucw/build/src` (công tắc `--fingerprint-fonts`: chỉ phông Android). Build xong chạy `node --test tests/e2e-mobile.test.ts`. Thêm hai script chưa cài vào app (xem docs/KIEM-TRA.md, 27/12): `python port_mobile_nan.py C:/cr/ucw/build/src` (cờ V8 `--fp-arm-nan`, phép thử loại chip, mới phủ mã chạy nguội) và `python port_mobile_kb.py C:/cr/ucw/build/src` (bố cục bàn phím rỗng). Build sau `port_mobile_nan.py` biên dịch lại gần hết V8: dùng 8 luồng, 20 luồng trở lên ngốn tạm khoảng 9 GB ổ C.
5. Chép `python.exe` của venv thành `python3.exe`, rồi chạy `python build.py C:/cr/ucw 40` bằng venv đó. Chạy lại là làm tiếp.
6. `python package.py C:/cr/ucw ../.data/engines`, chạy đủ test, đạt thì chép sang `userdata/engines`.

Thêm card đồ họa: thêm dòng vào `src/core/gpus.ts`, không phải build lại lõi. Chạy `node tests/lab/cards.ts <chrome.exe>` để kiểm tra từng card.

`patches/` lấy từ fingerprint-chromium 148 (BSD-3).

`port_mobile_scale.py` (27/12/2026): hồ sơ điện thoại đặt lại tỉ lệ thu phóng ở mọi lần tải trang. Trước đó mở lại đúng địa chỉ đang xem trên trang không có thẻ viewport thì tỉ lệ bị tính theo cửa sổ Windows (0,51 thay vì 0,40), khung nhìn lệch và `click()` của kịch bản rơi sai chỗ. Có phép thử trong `tests/e2e-mobile.test.ts`. Đã build vào `.data/engines`, chưa cài vào app.

`port_screen.py` (27/12/2026): `--fingerprint-screen=rộng,cao,thanh_tác_vụ` cho hồ sơ máy tính. Trình duyệt báo cho trang đúng một màn hình cỡ đó và giới hạn cửa sổ trong vùng làm việc của nó. Test: `tests/e2e-screen.test.ts`.
