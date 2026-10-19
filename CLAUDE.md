# CLAUDE.md — TN English FE

## Design system — BẮT BUỘC

**Trước khi viết bất kỳ dòng UI nào** (template, component CSS, animation, storybook, demo page) — đọc toàn bộ `DESIGN.md` ở root repo này. Đó là nguồn chuẩn duy nhất cho UI FE; mọi PR vi phạm token/quy tắc sẽ bị reject ở review UI.

@DESIGN.md

### Quy tắc vàng (digest — chi tiết trong DESIGN.md)

1. **Token-only** — màu chỉ qua `var(--color-...)` hoặc idiom `text-[var(--color-...)]`. CẤM hex thô trong template & component CSS.
2. **Idiom utility chuẩn** — `text-[var(--color-on-surface-muted)]`, `bg-[var(--color-surface)]`, `border-[var(--color-outline)]`. Không tạo class CSS mới cho việc utility đã làm được.
3. **Focus-visible & Single Ring** — outline 2px brand-500 + glow, không ép border-radius 10px để ôm khít bo góc. Trong container `.field`: con headless (`outline:none`, `border:none`, `box-shadow:none`), ring chỉ ở container.
4. **Target size tách khỏi visual size (WCAG 2.2)** — CẤM ép min-height 44px lên `<button>`. Nút compact (word chips, pills, icon buttons) giữ 28–32px, mở rộng vùng bấm qua `before:-inset-2` khi cần.
5. **Reduced-motion** — animation mới phải disable trong `@media (prefers-reduced-motion: reduce)` của `src/styles.css`.
6. **tabular-nums** — KPI, bảng số, giá, thời lượng dùng `tabular-nums` / `admin-dash-value`.
7. **Semantic chỉ cho trạng thái** — emerald/red/amber/blue chỉ cho feedback & trạng thái; trang trí dùng thang brand + surface.
8. **Stylesheet & Cascade Layers** — `src/styles.css` toàn cục. CẤM viết CSS unlayered ở root stylesheet; mọi rule toàn cục phải nằm trong `@theme`, `@layer base`, `@layer components`, hoặc `@utility`.
9. **i18n transloco** — mọi chuỗi UI qua `{{ 'key' | transloco }}`; không hard-code text trong template.
10. **Light-only + isolation** — `color-scheme: light` duy nhất; field lồng trong glass/aurora: `isolation: isolate`.
11. **Form Controls (Single Source of Focus)** — Pattern A (Wrapper `.field` cho input có icon/addon; con headless), Pattern B (Standalone `field-control` cho input trơn). CẤM gán class `.field` trực tiếp lên thẻ `<input>`.

### Lệnh thi hành nhanh

- Input có wrapper dùng `<div class="field"><input class="w-full bg-transparent outline-none..." /></div>`. Nút dùng `.btn` (primary 44px) hoặc nút compact 28–32px (chips, icon button).
- **KHÔNG copy pattern từ landing page** — landing chạy trên biến legacy `--*-rgb` không định nghĩa (xem mục 6 DESIGN.md để migrate).
- Self-check trước khi commit: mục 7 trong DESIGN.md.
