# DESIGN.md — Design System TN English (AI Compliance Spec)

> **Nguồn chuẩn duy nhất cho UI FE.** Đọc toàn bộ trước khi viết bất kỳ dòng UI nào (template, component CSS, animation).
> Mọi PR vi phạm token/quy tắc bị reject ở review UI.
>
> Phiên bản **2.0.0** · Cập nhật 2026-11 · Stack: Angular 21.2 · Tailwind CSS v4 · PrimeNG 21 · @jsverse/transloco · GSAP 3.15.
>
> Nguồn token: `src/styles.css` (`@theme` + `@layer base :root`). Tài liệu này **được kiểm tra tự động** bằng
> `npm run lint:design` — khối `:root` ở §1 phải khớp từng giá trị với `styles.css` (lỗi E2), và mọi `var(--x)` trong
> code phải tồn tại (lỗi E1).
>
> Tham chiếu chuẩn nghề: WCAG 2.2 (tương phản, target size, focus), Refactoring UI (thang màu/type/spacing),
> Material 3 (vai trò màu, label-small 11px), Nathan Curtis — EightShapes (token tier), IBM Carbon (motion), Nielsen heuristics.

---

## 0. Quy tắc vàng — digest

| #   | Quy tắc                               | Tóm tắt thi hành                                                                                                                                                                                                                    |
| --- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | **Token-only**                        | Màu chỉ qua `var(--color-...)`. CẤM hex thô trong template & component CSS (ngoại lệ duy nhất: §2.6 KPI gradient + §1.5 chart, chỉ trong `admin-dashboard-page.css`). CẤM fallback hex trong `var(--x, #hex)` — token luôn tồn tại. |
| R2  | **Idiom utility chuẩn**               | `text-[var(--color-on-surface-muted)]`, `bg-[var(--color-surface)]`, `border-[var(--color-outline)]`. Không tạo class CSS mới cho việc utility đã làm được.                                                                         |
| R3  | **Focus-visible & Single Ring**       | `outline 2px brand-500` + glow; viền ôm theo bo góc tự nhiên. Trong `.field`: container nhận viền/glow, input con headless.                                                                                                         |
| R4  | **Target size tách khỏi visual size** | 4 bậc: Hero 48–56 · Primary 44–48 · Default/Admin 36–40 · Compact 28–32px (+ `before:-inset-2`). CẤM ép 44px toàn cục lên `<button>`.                                                                                               |
| R5  | **Reduced-motion**                    | Animation/transition mới phải được tắt trong khối `@media (prefers-reduced-motion: reduce)` của `styles.css`.                                                                                                                       |
| R6  | **tabular-nums**                      | KPI, bảng số, giá, thời lượng, điểm, đồng hồ đếm.                                                                                                                                                                                   |
| R7  | **Semantic chỉ cho trạng thái**       | `danger/success/warning/info` chỉ cho feedback & trạng thái. CẤM `rose-*` (gần brand hồng), CẤM `slate/gray/zinc` (lệch tông ấm).                                                                                                   |
| R8  | **Cascade Layers**                    | Mọi rule toàn cục nằm trong `@theme` / `@layer base` / `@layer components` / `@utility`. Vendor ng-select ở layer `primeng`, adapter ở `components`.                                                                                |
| R9  | **i18n transloco**                    | Mọi chuỗi UI qua transloco; không hard-code, không `t('key') \|\| 'fallback'`.                                                                                                                                                      |
| R10 | **Light-only + isolation**            | `color-scheme: light`; field trong glass/aurora dùng `isolation: isolate`.                                                                                                                                                          |
| R11 | **Form Controls**                     | Pattern A wrapper `.field` (con headless) · Pattern B standalone `field-control`. CẤM `.field` trên `<input>`.                                                                                                                      |
| R12 | **Tương phản**                        | Chữ thường ≥ 4.5:1, chữ lớn (≥ 18.66px bold / 24px) và icon/viền mang nghĩa ≥ 3:1. Xem bảng §1.9 — chỉ dùng cặp đã ✅.                                                                                                              |
| R13 | **Icon**                              | Icon UI dùng `<app-stroke-icon>` (SVG, stroke 2, currentColor). CẤM emoji làm icon. Icon trang trí cạnh text: `aria-hidden` (component đã gắn sẵn).                                                                                 |
| R14 | **Cỡ chữ sàn**                        | Văn bản đọc liền mạch ≥ `text-xs` (12px). `text-2xs` (11px) CHỈ cho badge/kbd/eyebrow/nhãn trục. CẤM `text-[9px]`, `text-[10px]`, `text-[0.6rem]`…                                                                                  |

---

## 1. Design tokens — byte-exact (được lint E2 kiểm tra)

Tier 1 (primitive) khai báo ở `@theme` → Tailwind sinh utility & CSS var. Tier 2 (shadow/motion/focus) ở `@layer base :root`.
**AI PHẢI copy giá trị từ đây, không tự suy ra màu mới. Muốn thêm token: thêm vào `styles.css` + bảng này trong cùng PR.**

```css
:root {
  --font-sans: 'Inter', ui-sans-serif, system-ui, sans-serif;
  --font-display: 'Lexend', 'Inter', ui-sans-serif, sans-serif;
  --font-ipa: 'Noto Sans', 'Inter', ui-sans-serif, sans-serif;
  --color-brand-50: #fff1f7;
  --color-brand-100: #ffe9f0;
  --color-brand-200: #ffcfdf;
  --color-brand-300: #ffa6c3;
  --color-brand-400: #ff6ea0;
  --color-brand-500: #d92d7d;
  --color-brand-600: #b8205f;
  --color-brand-700: #94174a;
  --color-gold-400: #facc15;
  --color-gold-500: #eab308;
  --color-gold-600: #ca8a04;
  --color-gold-700: #8f5a06;
  --color-premium-dark: #0a0a0a;
  --color-premium-surface: #111113;
  --color-premium-muted: #a1a1aa;
  --color-accent-violet: #b18cff;
  --color-danger-50: #fef2f2;
  --color-danger-100: #fee2e2;
  --color-danger-200: #fecaca;
  --color-danger-300: #fca5a5;
  --color-danger-500: #dc2626;
  --color-danger-600: #b91c1c;
  --color-danger-700: #991b1b;
  --color-success-50: #ecfdf5;
  --color-success-100: #d1fae5;
  --color-success-200: #a7f3d0;
  --color-success-500: #10b981;
  --color-success-700: #047857;
  --color-warning-50: #fffbeb;
  --color-warning-100: #fef3c7;
  --color-warning-200: #fde68a;
  --color-warning-500: #f59e0b;
  --color-warning-700: #b45309;
  --color-info-50: #eff6ff;
  --color-info-100: #dbeafe;
  --color-info-200: #bfdbfe;
  --color-info-500: #3b82f6;
  --color-info-700: #1d4ed8;
  --color-surface: #faf8f9;
  --color-surface-container: #ffe9f0;
  --color-surface-bright: #ffffff;
  --color-surface-muted: #f3eef0;
  --color-on-surface: #211a1c;
  --color-on-surface-muted: #6c5b5f;
  --color-outline: #857377;
  --color-scrim: rgba(33, 26, 28, 0.4);
  --text-2xs: 0.6875rem;
  --radius-token: 12px;
  --hairline: rgba(133, 115, 119, 0.18);
  --hairline-strong: rgba(133, 115, 119, 0.24);
  --shadow-glow: 0 18px 60px -20px rgba(217, 45, 125, 0.45);
  --shadow-card: 0 30px 80px -30px rgba(33, 26, 28, 0.18);
  --shadow-card-hover: 0 20px 40px -20px rgba(33, 26, 28, 0.12);
  --shadow-toast: 0 4px 24px -4px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.06);
  --shadow-admin-surface: 0 20px 50px -36px rgba(33, 26, 28, 0.12);
  --focus-ring-glow: 0 0 0 4px rgba(217, 45, 125, 0.16);
  --focus-ring-field: 0 0 0 4px rgba(217, 45, 125, 0.15);
  --ease-out-expo: cubic-bezier(0.22, 1, 0.36, 1);
  --duration-micro: 180ms;
  --duration-base: 200ms;
  --duration-tab: 450ms;
  --duration-rise: 700ms;
}
```

Ngoài ra `--color-google-{blue,green,yellow,red}` chỉ dùng cho logo Google (brand guideline của Google), không làm màu UI.

Font load qua Google Fonts trong `src/index.html` — không import font local.

### 1.1 Thang brand — vai trò

| Token                     | Vai trò được phép                                                    | CẤM                                     |
| ------------------------- | -------------------------------------------------------------------- | --------------------------------------- |
| `brand-50` / `brand-100`  | nền nhấn, hover nền, selected nền                                    | chữ                                     |
| `brand-200` / `brand-300` | viền hover/selected, chữ **trên nền tối**                            | chữ trên nền sáng                       |
| `brand-400`               | điểm gradient trang trí, progress fill                               | nền có chữ trắng (2.63:1)               |
| `brand-500`               | **CORE**: nền nút chính, focus ring, icon active, chữ ≥ 18.66px bold | chữ thường < 18px (4.30:1 trên surface) |
| `brand-600`               | **chữ/link brand mặc định**, hover nền nút                           | —                                       |
| `brand-700`               | chữ đậm trên brand-50/100, hover của nền brand-600                   | —                                       |

### 1.2 Gold & Premium

| Token                                                | Vai trò                                                                                |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `gold-400` / `gold-500`                              | icon, fill, chấm trang trí, viền premium; chữ **trên nền tối**                         |
| `gold-600`                                           | fill/icon trên nền sáng — **không dùng làm chữ** (2.94:1)                              |
| `gold-700`                                           | **chữ vàng trên nền sáng** (≥ 5:1 trên white/surface/brand-50/brand-100/tint gold 18%) |
| `premium-dark` / `premium-surface` / `premium-muted` | khối premium nền tối; chữ phụ dùng `premium-muted` (7.7:1)                             |

### 1.3 Surface

| Token                          | Dùng cho                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| `surface` `#faf8f9`            | nền trang (trung tính ấm; brand chỉ là điểm nhấn, tỉ lệ ~60/30/10)                    |
| `surface-bright` `#ffffff`     | card, toast, dialog, input                                                            |
| `surface-muted` `#f3eef0`      | icon tile trung tính, chip trung tính, track, hover xám (thay `slate-100`/`gray-100`) |
| `surface-container` `#ffe9f0`  | khối nhấn hồng (= brand-100)                                                          |
| `on-surface`                   | chữ chính (16:1)                                                                      |
| `on-surface-muted`             | chữ phụ (≥ 5.5:1 trên mọi surface)                                                    |
| `outline`                      | viền control (input/select — 4.4:1, đạt 3:1 non-text)                                 |
| `hairline` / `hairline-strong` | viền trang trí card/divider (không mang nghĩa)                                        |
| `scrim`                        | nền mờ dialog                                                                         |

### 1.4 Semantic feedback — CHỈ cho trạng thái (R7)

Mỗi thang theo cùng quy ước: **50 = nền · 100 = nền chip/badge đậm hơn · 200 = viền · 500 = icon/fill/progress · 600–700 = chữ** (chữ 700 đạt ≥ 4.5:1 trên cả nền 50 và 100).

Premium/gói trả phí dùng **gold**, không dùng warning: nền `gold-400` + chữ `on-surface` (11:1), hoặc nền `warning-50/100` + chữ `gold-700`.

| Trạng thái | Nền          | Viền          | Icon/fill     | Chữ                                          |
| ---------- | ------------ | ------------- | ------------- | -------------------------------------------- |
| Error      | `danger-50`  | `danger-200`  | `danger-500`  | `danger-600` (5.9:1) · nền tối: `danger-300` |
| Success    | `success-50` | `success-200` | `success-500` | `success-700` (5.2:1)                        |
| Warning    | `warning-50` | `warning-200` | `warning-500` | `warning-700` (4.8:1)                        |
| Info       | `info-50`    | `info-200`    | `info-500`    | `info-700` (6.2:1)                           |

- Luôn kèm icon hoặc chữ — **không truyền nghĩa chỉ bằng màu** (WCAG 1.4.1, người mù màu đỏ–lục ~8% nam giới).
- CẤM `rose-*` cho lỗi (quá gần brand hồng). CẤM palette Tailwind trần (`red-500`, `green-600`…) trong code mới.
- Accent trang trí `accent-violet` chỉ cho aurora/orb, không làm nền chữ.

### 1.5 Chart (admin) — ngoại lệ R1

Cặp sáng/tối: emerald `#10b981`/`#047857`, amber `#f59e0b`/`#b45309`, slate `#64748b`/`#6b7280`, draft `#cbd5e1`. Chỉ trong `admin-dashboard-page.css`.

### 1.6 Typography

| Font                  | Dùng cho                          |
| --------------------- | --------------------------------- |
| `font-sans` Inter     | body, form, UI mặc định           |
| `font-display` Lexend | tiêu đề, số liệu lớn, nhãn nút    |
| `font-ipa` Noto Sans  | IPA, phiên âm (class `.font-ipa`) |

**Type scale (chỉ dùng các bậc này):**

| Bậc     | Utility                      | px    | Dùng cho                                           |
| ------- | ---------------------------- | ----- | -------------------------------------------------- |
| Micro   | `text-2xs`                   | 11    | badge, kbd, eyebrow, nhãn trục — **sàn tuyệt đối** |
| Caption | `text-xs`                    | 12    | meta, helper text, chip                            |
| Small   | `text-sm`                    | 14    | UI mặc định, bảng, form                            |
| Body    | `text-base`                  | 16    | đoạn văn, nội dung học (line-height 1.6)           |
| Lead    | `text-lg`                    | 18    | subtitle                                           |
| H3      | `text-xl`                    | 20    | tiêu đề card                                       |
| H2      | `text-2xl` / `.text-title`   | 24–28 | tiêu đề section                                    |
| H1      | `text-3xl` / `.text-display` | 30–40 | tiêu đề trang                                      |

- Câu tiếng Anh cần nghe/chép/đọc: ≥ `text-base`, ưu tiên `text-lg`.
- Độ dài dòng văn bản: `max-w-prose` (~65 ký tự).
- Eyebrow in hoa: hạn chế — chữ Việt in hoa có dấu khó đọc; nếu dùng, `tracking` ≤ `0.08em`.
- Số liệu: `tabular-nums` (R6).

### 1.7 Spacing (thang 4px — Tailwind mặc định)

Chỉ dùng bậc: `1 (4) · 2 (8) · 3 (12) · 4 (16) · 6 (24) · 8 (32) · 12 (48) · 16 (64) · 24 (96)`. Tránh `2.5`, `3.5`, `[13px]`…

| Cấp                               | Giá trị                       |
| --------------------------------- | ----------------------------- |
| Trong control (icon ↔ chữ)        | `gap-2`                       |
| Trong card                        | `p-4` (mobile) / `p-6` (≥ sm) |
| Giữa phần tử trong nhóm           | `gap-3` / `gap-4`             |
| Giữa các nhóm/section trong trang | `gap-8` / `mt-8`              |
| Section landing                   | `py-16` → `py-24`             |

### 1.8 Radius

| Token                               | Giá trị | Dùng cho                                          |
| ----------------------------------- | ------- | ------------------------------------------------- |
| `rounded-lg`                        | 8px     | chip vuông, kbd, nút compact, icon tile nhỏ       |
| `rounded-[12px]` = `--radius-token` | 12px    | **mặc định**: field, card app, toast, banner, nút |
| `rounded-2xl`                       | 16px    | card lớn, empty state, dialog nội dung            |
| `rounded-3xl`                       | 24px    | admin surface, dialog lớn                         |
| `rounded-full`                      | 9999px  | pill, badge, avatar, nút tròn                     |

CẤM thêm bậc mới (`[10px]`, `[14px]`, `[20px]`…) trong code mới; code cũ migrate dần về bảng này.

### 1.9 Bảng tương phản đã kiểm (R12)

| Cặp                                                         | Tỉ lệ                 | Dùng được cho                               |
| ----------------------------------------------------------- | --------------------- | ------------------------------------------- |
| `on-surface` / `surface`                                    | 16.2                  | ✅ mọi chữ                                  |
| `on-surface-muted` / white · surface · brand-50 · brand-100 | 6.4 · 6.0 · 5.8 · 5.5 | ✅ mọi chữ                                  |
| `brand-600` / surface · brand-100                           | 5.8 · 5.3             | ✅ mọi chữ — **chữ/link brand mặc định**    |
| `brand-700` / brand-100                                     | 7.3                   | ✅ mọi chữ                                  |
| white / `brand-600`                                         | 6.2                   | ✅ nút                                      |
| white / `brand-500`                                         | 4.54                  | ⚠️ vừa đạt — chỉ nút có chữ ≥ 14px semibold |
| `brand-500` / surface                                       | 4.30                  | ❌ chữ thường · ✅ chữ lớn, icon            |
| white / `brand-400`                                         | 2.63                  | ❌                                          |
| `gold-600` / white                                          | 2.94                  | ❌ chữ · ⚠️ icon lớn                        |
| `gold-700` / white                                          | 5.8                   | ✅                                          |
| `outline` / white                                           | 4.45                  | ✅ viền control (≥ 3:1)                     |
| `hairline` / white                                          | ~1.3                  | chỉ trang trí, không cho viền control       |

### 1.10 Elevation

| Token                    | Dùng cho                        |
| ------------------------ | ------------------------------- |
| `--shadow-glow`          | CTA brand, hover nút chính      |
| `--shadow-card`          | hero card, flashcard, dialog    |
| `--shadow-card-hover`    | card app, dropdown              |
| `--shadow-admin-surface` | panel admin, thanh công cụ game |
| `--shadow-toast`         | toast                           |

### 1.11 Motion

| Loại                         | Token / thông số                                                   |
| ---------------------------- | ------------------------------------------------------------------ |
| Micro (màu, viền, opacity)   | `--duration-micro` 180ms ease                                      |
| Base (transform, hover card) | `--duration-base` 200ms                                            |
| Accordion / reveal           | 300ms ease                                                         |
| Tab indicator                | `--duration-tab` + `--ease-out-expo`                               |
| Rise entrance                | `--duration-rise` expo · delay 0.08/0.16/0.24s                     |
| Toast in/out                 | 320ms expo-out / 280ms                                             |
| Ambient (orb, ctaShift)      | ≥ 6s — **chỉ landing/auth**, CẤM trong màn hình học (gây phân tâm) |

Nguyên tắc: phản hồi tương tác ≤ 200ms; khối lớn dùng expo-out (không nảy); exit nhanh hơn enter; R5 bắt buộc.

### 1.12 Z-index

| Lớp                     | Utility              |
| ----------------------- | -------------------- |
| Nội dung nổi trong card | `z-10`               |
| Sticky header / toolbar | `z-20`               |
| Drawer / sidebar mobile | `z-30`, scrim `z-40` |
| Dialog, modal           | `z-50`               |
| Toast                   | `z-[60]`             |

---

## 2. Component contracts

### 2.1 Buttons (theo bậc R4)

| Class               | Bậc          | Thông số                                                                                                                          |
| ------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `cta-glow`          | Hero 48–56px | gradient brand 600→500→700, `ctaShift` 6s, `shadow-glow`, radius 12px. **Một CTA/trang**, chỉ cho chuyển đổi (đăng ký, nâng cấp). |
| `btn-primary`       | Primary 44px | bg `brand-500` → hover `brand-600` + `-1px` + glow, radius 12px, Lexend 600, disabled opacity .55                                 |
| `admin-dash-btn`    | Default 40px | radius 12px, vùng admin                                                                                                           |
| `btn-table`         | Compact 32px | pill, `::before` nới vùng chạm; biến thể `-warning/-success/-danger` chỉ cho hành động mang trạng thái                            |
| `pButton` (PrimeNG) | theo `size`  | màu đã map token trong `core/config/primeng.config.ts`                                                                            |

Thứ bậc: tối đa **1 nút primary** mỗi nhóm hành động. **Nút hành động phụ phải có viền nhìn rõ**, dùng PrimeNG `severity="secondary" [outlined]="true"` hoặc `.btn-secondary` (40px); biến thể `.btn-secondary-compact` giữ visual 32px và nới vùng chạm bằng pseudo-element. Không dùng kiểu chỉ chữ cho Hủy, Đóng, Thử lại, tải mẫu, chỉnh sửa hoặc chia sẻ. Hành động nguy hiểm dùng chữ/viền `danger-600` (`.btn-secondary-danger` hoặc PrimeNG outlined danger); nút xác nhận phá huỷ mới dùng nền `danger-600`. Liên kết điều hướng, tab, menu, nút icon và control media vẫn giữ contract riêng, không ép thành nút có viền hàng loạt. Nhãn UI viết đầy đủ “và” / “and”, không viết tắt bằng `&`.

### 2.2 Form controls (R11)

- **Pattern A** `.field`: container `rgba(255,255,255,.85)`, viền `outline`, radius 12px, `min-h-11`; `:focus-within` → viền `brand-500` + `--focus-ring-field`. Con: `w-full bg-transparent outline-none border-none shadow-none`.
- **Pattern B** `field-control`: input/textarea độc lập tự sở hữu viền + ring qua `:focus-visible`; dropdown dùng contract §2.2.1.
- Label luôn hiển thị phía trên (không dùng placeholder thay label). Lỗi: chữ `danger-600` dưới field + `aria-describedby`, viền `danger-600`; placeholder giữ màu muted.
- Ô text/textarea trống có gợi ý ngắn, cụ thể qua Transloco (ví dụ nội dung, định dạng hoặc hành vi khi để trống); gợi ý không phải giá trị mặc định và không thay hướng dẫn bắt buộc. Dropdown chưa chọn có lời mời chọn đúng ngữ cảnh. Không thêm placeholder cho checkbox, file, range, ô readonly đã có dữ liệu hoặc ngày native; không ghi đè giá trị để tạo cảm giác đã điền.

```html
<label for="email" class="mb-1.5 block text-sm font-medium text-[var(--color-on-surface)]"
  >{{ t('auth.email') }}</label
>
<div class="field flex min-h-11 items-center gap-2 px-4">
  <input
    id="email"
    type="email"
    class="w-full border-none bg-transparent text-sm shadow-none outline-none"
  />
</div>
```

### 2.2.1 Dropdown chọn giá trị — chuẩn thống nhất toàn ứng dụng

- Dùng `ng-select` cho bộ lọc, form và dropdown chọn trang/số dòng; không dùng native `<select>` hoặc `p-select` song song.
- Trigger mặc định **40px**, bo **12px** (`--radius-token`), viền `outline`; popup bo **12px**, viền `hairline-strong`, shadow `--shadow-card-hover`, cách trigger **8px**; option cao tối thiểu **36px**, bo **8px**.
- Hover dùng `surface-muted`; selected dùng `brand-50` / `brand-700`; option focused có viền trong brand-500; trigger sở hữu một focus ring `--focus-ring-field`; disabled không tương tác.
- Gắn label bằng `labelForId` hoặc `ariaLabel`, giữ Arrow/Enter/Escape/Tab của thư viện; dùng `DropdownDefaultsDirective` để dịch thông báo/ARIA và đưa popup ra body tránh clipping.
- Vendor theme nhập bằng `@import ... layer(primeng)` trong `styles.css`; adapter nằm trong `@layer components`, không thêm override unlayered.

### 2.3 Banner (đã có trong `styles.css`)

`banner-error` · `banner-success` · `banner-warning` · `banner-info` — radius 12px, `px-4 py-3`, `text-sm` 500, màu theo §1.4.
Lỗi: `role="alert"`; thông tin: `role="status"`. Có nút thử lại khi lỗi có thể khôi phục.

```html
<div class="banner-error" role="alert">
  <p>{{ t('vocabNext.errors.generic') }}</p>
  <button type="button" class="btn-primary mt-3">{{ t('common.retry') }}</button>
</div>
```

### 2.4 Segmented

App: `grid grid-cols-2 rounded-[12px] bg-white/70 p-1`, active `bg-[var(--color-brand-500)] text-white`. Admin: `.admin-segmented`.

### 2.5 Cards

| Tầng            | Class                   | Dùng cho                                                              |
| --------------- | ----------------------- | --------------------------------------------------------------------- |
| App card        | `.app-card`             | list, form, nội dung chính (bg bright, hairline, `shadow-card-hover`) |
| Dashboard shell | `.dashboard-card-shell` | khối dashboard (radius 22px)                                          |
| Admin surface   | `.admin-surface-card`   | panel admin                                                           |

Card cả khối bấm được: dùng `<a>`/`<button>` bọc toàn card, hover `-translate-y-0.5` + shadow, focus ring theo R3.

### 2.6 KPI gradient (admin) — ngoại lệ R1

`kpi-brand` `#9d174d→#db2777` · `kpi-premium` `#92400e→#b45309` · `kpi-success` `#047857→#0f766e` · `kpi-violet` `#5b21b6→#be185d`. Chữ trắng.

### 2.7 Toast

Fixed bottom-right, 300–380px, radius 12px, bg `surface-bright`, `--shadow-toast`. 4 variant màu theo §1.4 (viền 200, icon nền 50 + glyph 700, progress 500).

### 2.8 Nav

Item active: nền `brand-50`, chữ `brand-600`, icon `brand-500`, `aria-current="page"`. Hover: nền `brand-50`, chữ `brand-600`.

### 2.9 Pills / badge

Nền `*-50` hoặc tint 10–18% + chữ `*-700` (semantic) / `brand-600` (brand) / `gold-700` (premium); `rounded-full`, `text-2xs`–`text-xs`.

### 2.10 Skeleton (đã có trong `styles.css`)

`.skeleton` (+ `.skeleton-line`, `.skeleton-avatar`): shimmer 1.6s, tắt khi reduced-motion. Khối cha `aria-busy="true"`; skeleton phải giống layout thật để không nhảy layout.

### 2.11 Empty state

Icon tile 56px (`rounded-2xl bg-[var(--color-brand-50)] text-[var(--color-brand-600)]` + `<app-stroke-icon>` 28px) → tiêu đề `text-lg` 600 → mô tả `text-sm` muted `max-w-md` → (tuỳ chọn) 1 hành động chính.

### 2.12 Icon (R13)

`<app-stroke-icon name="..." iconClass="h-5 w-5" />` — SVG 24-grid, stroke 2, `currentColor`, tự `aria-hidden`.
Kích thước: 16 (`h-4`) trong chip/nút compact · 20 (`h-5`) mặc định · 24 (`h-6`) nav · 28 (`h-7`) empty state.
Icon đứng một mình trong nút: nút phải có `aria-label` (qua transloco). Thiếu icon → thêm `@case` vào `shared/components/stroke-icon` (nguồn Lucide, giữ stroke 2).

### 2.13 Pattern riêng cho app học tiếng Anh

| Pattern                                                        | Quy tắc                                                                                                                                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Đúng / sai / gần đúng** (dictation diff, quiz, chip phát âm) | Đúng = success · Sai = danger · Gần đúng/thiếu = warning · Thừa = surface-muted. **Luôn kèm dấu ✓ / ✗ / ⚠ hoặc gạch chân/gạch ngang** — không chỉ dựa vào màu. Chữ trên tint dùng bậc 700. |
| **Điểm phát âm**                                               | ≥ 80 good (success) · 60–79 mid (warning) · < 60 low (danger) — hàm `scoreTone()`. Hiển thị số + nhãn chữ.                                                                                 |
| **Audio player**                                               | Nút play 44–48px (Primary); replay/speed là Compact. Phím tắt hiển thị bằng `<kbd>` `text-2xs`. Tốc độ dạng segmented pill.                                                                |
| **Tiến độ / streak / XP**                                      | Progress bar `h-2 rounded-full`, track `surface-muted`, fill brand 400→600; số `tabular-nums`; có `role="progressbar"` + `aria-valuenow`.                                                  |
| **Hoàn thành bài**                                             | Icon tile `trophy`/`party` + tiêu đề + tóm tắt số liệu + 1 CTA tiếp tục. Không confetti chạy khi reduced-motion.                                                                           |
| **Microcopy**                                                  | Giọng khích lệ, ngắn, xưng "bạn"; lỗi nói rõ chuyện gì xảy ra + làm gì tiếp. Viết cả `vi.json` và `en.json`.                                                                               |

---

## 3. Layout

### 3.1 Frame

- Trang app có sidebar (`app-home-sidebar`): dùng `.learner-page` rộng theo vùng làm việc, bám trục trái sau sidebar, không `mx-auto`/`max-width` ở khung trang. Lề 16px mobile · 24px từ sm · 32px từ lg; khoảng trên 24/32px, dưới 48px.
- Thư viện dùng `.learner-grid`: cột tự thích ứng tối thiểu 240px, gap 24px; không ép số cột theo viewport khi sidebar làm hẹp nội dung.
- Form/setup giới hạn chiều rộng bên trong và căn trái. Bài đọc giới hạn dòng; flashcard/game giữ tác vụ tập trung ở giữa, header/tiến độ theo trục chung. Dictation/Shadowing co giãn với panel câu bên phải trên desktop, xếp dọc trên mobile.
- Landing/marketing: container 1280px, section `py-16 lg:py-24`, `px-6`.
- Nền auth/landing: `surface` + `aurora-bg` + tối đa 2 orb; panel nổi `.glass`. **Không dùng aurora/orb trong màn hình học.**

### 3.2 Breakpoints — chỉ dùng mặc định Tailwind

`sm 640 · md 768 · lg 1024 · xl 1280 · 2xl 1536`. CẤM media query tự đặt (600, 900…) trong code mới. Thiết kế mobile-first, kiểm tra ở 375px.

### 3.3 Mobile

- Header/topbar mobile 56–64px; header desktop landing 80px (`scroll-padding-top: 6rem` đã đặt).
- Sidebar → drawer dưới `lg`, có scrim + đóng bằng Esc + trả focus.
- Không có nội dung nằm dưới sticky bar (WCAG 2.4.11).

---

## 4. Quy tắc chi tiết

**R1–R11** như digest §0. Bổ sung:

- **R3 focus** mặc định nằm trong `@layer base` → utility `focus-visible:ring-*` và component CSS ghi đè được, không cần `!important`.
- **R4** Compact control mở rộng vùng chạm: `relative before:absolute before:-inset-2 before:content-['']`.
- **R5** Danh sách class đã được tắt nằm trong khối reduced-motion cuối `styles.css` — thêm class mới vào đó.
- **R8** Thứ tự layer: `theme, base, primeng, components, utilities` (PrimeNG cấu hình `cssLayer` cùng thứ tự).

---

## 5. Do / Don't

- ✓ `text-[var(--color-brand-600)]` cho link/chữ brand · ✗ `text-[var(--color-brand-500)]` cho chữ nhỏ.
- ✓ `text-[var(--color-gold-700)]` cho chữ vàng · ✗ `gold-600` làm chữ.
- ✓ `bg-[var(--color-danger-50)] text-[var(--color-danger-600)]` · ✗ `bg-rose-50 text-rose-700`, `bg-red-50`.
- ✓ `bg-[var(--color-surface-muted)]` · ✗ `bg-slate-100`, `text-slate-500`.
- ✓ `<app-stroke-icon name="headphones" />` · ✗ `🎧` làm icon.
- ✓ `text-2xs` cho badge · ✗ `text-[10px]`.
- ✓ `{{ t('common.retry') }}` · ✗ `{{ t('common.retry') || 'Thử lại' }}`.
- ✓ `var(--color-surface-bright)` · ✗ `var(--color-surface-bright, #fff)`.
- ✗ Copy pattern `.landing-*` sang trang app.

---

## 6. Ngoại lệ đã biết & nợ kỹ thuật

| Mục                                                              | Trạng thái                                                                                                                                                     |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adapter ng-select trong `styles.css`                             | Đã chuẩn hóa: vendor theme ở layer `primeng`, adapter ở layer `components`; không còn ngoại lệ unlayered.                                                      |
| `!important` trong adapter Nebular/PrimeNG & khối reduced-motion | Cố ý (thắng style inline/unlayered của thư viện). Không thêm mới ngoài 2 vùng này.                                                                             |
| `landing-page/*` (trang marketing)                               | Được loại khỏi W6–W9 của lint: đang có người khác refactor riêng theo `docs/landing-art-direction-v2.md`. Khi xong, bỏ loại trừ trong `tools/design-lint.cjs`. |
| Spacing lẻ (`py-2.5`, `px-3.5`, `gap-1.5`)                       | Chấp nhận trong control compact (cân thị giác); không dùng cho layout/section.                                                                                 |
| Shadow arbitrary `shadow-[...]` còn lại                          | Migrate dần về 5 token §1.10 khi chạm vào file.                                                                                                                |

**Đã dọn sạch (lint kiểm tra, không được tái phát):** hex thô, `rose-*`, `slate/gray`, palette Tailwind trần cho trạng thái, chữ < 11px, emoji làm icon, bo góc lẻ, cỡ chữ lẻ, rgba thô trong utility, ảnh thiếu `alt`, nút chỉ-icon thiếu `aria-label`.

---

## 7. Self-check trước khi bàn giao

```bash
npm run lint:design            # bắt buộc 0 lỗi; --strict để coi cảnh báo là lỗi
npm test -- --watch=false && npm run build
```

- [ ] `npm run lint:design -- --strict` sạch: 0 lỗi (E1 token ma, E2 tài liệu lệch code) và 0 cảnh báo W1–W9.
- [ ] Ảnh có `alt`; nút chỉ có icon có `aria-label` qua transloco.
- [ ] Control theo đúng bậc R4; compact có vùng chạm mở rộng.
- [ ] Tab qua toàn trang: focus ring đơn, ôm bo góc, không bị sticky che.
- [ ] Mọi chuỗi qua transloco (vi + en).
- [ ] Số liệu `tabular-nums`.
- [ ] Animation mới có nhánh reduced-motion.
- [ ] Cặp màu chữ nằm trong bảng ✅ §1.9; trạng thái không chỉ dựa vào màu.
- [ ] Kiểm tra ở 375px và 1280px.

_Tài liệu này là nguồn chuẩn duy nhất cho UI FE — thay đổi token phải sửa `styles.css` và §1 trong cùng PR._
