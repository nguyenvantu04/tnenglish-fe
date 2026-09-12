# CLAUDE.md — TN English FE

## Design system — BẮT BUỘC

**Trước khi viết bất kỳ dòng UI nào** (template, component CSS, animation, storybook, demo page) — đọc toàn bộ `DESIGN.md` ở root repo này. Đó là nguồn chuẩn duy nhất cho UI FE; mọi PR vi phạm token/quy tắc sẽ bị reject ở review UI.

@DESIGN.md

### Quy tắc vàng (digest — chi tiết trong DESIGN.md)

1. **Token-only** — màu chỉ qua `var(--color-...)` hoặc idiom `text-[var(--color-...)]`. CẤM hex thô trong template & component CSS.
2. **Idiom utility chuẩn** — `text-[var(--color-on-surface-muted)]`, `bg-[var(--color-surface)]`, `border-[var(--color-outline)]`. Không tạo class CSS mới cho việc utility đã làm được.
3. **Focus-visible** — outline 2px brand-500 + glow. Input trong `.field`: con `outline:none`, ring ở container.
4. **Touch target 44px** — mọi control ≥ `min-h-11`; nút vùng admin dùng `admin-dash-btn` 2.5rem.
5. **Reduced-motion** — animation mới phải disable trong `@media (prefers-reduced-motion: reduce)` của `src/styles.css`.
6. **tabular-nums** — KPI, bảng số, giá, thời lượng dùng `tabular-nums` / `admin-dash-value`.
7. **Semantic chỉ cho trạng thái** — emerald/red/amber/blue chỉ cho feedback & trạng thái; trang trí dùng thang brand + surface.
8. **Stylesheet duy nhất** — `src/styles.css` toàn cục; token mới khai báo ở `@theme`; CSS component trong `*.component.css` (≤ 50kB warn).
9. **i18n transloco** — mọi chuỗi UI qua `{{ 'key' | transloco }}`; không hard-code text trong template.
10. **Light-only + isolation** — `color-scheme: light` duy nhất; field lồng trong glass/aurora: `isolation: isolate`.

### Lệnh thi hành nhanh

- Input luôn bọc trong `.field` (container nhận focus); nút dùng `.btn` / `.cta-glow` / `.admin-dash-btn`.
- **KHÔNG copy pattern từ landing page** — landing chạy trên biến legacy `--*-rgb` không định nghĩa (xem mục 6 DESIGN.md để migrate).
- Self-check trước khi commit: mục 7 trong DESIGN.md.
