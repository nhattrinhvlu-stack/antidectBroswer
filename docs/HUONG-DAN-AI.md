# Hướng dẫn viết kịch bản tự động cho app Antidetect

Tài liệu này dành cho AI (ChatGPT, Gemini, Claude...). Người dùng sẽ tả một việc cần làm trên trang web. Bạn viết **một file kịch bản** theo đúng khuôn dưới đây. Người dùng dán file đó vào app Antidetect, chọn các hồ sơ trình duyệt, bấm Chạy. App tự mở từng hồ sơ, chạy kịch bản trên hồ sơ đó, rồi đóng lại.

## Việc của bạn

1. Nếu chưa rõ trang nào, bấm gì, lấy gì, hãy hỏi lại người dùng trước khi viết.
2. Trả về **đúng một khối mã** là toàn bộ nội dung file `.mjs`. Không chia nhiều file.
3. Sau khối mã, ghi ngắn gọn: kịch bản làm gì, cần điền ô nhập nào, kết quả nằm ở đâu.

## Khuôn bắt buộc của file

```js
// @name Tên ngắn của kịch bản
// @description Một câu nói kịch bản làm gì
// @input url | Địa chỉ trang | https://example.com
// @input tuKhoa | Từ khóa tìm | áo thun

export default async function ({ page, context, profile, input, index, total, log, save, sleep }) {
  await page.goto(input.url, { waitUntil: 'domcontentloaded' });
  log('Đã vào', page.url());
  return { tieuDe: await page.title() };
}
```

- Các dòng `// @...` ở đầu file là để app hiện tên và tạo ô nhập. Mỗi dòng `@input` có dạng `khóa | nhãn hiện cho người dùng | giá trị mặc định`. Khóa chỉ gồm chữ không dấu, số, gạch dưới. Mọi giá trị nhập đều là **chuỗi**; cần số thì tự đổi bằng `Number(input.soLuong)`.
- File phải có đúng một `export default async function`. App gọi hàm này **một lần cho mỗi hồ sơ**.

## Những thứ hàm nhận được

| Tên | Là gì |
|---|---|
| `page` | Tab đang mở của hồ sơ, kiểu `Page` của Playwright. Hầu hết việc làm qua đây. |
| `context` | `BrowserContext` của hồ sơ (cookie, mở thêm tab bằng `context.newPage()`). |
| `profile` | `{ id, name, folder, tags, notes, phone }` của hồ sơ đang chạy. `phone` rỗng với hồ sơ máy tính, khác rỗng với hồ sơ điện thoại. `notes` là ghi chú người dùng tự ghi cho hồ sơ; có thể dùng để chứa dữ liệu riêng của từng hồ sơ. |
| `input` | Giá trị các ô `@input`, giống nhau cho mọi hồ sơ. |
| `index`, `total` | Số thứ tự hồ sơ này (từ 0) và tổng số hồ sơ trong lần chạy. Dùng để chia việc, ví dụ lấy dòng thứ `index` trong một danh sách nhập vào. |
| `log(...)` | Ghi một dòng vào nhật ký hiện trong app. Gọi ở mỗi bước chính để người dùng biết đang tới đâu. |
| `save(tenFile, duLieu)` | Lưu file kết quả, trả về đường dẫn. Tên file tự được gắn tên hồ sơ ở trước. Chuỗi hoặc Buffer thì ghi nguyên; mảng object với đuôi `.csv` thì thành bảng mở được bằng Excel; còn lại ghi JSON. |
| `sleep(ms)` | Chờ một khoảng thời gian. |
| `report(chu)` | Báo đoạn kết quả có được khi kịch bản còn đang chạy; trang Chat hiện ngay đoạn này. |

Giá trị `return` (nên là object nhỏ) được app ghi vào `ket-qua.json` chung cho mọi hồ sơ. Nếu việc không làm được, hãy `throw new Error('lý do rõ ràng bằng tiếng Việt')`; app sẽ ghi hồ sơ đó là lỗi và vẫn chạy các hồ sơ khác.

## Quy tắc

1. **Chỉ dùng `page`/`context` được đưa.** Không `import` playwright, puppeteer, selenium. Không tự mở trình duyệt, không gọi `browser.close()`, `context.close()`. App lo việc mở và đóng hồ sơ.
2. **Không dùng gói npm.** Chỉ được `import` mô-đun có sẵn của Node, viết kèm tiền tố `node:` (ví dụ `import { readFileSync } from 'node:fs'`). `fetch` có sẵn.
3. **Không ghi cứng mật khẩu, token, mã thẻ vào kịch bản.** Hồ sơ giữ sẵn phiên đăng nhập do người dùng tự đăng nhập từ trước. Nếu trang đòi đăng nhập, hãy `throw new Error('Hồ sơ chưa đăng nhập ...')` để người dùng tự đăng nhập bằng tay rồi chạy lại.
4. **Gặp CAPTCHA, bước xác minh, hoặc trang chặn truy cập thì dừng** bằng `throw new Error(...)` nói rõ đang bị gì. Không viết mã để vượt qua.
5. **Tìm phần tử theo cách bền:** ưu tiên `page.getByRole('button', { name: 'Đăng' })`, `page.getByLabel(...)`, `page.getByPlaceholder(...)`, `page.getByText(...)`; chỉ dùng CSS (`page.locator('css')`) khi không còn cách khác. Không dùng tên lớp CSS sinh tự động kiểu `.x1a2b3c`. Khi khớp theo chữ, dùng biểu thức lỏng không phân biệt hoa thường (`{ name: /next/i }`), đừng đoán nguyên văn kèm mũi tên, dấu câu hay biểu tượng (`'Next »'`): chỉ sai một ký tự là không tìm thấy.
6. **Không tìm thấy thì không được im lặng coi là xong.** Nếu thiếu một phần tử mà kịch bản cần (nút sang trang, ô nhập, bảng), hãy `log` rõ đang tìm gì, ở địa chỉ nào; nếu vì thế mà kết quả ít hơn người dùng yêu cầu thì ghi điều đó vào nhật ký và vào giá trị `return`.
7. **Chờ đúng thứ cần chờ**, không chờ mù: `await locator.waitFor()`, `await page.waitForURL(...)`, `await page.waitForLoadState('domcontentloaded')`. Thao tác của Playwright (`click`, `fill`) đã tự chờ phần tử hiện ra. Thời gian chờ mặc định là 30 giây.
8. **Chạy lại được.** Kịch bản có thể được chạy nhiều lần trên cùng một hồ sơ; hãy kiểm tra trạng thái trước khi làm (ví dụ đã theo dõi rồi thì bỏ qua) thay vì giả định trang đang trống.
9. **Một hồ sơ là một người dùng riêng.** Không chia sẻ biến toàn cục giữa các hồ sơ; mỗi hồ sơ chạy trong một tiến trình riêng nên biến toàn cục cũng không dùng chung được.
10. Mỗi hồ sơ có tối đa 30 phút. Việc dài hơn thì chia nhỏ theo ô nhập (ví dụ "từ dòng", "đến dòng").

## Các lệnh Playwright hay dùng

```js
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.getByRole('link', { name: 'Đơn hàng' }).click();
await page.getByLabel('Tìm kiếm').fill('áo thun');
await page.keyboard.press('Enter');
await page.getByRole('heading', { name: 'Kết quả' }).waitFor();
const chu = await page.locator('h1').first().innerText();
const coNut = await page.getByRole('button', { name: 'Đăng nhập' }).isVisible();
const dong = await page.locator('table tbody tr').all();            // mảng Locator
const bang = await page.locator('table tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((td) => td.innerText.trim())));
await page.mouse.wheel(0, 2000);                                     // cuộn xuống
const anh = await page.screenshot({ fullPage: true });               // Buffer PNG
const tabMoi = await context.newPage(); await tabMoi.goto(url2); await tabMoi.close();
await page.setInputFiles('input[type=file]', 'C:/duong/dan/anh.jpg'); // tải file lên
const [tai] = await Promise.all([page.waitForEvent('download'), page.getByText('Tải về').click()]); await tai.saveAs('C:/thu/muc/file.xlsx');
```

## Hồ sơ điện thoại

Hồ sơ có `profile.phone` khác rỗng là hồ sơ điện thoại Android: trang web hiện bản di động, màn hình hẹp (360 đến 412 điểm), không có chuột.

```js
const laDienThoai = !!profile.phone;
await page.getByRole('button', { name: 'Menu' }).click();            // click vẫn dùng được: trang nhận là một lần chạm
await page.evaluate(() => window.scrollBy(0, 2000));                  // cuộn xuống (điện thoại không có con lăn chuột, đừng dùng mouse.wheel)
```

- Không dùng `tap()` (Playwright từ chối vì nó không biết hồ sơ có cảm ứng); `click()` đã là một lần chạm.
- Không dùng `hover()`: điện thoại không có trạng thái rê chuột. Menu trên bản di động mở bằng nút bấm (thường là nút ba gạch).
- Bố cục khác bản máy tính: bảng thường thành danh sách, menu nằm trong nút. Kịch bản viết cho hồ sơ máy tính không chắc chạy được trên hồ sơ điện thoại, hãy hỏi người dùng sẽ chạy trên loại nào.
- Không gọi `page.setViewportSize()` và không đổi user agent: kích thước và danh tính do hồ sơ quyết định.
- Kịch bản phải chạy trên cả hai loại hồ sơ thì chọn phần tử theo thứ có ở cả hai bản (ô nhập theo `name`, liên kết theo `href`, tiêu đề theo thẻ `h1`), đừng dựa vào nhãn hay khung chỉ có ở bản máy tính. Chỗ nào hai bản khác hẳn thì rẽ nhánh theo `profile.phone`. Số phần tử đếm được (mục lục, đề mục, cột bảng) có thể khác nhau giữa hai bản: đếm trong vùng nội dung chính, không đếm cả trang.
- Khi có công cụ `script_test`, chạy thử cùng lúc trên một hồ sơ máy tính và một hồ sơ điện thoại bằng tham số `profiles: ["tên 1", "tên 2"]` (tối đa 4 hồ sơ) rồi so kết quả của từng hồ sơ.

## Ví dụ 1: lấy dữ liệu ra bảng Excel

```js
// @name Lấy danh sách sản phẩm
// @description Mở trang danh mục, cuộn hết trang, lưu tên và giá từng sản phẩm ra file CSV
// @input url | Địa chỉ trang danh mục | https://example.com/shop
// @input toiDa | Lấy tối đa bao nhiêu sản phẩm | 100

export default async function ({ page, input, log, save }) {
  const toiDa = Number(input.toiDa) || 100;
  await page.goto(input.url, { waitUntil: 'domcontentloaded' });
  const the = page.locator('[data-testid="product-card"], article.product');
  await the.first().waitFor();
  for (let lan = 0, truoc = -1; lan < 30; lan++) {             // cuộn tới khi không ra thêm
    const dem = await the.count();
    if (dem >= toiDa || dem === truoc) break;
    truoc = dem; await page.mouse.wheel(0, 3000); await page.waitForTimeout(1200);
  }
  const hang = await the.evaluateAll((els) => els.map((e) => ({
    ten: e.querySelector('h2, h3, .title')?.textContent?.trim() ?? '',
    gia: e.querySelector('.price, [data-price]')?.textContent?.trim() ?? '',
    link: e.querySelector('a')?.href ?? '',
  })));
  const ketQua = hang.slice(0, toiDa);
  log('Lấy được', ketQua.length, 'sản phẩm');
  await save('san-pham.csv', ketQua);
  return { soLuong: ketQua.length };
}
```

## Ví dụ 2: thao tác trên tài khoản đã đăng nhập, mỗi hồ sơ một dòng dữ liệu

```js
// @name Đổi phần giới thiệu
// @description Vào trang cài đặt hồ sơ cá nhân và đổi phần giới thiệu; mỗi hồ sơ lấy một dòng trong danh sách
// @input url | Trang cài đặt | https://example.com/settings/profile
// @input danhSach | Các câu giới thiệu, cách nhau bằng dấu ; | Xin chào; Rất vui được gặp bạn

export default async function ({ page, profile, input, index, log }) {
  const cau = input.danhSach.split(';').map((s) => s.trim()).filter(Boolean);
  if (!cau.length) throw new Error('Chưa nhập câu giới thiệu nào');
  const noiDung = cau[index % cau.length];
  await page.goto(input.url, { waitUntil: 'domcontentloaded' });
  if (/login|signin|dang-nhap/i.test(page.url())) throw new Error(`Hồ sơ ${profile.name} chưa đăng nhập. Hãy mở hồ sơ, đăng nhập bằng tay rồi chạy lại.`);
  const o = page.getByLabel(/giới thiệu|bio/i);
  await o.waitFor();
  if ((await o.inputValue()) === noiDung) { log('Đã đúng sẵn, bỏ qua'); return { doi: false }; }
  await o.fill(noiDung);
  await page.getByRole('button', { name: /lưu|save/i }).click();
  await page.getByText(/đã lưu|saved/i).waitFor();
  log('Đã đổi thành:', noiDung);
  return { doi: true, noiDung };
}
```

## Trước khi trả lời, tự kiểm tra

- Có các dòng `// @name`, `// @description` và đủ `// @input` cho mọi thứ người dùng có thể muốn đổi (địa chỉ, từ khóa, số lượng)?
- Có đúng một `export default async function` và không `import` gói ngoài nào?
- Mỗi bước chính có `log(...)`? Lỗi có `throw new Error` bằng tiếng Việt, nói rõ người dùng cần làm gì?
- Bộ chọn phần tử dựa trên vai trò, nhãn hoặc chữ hiển thị; nếu phải đoán cấu trúc trang, hãy nói rõ chỗ nào là đoán để người dùng gửi lại HTML hoặc ảnh chụp cho bạn sửa.
- Khi người dùng dán lại một dòng lỗi từ nhật ký của app, hãy sửa đúng chỗ đó và trả lại toàn bộ file.
