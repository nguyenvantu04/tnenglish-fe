# DESIGN.md — Design System TN English (AI Compliance Spec)

> **Nguồn chuẩn duy nhất cho UI FE.** Tài liệu này dành cho AI coding agent: đọc toàn bộ trước khi viết bất kỳ dòng UI nào (template, component CSS, animation). Mọi PR vi phạm token/quy tắc sẽ bị reject ở review UI.
>
> Phiên bản 1.0.0 · Cập nhật 2026-09 · Stack: Angular 21.2 · Tailwind CSS v4.1 · @jsverse/transloco · GSAP 3.15.
>
> Nguồn trích xuất: `fe-tnenglish/src/styles.css` (`@theme`), feature templates (auth, admin, vocab, dictation, user, premium), shared components (toast, language-switcher). Bản tham chiếu visual cho con người: `index.html` cùng thư mục.

---

## 0. Quy tắc vàng — digest (đọc 10 dòng này trước tiên)

| # | Quy tắc | Tóm tắt thi hành |
|---|---------|------------------|
| R1 | **Token-only** | Màu chỉ qua `var(--color-...)` hoặc Tailwind idiom `text-[var(--color-...)]`. CẤM hex thô trong template & component CSS. |
| R2 | **Idiom utility chuẩn** | `text-[var(--color-on-surface-muted)]`, `bg-[var(--color-surface)]`, `border-[var(--color-outline)]`. Không tạo class CSS mới cho việc utility đã làm được. |
| R3 | **Focus-visible & Single Ring** | `outline 2px brand-500` + glow, không ép `border-radius: 10px` để ôm khít bo góc. Trong `.field`: container nhận viền/glow, input con headless (`outline:none`, `border:none`, `box-shadow:none`). |
| R4 | **Target size tách khỏi visual size (WCAG 2.2)** | CẤM ép min-height 44px toàn cục lên `<button>`. Phân cấp: Hero CTA (48–56px), Primary (44–48px), Admin/Default (36–40px), Compact (28–32px). Nút compact mở rộng vùng chạm bằng `before:-inset-2` khi cần. |
| R5 | **Reduced-motion** | Mọi animation mới phải bị disable trong khối `@media (prefers-reduced-motion: reduce)` của `src/styles.css`. |
| R6 | **tabular-nums** | KPI, bảng số, giá, thời lượng: `tabular-nums` hoặc class `admin-dash-value`. |
| R7 | **Semantic chỉ cho trạng thái** | emerald/red/amber/blue chỉ cho feedback & trạng thái. Trang trí dùng thang brand + surface. |
| R8 | **Stylesheet & Cascade Layers** | `src/styles.css` toàn cục. CẤM viết CSS unlayered ở root stylesheet; mọi rule toàn cục phải nằm trong `@theme`, `@layer base`, `@layer components`, hoặc `@utility` để Tailwind utilities luôn có quyền override cao nhất. |
| R9 | **i18n transloco** | Mọi chuỗi UI qua `{{ 'key' | transloco }}`. Không hard-code text tiếng Việt/Anh trong template. |
| R10 | **Light-only + isolation** | `color-scheme: light` duy nhất — không tự build dark mode. Field/interactive lồng trong glass/aurora: `isolation: isolate`. |
| R11 | **Form Controls (Single Source of Focus)** | Tuân thủ 2 pattern rõ ràng: Pattern A (Wrapper `.field` cho input có icon/addon; con headless), Pattern B (Standalone `field-control` cho input trơn). CẤM gán class `.field` trực tiếp lên thẻ `<input>/<textarea>/<select>`. |

Chi tiết đầy đủ + điều kiện ngoại lệ: mục 4.

---

## 1. Design tokens — byte-exact

Nguồn duy nhất: khối `@theme` trong `src/styles.css`. Khối `:root` dưới đây mirror **byte-exact** — AI PHẢI copy giá trị từ đây, không tự suy ra màu mới.

```css
:root {
  color-scheme: light;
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
  --color-premium-dark: #0a0a0a;
  --color-premium-surface: #111113;
  --color-premium-muted: #a1a1aa;
  --color-accent-violet: #b18cff;
  --color-danger-50: #fef2f2;
  --color-danger-200: #fecaca;
  --color-danger-600: #b91c1c;
  --color-surface: #faf8f9;
  --color-surface-container: #ffe9f0;
  --color-surface-bright: #ffffff;
  --color-on-surface: #211a1c;
  --color-on-surface-muted: #6c5b5f;
  --color-outline: #857377;
  --radius-token: 12px;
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
  --hairline: rgba(133, 115, 119, 0.18);
  --hairline-strong: rgba(133, 115, 119, 0.24);
}
```

Font load qua Google Fonts trong `src/index.html` — **không import font local**:
`Inter:wght@300..800&family=Lexend:wght@400..800&family=Noto+Sans:ital,wght@0,400..600;1,400&display=swap`

### 1.1 Thang màu brand

Lõi = `brand-500`. Mọi hover brand → `brand-600`. Nền nhấn nhẹ → `brand-50`/`brand-100`.

| Token | Giá trị | Dùng cho | Idiom Tailwind |
|-------|---------|----------|-----------------|
| `--color-brand-50` | `#fff1f7` | nền highlight | `bg-[var(--color-brand-50)]` |
| `--color-brand-100` | `#ffe9f0` | surface-container / khối nhấn | `bg-[var(--color-brand-100)]` |
| `--color-brand-200` | `#ffcfdf` | viền hover | `border-[var(--color-brand-200)]` |
| `--color-brand-300` | `#ffa6c3` | điểm nhấn | `text-[var(--color-brand-300)]` |
| `--color-brand-400` | `#ff6ea0` | gradient end | `bg-[var(--color-brand-400)]` |
| `--color-brand-500` | `#d92d7d` | **CORE** — nút chính, link, active | `text-[var(--color-brand-500)]` · `bg-[var(--color-brand-500)]` |
| `--color-brand-600` | `#b8205f` | hover state | `hover:bg-[var(--color-brand-600)]` |
| `--color-brand-700` | `#94174a` | text đậm | `text-[var(--color-brand-700)]` |

### 1.2 Gold & Premium

| Token | Giá trị | Dùng cho | Idiom Tailwind |
|-------|---------|----------|-----------------|
| `--color-gold-400` | `#facc15` | điểm sáng premium | `text-[var(--color-gold-400)]` |
| `--color-gold-500` | `#eab308` | điểm cao cấp (premium badge) | `text-[var(--color-gold-500)]` |
| `--color-gold-600` | `#ca8a04` | text gold trên nền sáng | `text-[var(--color-gold-600)]` |
| `--color-premium-dark` | `#0a0a0a` | khối premium (nền tối) | `bg-[var(--color-premium-dark)]` |
| `--color-premium-surface` | `#111113` | surface trong khối premium | `bg-[var(--color-premium-surface)]` |
| `--color-premium-muted` | `#a1a1aa` | chữ phụ trên nền premium | `text-[var(--color-premium-muted)]` |

### 1.3 Hệ surface

| Token | Giá trị | Dùng cho | Idiom Tailwind |
|-------|---------|----------|-----------------|
| `--color-surface` | `#faf8f9` | nền trang (trung tính ấm — brand chỉ là điểm nhấn, tỉ lệ ~60/30/10) | `bg-[var(--color-surface)]` |
| `--color-surface-container` | `#ffe9f0` | khối nhấn (same brand-100) | `bg-[var(--color-surface-container)]` |
| `--color-surface-bright` | `#ffffff` | card, toast | `bg-[var(--color-surface-bright)]` |
| `--color-on-surface` | `#211a1c` | chữ chính | `text-[var(--color-on-surface)]` |
| `--color-on-surface-muted` | `#6c5b5f` | chữ phụ (241 lượt dùng — phổ biến nhất) | `text-[var(--color-on-surface-muted)]` |
| `--color-outline` | `#857377` | viền hairline | `border-[var(--color-outline)]` |

### 1.4 Màu semantic feedback — CHỈ dùng cho trạng thái, không trang trí

Quy ước cặp: nền icon `rgba(color, 0.12)` + màu đậm cho glyph (hệ thống như toast component).

| Trạng thái | Màu chính | Màu đậm (text/border đậm) |
|------------|-----------|---------------------------|
| Success | `#10b981` Emerald | `#059669` |
| Error | `#dc2626` Red | token `--color-danger-200` (border), `--color-danger-50` (bg), `--color-danger-600` `#b91c1c` (chữ, 6.47:1). CẤM dùng `rose-*` cho lỗi — quá gần brand hồng. Luôn kèm icon, không chỉ dựa vào màu. |

**Accent trang trí** (chỉ cho aurora/orb, KHÔNG làm nền chữ): `--color-accent-violet` `#b18cff`. CẤM đưa cam/peach vào nền — làm nền ám cam, lệch tông brand.
| Warning | `#f59e0b` Amber | `#b45309` |
| Info | `rgb(59 130 246)` Blue | `#2563eb` |

### 1.5 Bảng màu chart (admin)

Cặp sáng/tối cho tone chính/tone phụ cùng series: emerald `#10b981`/`#047857`, amber `#f59e0b`/`#b45309`, slate `#64748b`/`#6b7280`, draft `#cbd5e1`.

### 1.6 Typography

| Font token | Gia đình | Dùng cho |
|------------|----------|----------|
| `--font-sans` | Inter 300–800 | body, form, UI mặc định |
| `--font-display` | Lexend 400–800 | tiêu đề, số liệu lớn, button |
| `--font-ipa` | Noto Sans 400–600 + italic | IPA, từ vựng (class `.font-ipa`) |

| Cấp | Thông số |
|-----|----------|
| `.text-display` | `clamp(1.75rem, 4vw, 2.5rem)` · 800 · `-0.02em` · line-height 1.1 |
| `.text-title` | `clamp(1.25rem, 3vw, 1.75rem)` · 700 · line-height 1.2 |
| `.text-subtitle` | `1.125rem` · 600 · line-height 1.4 |
| Body | `1rem` · 400 · line-height 1.6 |
| Micro | `0.95rem` / `0.8rem` / `0.7rem` / `11px` · 500–600 |
| Eyebrow (admin) | `0.6875rem` · 700 · uppercase · letter-spacing `0.16em` |

Số liệu: `font-variant-numeric: tabular-nums` — Tailwind `tabular-nums` hoặc class `admin-dash-value`.

### 1.7 Radius

| Phạm vi | Giá trị |
|---------|---------|
| Field, card app, toast, segmented, banner | `--radius-token: 12px` |
| Dashboard shell | 22px (`.dashboard-card-shell`) · inset 18px |
| Admin surface | 24px (`.admin-surface-card`) · topbar 18px |
| Pill / badge | `9999px` |
| Nút landing (legacy) | `0.5rem` — **legacy only, không dùng cho nút mới** |

### 1.8 Elevation

| Token / giá trị | Dùng cho |
|-----------------|----------|
| `--shadow-glow`: `0 18px 60px -20px rgba(217, 45, 125, 0.45)` | CTA, brand hover |
| `--shadow-card`: `0 30px 80px -30px rgba(33, 26, 28, 0.18)` | hero card |
| Card hover: `0 20px 40px -20px rgba(33, 26, 28, 0.12)` | hover card app |
| `--shadow-admin-surface`: `0 20px 50px -36px rgba(33, 26, 28, 0.12)` | admin surface |
| `--shadow-toast`: `0 4px 24px -4px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.06)` | toast |

### 1.9 Motion

| Loại | Thông số |
|------|----------|
| Micro (color, border, opacity) | 180ms ease — `--duration-micro` |
| Base (transform, hover card) | 0.2s ease — `--duration-base` |
| Accordion / reveal | 0.3s ease |
| Tab indicator | 0.45s `cubic-bezier(0.22, 1, 0.36, 1)` — `--duration-tab` |
| Rise entrance | 0.7s expo (`--duration-rise`) · delay 0.08 / 0.16 / 0.24s |
| Toast in/out | 0.32s expo-out / 0.28s `cubic-bezier(0.6, -0.28, 0.74, 0.05)` |
| Ambient | 14–30s drift · 6s `ctaShift` · 1.6s pulse |

Nguyên tắc motion: ① hover/focus 180ms phản hồi tức thì; ② khối lớn dùng expo-out (không nảy); ③ ambient ≥ 6s, dưới 1 mức chú ý; ④ reduced-motion bắt buộc — orbital, glow, rise, pulse, transform admin đều disable (R5).

### 1.10 Hairline

| Token | Giá trị | Dùng cho |
|-------|---------|----------|
| `--hairline` | `rgba(133, 115, 119, 0.18)` | viền mờ thường |
| `--hairline-strong` | `rgba(133, 115, 119, 0.24)` | viền mờ đậm (footer, divider nhấn) |

---

## 2. Component contracts (Phải / CẤM)

### 2.1 Buttons

Mọi nút ≥ 44px min-height. Font: Lexend (`btn`) hoặc Inter (`admin-dash-btn`).

**`btn-primary`** — nút chính vùng app:
- Phải: bg `brand-500`, chữ trắng; hover → `brand-600` + `translateY(-1px)` + `shadow-glow`; padding `0.625rem 1.25rem`; radius `0.5rem`.
- CẤM: đổi chiều cao, tự chế hover màu khác `brand-600`.

**`cta-glow`** — hero/CTA chính. **DÙNG DUY NHẤT cho hành động chuyển đổi chính** (đăng ký, nâng cấp):
- Phải: gradient 120deg `brand-600` → `brand-500` → `brand-700` (chữ trắng ≥ 4.5:1 ở mọi điểm của animation; CẤM đưa `brand-400`/peach vào nền chữ), animation `ctaShift` 6s, `shadow-glow`, radius 12px, padding `0.875rem 2rem`, chữ `1.05rem`.
- CẤM: dùng cho nút phụ/nút thường; lạm dụng nhiều CTA glow trên một trang.

**`admin-dash-btn`** — nút vùng admin (mật độ cao bảng/khung admin):
- Phải: min-height `2.5rem`, radius `0.75rem`, bg `brand-500` → hover `brand-600`, disabled opacity `0.55`.
- Ghi chú: nút ngoài vùng admin vẫn tuân sàn 44px. Không tự chế chiều cao khác.

```html
<!-- Nút submit form app -->
<button class="btn-primary font-display">Lưu lại</button>

<!-- CTA chính trang landing/premium -->
<button class="cta-glow">Nâng cấp Premium</button>

<!-- Nút trong bảng/khung admin -->
<button class="admin-dash-btn">Xuất CSV</button>
```

### 2.2 Field — pattern input DUY NHẤT

Thân field là **container**, input bên trong transparent, focus container nhận.

- Phải: container bg `rgba(255, 255, 255, 0.85)`, border `--color-outline`, radius 12px, min-h 44px (`min-h-11`), `px-4 py-3`; `:focus-within` → border `brand-500` + ring `rgba(217, 45, 125, 0.15)`.
- Phải (chống artifact ①): input con `outline: none; box-shadow: none` khi focus — chống double ring.
- Phải (chống artifact ②): `.field { isolation: isolate }` — chống composite artifact tam giác trắng khi lồng trong aurora + glass + backdrop-filter.
- Placeholder: `color-mix(in srgb, on-surface-muted 82%, white 18%)`.
- Password strength bar: h-2 rounded-full, fill `linear-gradient(90deg, brand-400, brand-600)`, transition 0.3s.
- CẤM: input trần tự vẽ border (sinh double ring, lệch hệ elevation).

```html
<div class="field flex min-h-11 items-center px-4 py-3">
  <input type="email" class="w-full bg-transparent text-sm outline-none"
         placeholder="ban@tnenglish.cyou" />
</div>
```

### 2.3 Banner

- `banner-error`: border `--color-danger-200`, bg `--color-danger-50`, chữ `--color-danger-600`, icon cảnh báo đầu dòng, `role="alert"`, radius 12px, `px-4 py-3`, `text-sm`.
- `banner-success`: border `emerald-200`, bg `emerald-50`, chữ `emerald-700`.

### 2.4 Segmented

- App: khối `grid grid-cols-2 rounded-[12px] bg-white/70 p-1`, pill active `bg-[var(--color-brand-500)] text-white`.
- Admin: `.admin-segmented` — radius 999px, active = `surface-bright` + chữ `brand-600`.

### 2.5 Cards — ba tầng elevation

| Tầng | Class | Thông số | Dùng cho |
|------|-------|----------|----------|
| App card | `.app-card` | bg `surface-bright`, border hairline, hover `translateY(-3px)` + shadow `0 20px 40px -20px` | list, form, nội dung chính |
| Dashboard shell | `.dashboard-card-shell` | radius 22px, inset 18px | khối dashboard |
| Admin surface | `.admin-surface-card` | bg `rgba(255, 255, 255, 0.98)`, shadow `0 20px 50px -36px`, radius 24px | panel admin (topbar/sidebar kèm blur 22–24px) |

`.admin-topbar-card`: `backdrop-filter blur(22px) saturate(140%)`, radius 18px — admin topbar & sidebar trên nền `admin-shell-bg`.

### 2.6 KPI gradient cards (admin)

`.admin-kpi-grid`: 4 cột → 2 cột (1280px) → 1 cột (640px). Cấu trúc `.admin-kpi-card kpi-*` với `.kpi-eyebrow`, `.kpi-value` (tabular-nums), `.kpi-delta up/down`. **Chữ trắng trên gradient đậm.**

| Variant | Gradient 135deg | Dùng cho |
|---------|-----------------|----------|
| `kpi-brand` | `#9d174d` → `#db2777` | người dùng / thương hiệu |
| `kpi-premium` | `#92400e` → `#b45309` | doanh thu / premium |
| `kpi-success` | `#047857` → `#0f766e` | tiến độ / hoàn thành |
| `kpi-violet` | `#5b21b6` → `#be185d` | nội dung / đặc biệt |

(Gradient KPI trên là hex cố định đã liệt kê — đây là ngoại lệ duy nhất của R1.)

### 2.7 Toast

- Fixed bottom-right; min-w 300px / max-w 380px; radius 12px; bg `surface-bright`; icon 1.75rem (radius 8px, nền `rgba(color, 0.12)`).
- Vào `toast-in` 0.32s expo-out; ra `toast-out` 0.28s.
- 4 variant: `toast-success` / `toast-error` / `toast-warning` / `toast-info`.

### 2.8 Nav

- `nav-link`: padding `0.5rem 1rem` · `0.95rem`/500 · radius `0.5rem` · color transition 0.2s; hover muted → on-surface.
- `admin-nav-link`: radius `0.75rem`, hover bg `brand-50`; active (`.admin-nav-active`) = gradient brand 120deg 500→400 + chữ trắng + shadow glow nhẹ.
- Header app: fixed top, cao 80px, container 1280px; khi scroll: bg mờ 0.95 + `blur(12px)` + border-bottom.

### 2.9 Pills

`pill`, `pill-brand`, `pill-outline`, `pill-success`, `pill-warning`, `pill-info`.

### 2.10 Skeleton

Gradient chạy ngang 1.6s ease-in-out infinite; nền = `outline` rgba(133, 115, 119, 0.1→0.18). Class: `.skeleton`, `.skeleton-avatar`, `.skeleton-line`.

### 2.11 FAQ accordion

`.faq-item` / `.faq-question` / `.faq-answer` / `.faq-answer-inner` / `.faq-toggle`; max-height 0 → 500px transition 0.3s ease; toggle xoay 45° thành ×.

### 2.12 Landing cards — LEGACY, KHÔNG COPY

`lesson-card` (radius 1rem, thumb 16:9 scale 1.05 hover, chip thời lượng), `feature-card` (padding 2rem, icon 56px), `method-card` (padding 2.5rem, active bg brand 0.08), `product-card` (gradient bar 3px trên đầu), `testimonial-card` (avatar 40px gradient + chữ cái trắng) — đang nằm trên lớp biến legacy `--*-rgb` **chưa định nghĩa**. Chỉ tham khảo, không copy pattern sang trang mới (xem mục 6).

---

## 3. Layout

### 3.1 Frame & section

- Container: max-width **1280px**, margin auto.
- Section: padding `5rem 1.5rem`.
- Nền trang: `surface` + `aurora-bg` + orbs; panel nổi dùng `.glass` (blur 20px saturate 130%). Tối đa 2 orb (`.orb-brand`, `.orb-violet`); aurora giữ độ đậm thấp (≤ 30%).
- `section-label`: `0.8rem`/700/uppercase/ls `0.1em`/brand. `section-title`: `clamp(1.75rem, 3vw, 2.5rem)`/700/`font-display`. `section-desc`: `1.1rem`/1.7/`on-surface-muted`/max-w 640px.

### 3.2 Breakpoints

| Breakpoint | Chuyển đổi |
|-----------|------------|
| **640px** | KPI admin 4 → 2 cột; các grid min về 1 cột |
| **768px** | mobile menu bật (landing header); method-grid 2 → 1 |
| **900px** | features-grid 3 → 1; footer `2fr` → `1fr 1fr` |
| **1280px** | KPI về 2 cột; admin bento chuyển lưới 12 cột |

Footer: grid `2fr 1fr 1fr 1fr` → `1fr 1fr` (900px) → `1fr` (600px); cột tiêu đề `0.85rem`/700/uppercase/ls `0.08em`.

### 3.3 App shell (main-layout — pattern bắt buộc)

`core/layouts/main-layout/` hiện trống — mọi trang app phải theo khung 4 điểm:

1. Header fixed 80px (glass khi scroll, container 1280px).
2. Outlet nội dung trong `section` padding `5rem 1.5rem`, nền `surface` + aurora.
3. Footer hairline border-top, grid `2fr 1fr 1fr 1fr`.
4. Vùng admin: thay header bằng topbar card (blur 22px) + sidebar panel (blur 24px) trên nền `admin-shell-bg` (`#f7f5f8` → `#f4f2f5` → `#f8f4f5`).

---

## 4. Quy tắc R1–R11 (enforceable)

**R1 · Token-only** — Màu chỉ qua biến token (`var(--color-...)`) hoặc Tailwind arbitrary `text-[var(--color-brand-600)]`. CẤM hex thô trong template & component CSS (trừ gradient KPI đã liệt kê ở 2.6 và màu semantic đã cố định ở 1.4).

**R2 · Idiom utility chuẩn** — `text-[var(--color-on-surface-muted)]` (241+ lượt dùng), `bg-[var(--color-surface)]` (167+), `border-[var(--color-outline)]` (105+) là idiom thống trị. Không tạo class CSS mới cho việc utility đã làm được.

**R3 · Focus-visible & Single Ring** — Focus indicator chuẩn: `outline: 2px solid var(--color-brand-500); outline-offset: 2px; box-shadow: 0 0 0 4px rgba(217, 45, 125, 0.14);`. Không ép `border-radius: 10px` toàn cục để viền ôm khít theo góc bo tự nhiên của từng phần tử (`rounded-full`, `rounded-xl`). Áp dụng nghiêm ngặt nguyên tắc **Single Source of Focus**: Trong container `.field`, container sở hữu viền và glow; input/select/textarea con là headless (triệt tiêu 100% outline, border, shadow). CẤM để cả cha lẫn con cùng vẽ viền focus.

**R4 · Target size tách khỏi visual size (WCAG 2.2)** — CẤM selector toàn cục ép `min-height: 44px` lên thẻ `<button>`. Kích thước control phân cấp theo 4 bậc chuẩn quốc tế:
- **Hero CTA**: 48–56px (`min-h-12`/`min-h-14`, `.cta-glow`) — Nút nâng cấp VIP, hành động chính hero.
- **Primary Action**: 44–48px (`min-h-11`, `.btn`, `.btn-primary`) — Đăng nhập, Nộp bài, Lưu form (đạt WCAG 2.5.5 AAA touch target).
- **Default / Admin**: 36–40px (`min-h-10`, `.admin-dash-btn` 40px) — Nút Xuất CSV, Lọc danh sách, Toolbar (đạt WCAG 2.5.8 AA target $\ge 24\text{px}$).
- **Compact Control**: 28–32px (`h-7` hoặc `h-8`) — Word chips, Speed pills, Nút Replay, Phân trang, Tag, Table action. Khi cần hỗ trợ cảm ứng trên thiết bị di động, mở rộng vùng bấm bằng pseudo-element vô hình `relative before:absolute before:content-[''] before:-inset-2` thay vì kéo giãn kích thước mắt thấy của nút.

**R5 · Reduced-motion** — Mọi animation/transition mới phải nằm trong khối `@media (prefers-reduced-motion: reduce)` disable toàn cục của `styles.css`; không thêm motion chạy liên tục (loop > 6s) ngoài ambient nền.

**R6 · Số liệu tabular-nums** — KPI, bảng số, giá, thời lượng dùng `font-variant-numeric: tabular-nums` (class `admin-dash-value` hoặc Tailwind `tabular-nums`).

**R7 · Semantic chỉ cho trạng thái** — emerald/red/amber/blue chỉ dùng cho feedback (toast, banner, validation) và trạng thái; trang trí dùng thang brand + surface; chart dùng bảng palette admin (1.5).

**R8 · Stylesheet & Cascade Layers** — `src/styles.css` là stylesheet toàn cục duy nhất. **CẤM viết CSS unlayered ở root stylesheet**. Mọi rule toàn cục bắt buộc nằm trong `@theme`, `@layer base`, `@layer components`, hoặc `@utility`. Nhờ cơ chế layer của Tailwind v4, các utility class viết trong HTML luôn có quyền override cao nhất mà không bao giờ cần đến `!important`.

**R9 · i18n transloco** — Mọi chuỗi UI hiển thị qua `@jsverse/transloco` (`{{ 'key' | transloco }}`); không hard-code text tiếng Việt/Anh trong template; `lang="vi"` mặc định ở index.html.

**R10 · Light-only + isolation** — `color-scheme: light` duy nhất — không build dark mode tự phát; khi lồng field/interactive trong glass hoặc aurora: `isolation: isolate`.

**R11 · Form Controls Architecture** — Chỉ chọn 1 trong 2 Pattern khi dựng form:
- **Pattern A — Wrapper `.field` (Khuyên dùng khi có icon/addon/search/label)**: Thẻ wrapper sở hữu background, border, radius và glow ring khi `:focus-within`. Thẻ input con bên trong bắt buộc là headless: `w-full bg-transparent outline-none border-none shadow-none`.
- **Pattern B — Standalone Control (Dành cho input/select/textarea đơn giản độc lập)**: Dùng class `field-control` hoặc Tailwind utilities trực tiếp trên input. Thẻ input tự thân sở hữu border và focus ring qua `:focus-visible`.
- **CẤM** gán class `.field` trực tiếp lên thẻ `<input>`, `<textarea>`, `<select>` nếu không dùng wrapper.

---

## 5. Do / Don't + ví dụ chuẩn (auth page & form controls)

- ✓ Màu qua utility idiom chuẩn: `text-[var(--color-brand-600)]` · `bg-[var(--color-surface-container)]` — giống auth page, mọi feature page.
- ✗ Hex thô trong template: `text-[#d92d7d]`, `style="color:#857377"` — **review reject ngay lập tức**.
- ✓ Input bọc trong wrapper `.field` — focus ring ở container, input con headless `outline-none bg-transparent`.
- ✗ Input trần bọc thêm outline — sinh double ring (hộp lồng hộp), lệch hệ elevation.
- ✓ Nút compact (word chips, pills, icon buttons) giữ kích thước nhỏ gọn 28–32px (`h-7`/`h-8`), mở rộng touch target vô hình qua `before:-inset-2`.
- ✗ Ép cứng min-height/min-width 44px lên mọi thẻ button — làm phình to các chip/pill và vỡ layout.
- ✓ Mọi custom CSS toàn cục đặt trong `@layer components` hoặc `@layer base` của `src/styles.css`.
- ✗ Viết CSS unlayered ngoài layer — làm chết toàn bộ utility classes của Tailwind trong HTML.
- ✗ Copy pattern từ landing page — landing chạy trên biến legacy `--*-rgb` không định nghĩa; copy sang trang mới = UI vỡ + lệch chuẩn.

```html
<!-- Segmented: grid 2 cột, nền trắng 70%, pill 12px -->
<div class="mt-6 grid grid-cols-2 rounded-[12px] bg-white/70 p-1">
  <button class="rounded-[10px] px-4 py-2.5 text-sm font-semibold transition-all
                 bg-[var(--color-brand-500)] text-white shadow-sm">Đăng nhập</button>
  <button class="rounded-[10px] px-4 py-2.5 text-sm font-semibold transition-all
                 text-[var(--color-on-surface-muted)]">Đăng ký</button>
</div>

<!-- Field: container nhận focus, input transparent -->
<label class="mb-1.5 block text-sm font-medium text-[var(--color-on-surface)]">Email</label>
<div class="field flex min-h-11 items-center px-4 py-3">
  <input type="email" class="w-full bg-transparent text-sm outline-none"
         placeholder="ban@tnenglish.cyou" />
</div>
<p class="auth-field-error" role="alert">Email không hợp lệ</p>

<!-- Submit: cta-glow full-width, 12px, disabled state -->
<button class="cta-glow w-full rounded-[12px] px-4 py-3 text-sm font-semibold text-white
               disabled:cursor-not-allowed disabled:opacity-70">Đăng nhập</button>
```

---

## 6. Migrate legacy

`app.css` (app shell) và `landing-page.component.css` (1101 dòng) tham chiếu `--background-rgb`, `--foreground-rgb`, `--muted-rgb`, `--border-rgb`, `--primary-rgb`, `--primary-hover-rgb` — **biến không tồn tại** (không khai báo tĩnh, không tham chiếu TS, không setProperty runtime). Landing + app shell là nợ kỹ thuật UI: **không mở rộng lớp này, chỉ migrate.**

### Bảng thay thế 1:1

| Legacy | Thay bằng |
|--------|-----------|
| `rgb(var(--background-rgb))` | `var(--color-surface)` |
| `rgb(var(--foreground-rgb))` | `var(--color-on-surface)` |
| `rgb(var(--muted-rgb))` | `var(--color-on-surface-muted)` |
| `rgb(var(--border-rgb))` | `var(--color-outline)` |
| `rgb(var(--primary-rgb))` | `var(--color-brand-500)` |
| `rgb(var(--primary-hover-rgb))` | `var(--color-brand-600)` |

### Lộ trình 4 bước

1. **app.css** (2 dòng): thay bằng `background-color: var(--color-surface); color: var(--color-on-surface);` — hiệu lực tức thì, rủi ro thấp.
2. **Landing marketing sections**: map theo bảng trên (card landing giữ layout padding 2–2.5rem, radius 1–1.25rem, hover `translateY(-4px)`, đổi màu về token).
3. **Landing header**: chuyển sang pattern chuẩn 80px glass khi scroll.
4. **Dọn token**: xác nhận không còn `--*-rgb` trong src; token mới chỉ thêm vào `@theme`.

---

## 7. Self-check trước khi commit

Chạy kiểm tra này trên mọi diff chứa UI — vi phạm bất kỳ mục nào = sửa trước khi PR:

- [ ] Không có hex thô (`#xxxxxx`) trong template mới (grep `#[0-9a-fA-F]{3,8}` trong diff — trừ gradient KPI 2.6 & semantic 1.4).
- [ ] Mọi control tương tác đạt 44px min-height (`min-h-11`), trừ `admin-dash-btn` 2.5rem trong vùng admin.
- [ ] Focus-visible hiển thị đúng: outline 2px brand-500 + glow; input trong `.field` không double ring.
- [ ] Mọi chuỗi hiển thị đi qua transloco — không hard-code text trong template.
- [ ] Số liệu (KPI, bảng số, giá, thời lượng) dùng `tabular-nums` / `admin-dash-value`.
- [ ] Animation/transition mới có nhánh `prefers-reduced-motion: reduce`.
- [ ] Không tham chiếu biến legacy `--*-rgb`; không copy pattern landing card.
- [ ] CSS component nằm trong `*.component.css`, không thêm stylesheet toàn cục mới; token mới (nếu có) khai báo trong `@theme` của `src/styles.css`.

---

*Tagline: Tài liệu này là nguồn chuẩn duy nhất cho UI FE — mọi PR vi phạm token/quy tắc sẽ bị reject ở review UI.*
