# Landing và dialog tài khoản TN English

## Tham chiếu đã kiểm tra trực tiếp (12/11/2026)

- https://www.busuu.com/en — header có Sign in / Learn for free, hero thông điệp ngắn bên cạnh hình sản phẩm, các khối giới thiệu lợi ích. Áp dụng: phân cấp CTA và trình bày tính năng; không sao chép hình ảnh hoặc số liệu của Busuu.
- https://www.duolingo.com/ — CTA Get started và I already have an account. Nhấn tài khoản mở giao diện đăng nhập tập trung, URL `?isLoggingIn=true`, có đường chuyển đăng ký và đăng nhập mạng xã hội. Áp dụng: form tập trung, chuyển login/register đơn giản và trạng thái tài khoản theo URL; không khẳng định giao diện TN English là bản sao modal Duolingo.
- https://dailydictation.com/ — bốn bước Listen to the audio / Type what you hear / Check & correct / Read it out loud, danh mục bài luyện và FAQ. Áp dụng: giải thích cách học cụ thể và dẫn tới hoạt động thật.

## Quyết định triển khai

- `/` là landing công khai. Không tự refresh phiên chỉ để xem landing; người đã có access token được dẫn về `/home` bằng CTA Tiếp tục học.
- `?auth=login` / `?auth=register` điều khiển PrimeNG Dialog, hỗ trợ Back và deep link.
- `/auth`, `/auth/login`, `/auth/register` vẫn sử dụng guest guard và mở đúng dialog trên landing. Đóng dialog về `/`, giữ tham số đích đến.
- Form giữ API đăng nhập, đăng ký và đường OAuth Google hiện có. Đăng nhập email ưu tiên `returnUrl`, sau đó `next`, cả hai phải qua `safeInternalNext`.
- Callback Google giữ hành vi hiện tại: về `/home`. Không thêm tham số OAuth hoặc lưu đích đến ở storage khi chưa có thiết kế backend tương ứng.
- Không thêm quên mật khẩu, checkbox điều khoản với liên kết rỗng, giá, đánh giá hoặc testimonial không có nguồn xác minh.
- Preview bài học ghi rõ là minh họa, không giả vờ phát được audio. Không lấy nội dung hoặc tài nguyên độc quyền từ các website tham chiếu.
- Dùng token TN English, Transloco VI/EN và pInputText độc lập, không bọc `.field` tạo viền kép. Dialog có tên, focus trap, Escape, cuộn nội dung và nút đóng có nhãn.

## Dialog minh họa hai cột

- Tham khảo bố cục `C:/ui-temp/flashlight-login`, không nhập CSS/JS hoặc sao chép SVG của mẫu. Minh họa cảnh núi, sách và tai nghe được viết mới bằng SVG dùng token màu TN English.
- Desktop: minh họa bên trái, form bên phải. Dưới 768px ẩn phần trang trí, giữ form cuộn bên trong dialog và nút đóng cố định.
- PrimeNG sở hữu Password (hiện/ẩn, strength feedback), InputText, Button (loading), Message, Divider và Dialog. Reactive Forms và API nghiệp vụ giữ nguyên.
- Password dùng icon template có nút thật cho bàn phím và nhãn VI/EN, truyền ARIA mô tả lỗi xuống input qua pass-through. Control được tạo lại khi đổi mode để reset trạng thái hiện mật khẩu.
- Chuyển động chỉ dùng transform/opacity: sách nhấp nhô 7px trong 8s, nốt nhạc 10s lệch pha, mây trôi 22s và trường họ tên xuất hiện trong 280ms. Không có listener toàn cục, vòng requestAnimationFrame hay thư viện mới. Reduced-motion vô hiệu hóa chuyển động qua styles.css, bao gồm overlay gắn vào body.
- Không dùng hiệu ứng đèn pin tiết lộ từng ký tự mật khẩu, chế độ ban đêm hoặc theme Halloween.

## Kiểm tra cần giữ

- Landing không ép mở form, các mục luyện tập có link thật.
- Deep link và chuyển mode giữ đích đến, không cho redirect ra ngoài hoặc vòng về `/auth`.
- Đăng ký yêu cầu tên, đăng ký thành công chuyển login và giữ email.
- Chặn submit lặp; đóng dialog hủy subscriber để callback cũ không điều hướng.
- Kiểm tra desktop/mobile, focus, Tab, Escape và VI/EN bằng browser; unit tests không chứng minh chất lượng hiển thị.

## Hợp đồng hiển thị validate (đo trên dialog thật)

| Thành phần       | Quy chuẩn                                                                                                                       | Ghi chú kỹ thuật                                                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lỗi tại field    | chữ `--color-danger-600`, 0.78rem/600, icon cảnh báo 14px `aria-hidden`                                                         | Hiện khi `invalid && (dirty \|\| touched)`; icon do template truyền vào `p-message` nên mang attribute encapsulation của component, còn lớp `.p-message-text` do PrimeNG render nên phải qua `:host ::ng-deep` |
| Viền field lỗi   | `--color-danger-600` ngay khi lỗi hiện                                                                                          | PrimeNG chỉ tô đỏ khi `ng-dirty`; class `ng-*` của `p-password` nằm trên **host**, không nằm trên input con, nên phải thêm rule `p-password.ng-invalid.ng-touched .p-password-input`                           |
| Hint mật khẩu    | Ẩn khi đang hiện lỗi, không xếp chồng hai dòng                                                                                  | `aria-describedby` tự chuyển sang id của lỗi                                                                                                                                                                   |
| Lỗi từ server    | banner `danger-50` + viền `danger-200` + radius 12px + padding 0.7/0.9rem + chữ `danger-600` 0.8rem/600 + icon + `role="alert"` | Đúng pattern `banner-error` của DESIGN.md 2.3                                                                                                                                                                  |
| Đổi tab          | `form.markAsUntouched()` để lỗi của lần submit trước không hiện sớm                                                             | Vẫn giữ email, reset mật khẩu                                                                                                                                                                                  |
| Nút trong dialog | `--font-display` (Lexend) 600, submit 0.9rem                                                                                    | Theme PrimeNG mặc định là Inter 400                                                                                                                                                                            |
| Nút đóng         | `--color-on-surface-muted`                                                                                                      | PrimeNG trả về slate, không thuộc hệ token                                                                                                                                                                     |
| Dưới 768px       | Ẩn `.auth-scene`, form và CTA nằm trọn màn hình                                                                                 | Đo trên 390×844: nội dung 733px = khung 733px ⇒ form sạch không phải cuộn, submit luôn trong tầm mắt                                                                                                           |
| Nút đăng xuất    | `--color-danger-600`, không dùng `rose-*`/`red-*` thô                                                                           | R1 + R7                                                                                                                                                                                                        |

Test khoá hành vi: `auth-page.spec.ts` — “does not carry a failed submit over to the other tab”, “shows the password error instead of stacking it on the helper line”.

### Bổ sung kiểm tra production (2026-11)

- **Tab ARIA**: tablist có `aria-label`; mỗi tab có `id` + `aria-controls="auth-panel"`; form mang `role="tabpanel"` + `aria-labelledby` trỏ tới tab đang chọn. (Trước đây chỉ có `role=tab` + `aria-selected`, thiếu `aria-controls` và thiếu hẳn tabpanel.)
- **Tiêu đề không lặp nhãn tab**: login dùng `auth.welcomeBack`.
- **Banner lỗi server đặt ở đầu form** (đo `bannerAtTopOfForm = true`), không chen giữa ô mật khẩu và nút submit.
- **Focus khi mở dialog**: `[focusOnShow]="false"` để component tự quyết — thiết bị trỏ: caret vào `#auth-email`; thiết bị cảm ứng: focus tab đang chọn (không bật bàn phím ảo). Đo ở 1440: `activeElement = #auth-email`; ở 390 (`pointer: coarse`, mở dialog bằng router): `activeElement = tab đang chọn`.
- **Trạng thái đang gửi**: `p-button-loading` + `fieldset[disabled]` + `form[aria-busy="true"]` + spinner.
- **Contrast đo được**: mọi chữ muted trong dialog = **5.0:1** (`--color-on-surface-muted` trên nền trắng); CTA chính cao 52px.
- **Khung dialog — panel minh hoạ tràn viền**: `.p-dialog-content { padding: 0 }` + `.auth-scene { border: 0; border-radius: 0 }`, để dialog (radius 2rem + `overflow: hidden`) tự cắt góc. Trước khi sửa: panel cách trái/đáy 13px nhưng dính cạnh trên 1px, radius panel 22px nằm trong radius dialog 32px ⇒ hụt một lưỡi liềm trắng ở góc trên-trái. Đo sau khi sửa (viewport 1000): panel cách đều **1px** ở trái/trên/đáy (chỉ là viền dialog); cột form vẫn cùng trục và cùng bề rộng; mobile lề **19/19** cân đối, dialog vẫn vừa màn hình 390×844.
- **Nút đóng ✕ cân đối trong góc**: `.p-dialog-header` đặt `top: 1rem; right: 1rem` (mobile `0.85rem/0.85rem`) — trước đây `0.85rem/1rem` nên lệch 2px. Đo được **17/17** ở desktop và **15/15** ở mobile; nút 40×40 nên vẫn đủ vùng chạm cảm ứng.

### Màu sắc & tương phản — đo trên pixel ảnh render

Chuẩn đối chiếu: dataset của skill `ui-ux-pro-max` (`ux-guidelines.csv`) — _“Color Contrast: tối thiểu 4.5:1 cho chữ thường”_, _“dùng chữ đậm trên nền sáng”_; **Severity: High**. Đo bằng `tools/contrast-probe.js` (giải mã PNG screenshot → lấy màu nền thật tại chỗ → ghép với màu chữ từ `getComputedStyle`).

| Chỗ                                     | Trước                               | Sau                                          | Cách sửa                                                                                                                  |
| --------------------------------------- | ----------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Card testimonial — câu quote (12.8px)   | **3.92:1 ✗**                        | **6.54:1 ✓**                                 | Kính đổi từ trắng 12% sang **brand-700 45%** (card nằm ở đáy gradient nên kính sáng làm nền sáng lên)                     |
| Card testimonial — tên tác giả (12.5px) | **3.96:1 ✗**                        | **6.19:1 ✓**                                 | Nền kính tối như trên                                                                                                     |
| Card testimonial — vai trò (11.2px)     | **2.74:1 ✗**                        | **5.23:1 ✓**                                 | Trắng 72% → **90%**                                                                                                       |
| Landing — chip “từ đúng” (shadowing)    | **3.43:1 ✗**                        | **4.99:1 ✓**                                 | `#059669` → **`#047857`** (emerald-700, DESIGN.md §1.5) — áp cho 4 chỗ: score chip, đáp án đúng, key badge, dòng feedback |
| Scrim của dialog                        | `rgba(0,0,0,0.4)` (đen của PrimeNG) | **`rgba(33,26,28,0.4)`** = `--color-scrim` ✓ | Thêm `maskStyleClass` + override trong `styles.css` (R1)                                                                  |

Các điểm khác đều PASS, kể cả các cặp sát ngưỡng cần biết: tab đang chọn 4.63:1 · đáp án đúng trong quiz 4.69:1 · dòng feedback 4.80:1 · CTA cuối 5.62/6.08 · label 14.23 · IPA 8.47 · chip CEFR 7.32 · chữ trên panel hồng (eyebrow 5.46 / tiêu đề 7.14 / mô tả 5.12 / gạch đầu dòng 6.37) · chip sai & phoneme yếu 5.91/5.83.

Bài học phương pháp: 4 “FAIL” ở vòng đo đầu là **lỗi lấy mẫu của chính tôi** (điểm lấy mẫu rơi vào nét chữ, vào vòng icon hồng, vào thanh tiến trình khi phần tử nằm ngoài màn hình, hoặc selector khớp nhầm chip ở hero thay vì chip ở khung dictation) — đã đo lại từng cái và đều PASS. Chưa đo: 2 chip CEFR/muted trong panel hero (dùng đúng rule đã đo ở chỗ khác).

Ghi chú: panel shadowing của **ứng dụng thật** (`shadowing-score-panel.html`) vẫn dùng class Tailwind thô `border-green-500/30 bg-green-500/10 text-green-600` và `red-500` — nên rà soát riêng nếu muốn app đồng bộ R1/R7.

### Chưa thể lên production (không thuộc UI)

`AuthController` chỉ có `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`:

1. **Không có endpoint reset mật khẩu** → trang đăng nhập thiếu đường khôi phục tài khoản. Điểm chặn phát hành.
2. **Không có xác thực email** → có thể đăng ký bằng email của người khác.
3. **Chưa có trang điều khoản / chính sách bảo mật** dù form ghi “bạn đồng ý với điều khoản và chính sách bảo mật” (cố ý không gắn link rỗng theo quyết định trước đó).
4. Chưa có ô “nhập lại mật khẩu” ở form đăng ký — đã giảm thiểu bằng nút hiện/ẩn + hint độ dài tối thiểu.
