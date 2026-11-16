# Landing TN English — Art direction & Motion system

> Bổ sung cho `docs/landing-auth-design.md`. Ghi lại hướng thẩm mỹ, hệ chuyển động và các quyết định
> đã kiểm chứng trên trang landing công khai (`/`). Mọi token lấy từ `DESIGN.md` — không thêm màu mới.

## 1. Định vị sản phẩm & thông điệp

- Sản phẩm: luyện **nghe chép chính tả (dictation)**, **nói theo (shadowing)**, **từ vựng theo chủ đề**.
- Người dùng: người Việt tự học, phần lớn mở bằng điện thoại, học theo đoạn ngắn mỗi ngày.
- Thông điệp chính: _tiến bộ đến từ một vòng luyện tập nhỏ, lặp lại đều_ — không phải từ một khoá học dài.
- Mục tiêu chuyển đổi: bắt đầu học (đăng ký) hoặc khám phá từ vựng trước khi đăng nhập.

## 2. Ba hướng art direction đã cân nhắc

| Hướng                                  | Mô tả                                                                                                                               | Kết luận                                                                           |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **A. Editorial lấy âm thanh làm trục** | Nền sáng ấm giữ nguyên brand, typography Lexend cỡ lớn, dải sóng (waveform) là motif xuyên suốt, nhịp điệu section như một bản nhạc | **Chọn**                                                                           |
| B. Studio tối kiểu premium             | Nền `premium-dark`, ánh vàng, sản phẩm nổi như thiết bị                                                                             | Loại — vi phạm R10 (light-only) và lấn vai trò khối Premium                        |
| C. Arcade vui nhộn                     | Gradient rực, bubble, mascot                                                                                                        | Loại — lệch giọng điệu tự học điềm tĩnh; ngôn ngữ arcade đã thuộc khu game từ vựng |

**Hướng A** được chọn vì: motif âm thanh mô tả đúng bản chất sản phẩm (nghe → viết → nói), không cần
ảnh chụp giả, và tận dụng đúng thế mạnh token hiện có (surface ấm, brand-500, Lexend cho số liệu/nhịp).

### Tránh bố cục SaaS template

- Không lưới 3 card lặp lại nhiều lần: chỉ **một** lưới 3 hoạt động (có lý do nghiệp vụ), còn lại là
  bố cục bất đối xứng (hero 1.02fr/0.98fr, flow 2 cột lệch, tuần luyện tập dạng dải chip).
- Không bảng giá, không logo khách hàng, không card "testimonial" rời.

### Loại bỏ số liệu không kiểm chứng được

Trang cũ hiển thị `48k+ học viên`, `1.2k bài học`, `4.9★` và một testimonial. `auth-page.spec.ts`
đã có test khẳng định các số `48k`/`1.2k` **không** được render (tránh social proof bịa). Landing
được sửa theo cùng nguyên tắc: **bỏ toàn bộ số liệu và testimonial không có nguồn**, thay bằng
nội dung mô tả đúng cấu trúc sản phẩm (3 kỹ năng, 4 bước, gợi ý nhịp tuần có ghi rõ là minh họa).

## 3. Motion system

### 3.1 Token chuyển động (kế thừa DESIGN.md §1.9)

| Vai trò         | Giá trị                   | Dùng cho                             |
| --------------- | ------------------------- | ------------------------------------ |
| Micro           | `180ms` ease              | hover/focus màu, viền, opacity       |
| Base            | `200ms` ease              | transform hover card, magnetic reset |
| Reveal khối lớn | `700ms` `--ease-out-expo` | hero entrance, section reveal        |
| Stagger         | `70–90ms`                 | từ trong tiêu đề, card trong lưới    |
| Scrub           | `0.5–0.8`                 | timeline ghim theo scroll            |

Nguyên tắc: chỉ `transform`/`opacity`; không animate `width/height/top/left` (trừ chiều cao câu trả lời
FAQ dùng `::details-content`, có nhánh giảm chuyển động); ambient ≥ 6s; mọi thứ tắt dưới
`prefers-reduced-motion`.

### 3.2 Kiến trúc kỹ thuật

- `landing-motion.ts` — module độc lập, `createLandingMotion(root)` trả về hàm cleanup. Toàn bộ
  GSAP + ScrollTrigger nằm ở đây, component chỉ gọi trong `afterNextRender` và hủy trong `DestroyRef`.
- `gsap.matchMedia()` chia hai nhánh:
  - `(prefers-reduced-motion: no-preference)` → dựng timeline, ghim, scrub.
  - `(prefers-reduced-motion: reduce)` → chỉ đặt trạng thái cuối (`opacity: 1`, `y: 0`), không ghim.
- Không ghi signal trong callback GSAP (app chạy zoneless); trạng thái stage được điều khiển bằng
  thuộc tính `data-*` + class trên DOM, GSAP ghi trực tiếp.
- GSAP chỉ tồn tại trong lazy chunk `landing-page` — không tăng bundle khởi tạo.

### 3.3 Danh mục chuyển động (mỗi hiệu ứng có mục đích)

| #   | Chuyển động                                           | Mục đích                                       | Ghi chú kỹ thuật                                                |
| --- | ----------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------- |
| 1   | Hero: reveal từng từ có mask                          | Tạo nhịp đọc tiêu đề, hướng mắt                | `y: 110% → 0`, stagger 70ms, expo                               |
| 2   | Thanh tiến trình đọc trang                            | Cho biết còn bao xa                            | `scaleX` theo scroll, 2px                                       |
| 3   | **Dải sóng phản ứng vận tốc cuộn** (đặc trưng)        | Nối ẩn dụ âm thanh với hành vi người dùng      | Một biến `--energy` ghi bằng `quickSetter`; CSS lo phần còn lại |
| 4   | Nút "phát lại minh họa"                               | Người dùng chủ động xem lại, không loop vô tận | Timeline GSAP phát lại, có nhãn aria                            |
| 5   | Card hoạt động: spotlight theo con trỏ + reveal so le | Phản hồi tương tác, phân tầng nội dung         | `--mx/--my` + radial-gradient                                   |
| 6   | **Vòng luyện tập ghim theo scroll** (đặc trưng)       | Dạy quy trình sản phẩm bằng chính quy trình    | 1 pin + timeline scrub; mobile dùng sticky + trigger từng bước  |
| 7   | Tuần luyện tập tương tác                              | Minh họa thói quen, có thể bấm/chọn            | Nút thật, `aria-pressed`, không kéo thả                         |
| 8   | Nút magnetic (CTA hero + CTA cuối)                    | Tăng cảm giác "được mời gọi" ở hành động chính | `pointermove`, tối đa 6px, tắt trên thiết bị cảm ứng            |
| 9   | FAQ mở/đóng mượt + icon xoay                          | Giữ ngữ cảnh khi đọc                           | `::details-content` + `allow-discrete`, fallback tức thời       |
| 10  | Scrollspy cho nav                                     | Định vị trong trang dài                        | `aria-current="true"` theo section                              |

### 3.4 Accessibility

- Toàn bộ nội dung tồn tại trong DOM ở trạng thái cuối; chuyển động chỉ là lớp phủ.
- Câu minh họa đánh máy có bản `sr-only` đầy đủ để screen reader đọc một lần, phần động `aria-hidden`.
- Nút replay là `<button>` thật; chip ngày là `<button aria-pressed>`.
- Nhánh `reduce` không ghim và không ẩn nội dung; vẫn giữ focus-visible ring 2px brand-500.
- Mọi chuỗi qua Transloco VI/EN; không hard-code text.

## 4. Kết quả kiểm thử & QA trực quan

Kiểm thử tự động (`npx ng test --watch=false`):

- `landing-page.spec.ts` — 6 ca: điều hướng deep link `?auth=`, giữ `returnUrl`, chuyển hướng người đã đăng nhập,
  và hai ca mới: **không render số liệu bịa** (`48k`, `1.2k`, `4.9`), và **chip tuần luyện tập** đổi `aria-pressed` +
  nội dung chi tiết khi click.
- `landing-motion.spec.ts` — 3 ca khoá hai hợp đồng dễ vỡ: nhánh `prefers-reduced-motion: reduce` không được ẩn/
  ghim bất kỳ phần tử nào; nhánh chuyển động phải thực sự chạy `paint()` của vòng luyện tập (bước 1 active, chip trạng thái
  thứ nhất sáng, từ chưa gõ ở trạng thái `is-pending`); và thiếu hook `data-flow-stage` thì vẫn phải chạy tiếp.

QA trực quan bằng trình duyệt nhúng của Orca (`orca tab create` / `orca viewport` / `orca screenshot` / `orca eval`):

| Vòng | Phát hiện                                                                                                                                                                                                                                                                           | Xử lý                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Lỗi TDZ `demoPlay` làm toàn bộ motion sau hero không dựng; hook `data-flow-stage` bị thiếu nên vòng luyện tập không chạy; dải sóng là các "viên thuốc" ngang; tiêu đề hero/FAQ gãy dòng để lại một từ lẻ; card vòng luyện tập có khoảng trống lớn và nhãn trạng thái nằm ngoài card | Sửa thứ tự khai báo, thêm hook, tái thiết kế dải sóng thành 36 thanh dọc 3px, thêm `text-wrap: balance` và giảm cỡ tiêu đề hero, chuyển khối trạng thái vào trong card, giảm `min-height`                                                                                                                                                                                                                                                          |
| 2    | Nút CTA hero bị rớt icon mũi tên xuống dòng (thiếu `inline-flex`); trên mobile card minh họa nằm dưới cả 4 bước nên bị đẩy khỏi màn hình; từ chưa gõ để lại khoảng trắng                                                                                                            | `.landing-cta` thành `inline-flex` + `white-space: nowrap`; đảo thứ tự card lên trước trên mobile; từ chưa gõ hiển thị dạng pill mờ `is-pending`                                                                                                                                                                                                                                                                                                   |
| 3    | Trên mobile card dính chồng lên danh sách bước (cả hai lớp không đọc được); timecode `0:08` đè lên dải sóng; nút "Phát lại minh họa" gãy dòng                                                                                                                                       | Card mobile thành panel `sticky` đục, `z-index: 5`, nền `surface`; `.flow-grid` dùng `flex` dưới 1024px để phần tử sticky có không gian trượt; khoảng cách thanh sóng co theo viewport (`clamp`) + `overflow: hidden`; nút replay `white-space: nowrap` và hàng chân cho phép wrap                                                                                                                                                                 |
| 4    | Ảnh chụp mobile cho thấy hai dòng trạng thái chồng chữ trong card ("hai lớp giành chỗ")                                                                                                                                                                                             | Truy vết bằng số đo thay vì đoán: khối `.flow-states` đổi chiều cao theo từng bước (hint dài/ngắn) → layout shift → trigger từng bước tự kích lại (vòng lặp phản hồi) → chip cũ mờ dở thì chip mới đã bật. Sửa: `.flow-states` thành khung **chiều cao cố định** với chip `position: absolute` (không còn phụ thuộc nội dung), bỏ hẳn transition opacity của chip, và thay 4 trigger chồng nhau bằng **một** trigger đọc hình học trong `onUpdate` |
| 5    | Xác nhận lại sau sửa                                                                                                                                                                                                                                                                | Card giữ nguyên chiều cao 499px ở cả 4 bước; mỗi thời điểm chỉ 1 chip hiển thị; quét cuộn 60px cho chuỗi 01→02→03→04 tuần tự; đứng yên 4 giây không tự đổi bước                                                                                                                                                                                                                                                                                    |

Ba lỗi chỉ lộ ra khi đo bằng số liệu (không thấy bằng ảnh chụp):

1. `order: -1` ban đầu áp cho mọi kích thước, sẽ đảo cột desktop (card sang trái) — đã giới hạn trong `max-width: 1023px`.
2. `glide(index + 0.999)` truyền **chỉ số bước** vào hàm `paint()` vốn nhận **tiến độ 0–1**, nên mobile luôn nhảy tới bước 4 — đã chuẩn hoá `(index + 0.999) / 4`.
3. Vạch kích hoạt bước trên mobile được tính từ chiều cao thật của card (`max(cardHeight + 112, innerHeight - 110)`) để bước chuyển trạng thái khi nó đã nằm trong dải nhìn thấy, không phải khi còn bị card che.

**Bài học giữ lại:** với hiệu ứng do cuộn, **nội dung đổi trạng thái không được làm đổi chiều cao khối** — nếu không, layout shift + scroll anchoring sẽ tạo vòng lặp tự kích. Và kiểu "mỗi item một trigger range" rất dễ chồng nhau; một trigger đọc hình học trong `onUpdate` thì đơn điệu và ổn định hơn.

Kiểm tra bằng số liệu trên trang thật (1440/1024/768/390):

- Không có tràn ngang ở mọi breakpoint (`scrollWidth <= innerWidth`).
- Pin chỉ bật từ 1024px; dưới ngưỡng đó `.flow-stage` là `sticky` và `top: 88px`.
- 4 giai đoạn của vòng luyện tập chạy đúng theo cuộn: counter 01→04, số từ hiện dần 0→5, `is-flagged` + khối sửa lỗi xuất hiện ở bước 3, `is-said` + mic ở bước 4, thanh rail đạt 100%.
- `clientHeight === scrollHeight` trong thân card ⇒ không còn khoảng trống chết.
- Deep link `/?auth=login` vẫn mở dialog PrimeNG đúng (864×586, không tràn viewport).
- Đổi ngôn ngữ VI→EN dựng lại motion trên DOM mới: không lỗi console, hero hiện đủ, pin được tạo lại, copy đổi đúng.
- Bundle: chunk lazy `landing-page` 285 kB thô / **76 kB gzip** (GSAP + ScrollTrigger nằm trong chunk lazy, không vào bundle khởi tạo); cảnh báo ngân sách bundle khởi tạo 715 kB là **có từ trước**, không đổi sau thay đổi này.
- Bộ test đầy đủ: `41 file / 244 test PASS`; riêng landing + landing-motion: 10 test PASS.
