# AGENTS.md — TN English Frontend Instructions

> **QUY TẮC BẮT BUỘC CHO MỌI AI AGENT (Pi, OpenCode, Claude Code, Cursor, Codex, etc.)**

## 1. Nguồn chuẩn giao diện duy nhất — BẮT BUỘC

**Trước khi viết bất kỳ dòng UI nào** (template HTML, component CSS, animation, form controls):
👉 **Đọc toàn bộ `DESIGN.md` tại thư mục này**. Đó là nguồn chuẩn duy nhất cho UI FE. Mọi thay đổi vi phạm token/quy tắc sẽ bị reject.

---

## 2. Tóm tắt 14 Quy tắc vàng (Digest — chi tiết trong DESIGN.md v2)

1. **R1 · Token-only** — Màu chỉ qua `var(--color-...)` hoặc idiom `text-[var(--color-...)]`. CẤM hex thô (`#d92d7d`) trong template & component CSS.
2. **R2 · Idiom utility chuẩn** — `text-[var(--color-on-surface-muted)]`, `bg-[var(--color-surface)]`, `border-[var(--color-outline)]`. Không tạo class CSS mới cho việc utility đã làm được.
3. **R3 · Focus-visible & Single Ring** — `outline 2px brand-500` + glow ring, không ép `border-radius: 10px` để viền ôm khít theo góc bo tự nhiên của phần tử (`rounded-full`, `rounded-xl`). Áp dụng nghiêm ngặt nguyên tắc **Single Source of Focus**: Trong container `.field`, container sở hữu viền và glow; input/select/textarea con là headless (triệt tiêu 100% outline, border, shadow). CẤM để cả cha lẫn con cùng vẽ viền focus sinh ra lỗi viền kép (hộp lồng hộp).
4. **R4 · Target size tách khỏi visual size (WCAG 2.2)** — CẤM selector toàn cục ép `min-height: 44px` lên thẻ `<button>`. Nút compact (word chips, pills, icon buttons, table action) giữ kích thước nhỏ gọn 28–32px (`h-7`/`h-8`), mở rộng vùng chạm cảm ứng bằng pseudo-element vô hình `before:-inset-2` khi cần tuân thủ touch target mà không làm vỡ layout.
5. **R5 · Reduced-motion** — Mọi animation/transition mới phải nằm trong khối `@media (prefers-reduced-motion: reduce)` disable toàn cục của `styles.css`.
6. **R6 · Số liệu tabular-nums** — KPI, bảng số, giá, thời lượng dùng `font-variant-numeric: tabular-nums` (class `admin-dash-value` hoặc Tailwind `tabular-nums`).
7. **R7 · Semantic chỉ cho trạng thái** — token `danger/success/warning/info` (50 nền · 200 viền · 500 icon · 600–700 chữ) chỉ cho feedback và trạng thái; trang trí dùng thang brand + surface. CẤM `rose-*`, CẤM `slate/gray/zinc` (dùng `surface-muted`, `on-surface-muted`).
8. **R8 · Stylesheet & Cascade Layers** — `src/styles.css` là stylesheet toàn cục duy nhất. **CẤM viết CSS unlayered ở root stylesheet**. Mọi rule toàn cục bắt buộc nằm trong `@theme`, `@layer base`, `@layer components`, hoặc `@utility` để Tailwind utilities luôn có quyền override cao nhất mà không bao giờ cần đến `!important`.
9. **R9 · i18n transloco** — Mọi chuỗi UI hiển thị qua `@jsverse/transloco` (`{{ 'key' | transloco }}`); không hard-code text tiếng Việt/Anh trong template; `lang="vi"` mặc định ở index.html.
10. **R10 · Light-only + isolation** — `color-scheme: light` duy nhất — không build dark mode tự phát; khi lồng field/interactive trong glass hoặc aurora: `isolation: isolate`.
11. **R11 · Form Controls Architecture** — Chỉ chọn 1 trong 2 Pattern khi dựng form:
    - **Pattern A — Wrapper `.field` (Khuyên dùng khi có icon/addon/search/label)**: Thẻ wrapper sở hữu background, border, radius và glow ring khi `:focus-within`. Thẻ input con bên trong bắt buộc là headless: `w-full bg-transparent outline-none border-none shadow-none`.
    - **Pattern B — Standalone Control (Dành cho input/select/textarea đơn giản độc lập)**: Dùng class `field-control` hoặc Tailwind utilities trực tiếp trên input. Thẻ input tự thân sở hữu border và focus ring qua `:focus-visible`.
    - **CẤM** gán class `.field` trực tiếp lên thẻ `<input>`, `<textarea>`, `<select>` nếu không dùng wrapper.
12. **R12 · Tương phản** — Chữ thường ≥ 4.5:1. Chữ/link brand dùng `brand-600` (không phải `brand-500`); chữ vàng dùng `gold-700` (không phải `gold-600`). Bảng cặp màu đã kiểm: DESIGN.md §1.9.
13. **R13 · Icon** — Dùng `<app-stroke-icon>` (SVG stroke 2). CẤM emoji làm icon.
14. **R14 · Cỡ chữ sàn** — Văn bản ≥ `text-xs` (12px); `text-2xs` (11px) chỉ cho badge/kbd/eyebrow. CẤM `text-[9px]`/`text-[10px]`.
15. **R15 · Bulk Action Bar (Tránh giật layout CLS)** — Thanh thao tác hàng loạt khi chọn nhiều mục trong bảng danh sách Admin BẮT BUỘC là Floating Bottom Toolbar (`fixed bottom-6 left-1/2 -translate-x-1/2 z-40`). CẤM đặt inline chèn giữa thanh công cụ và bảng vì gây giật khung hình khi người dùng chọn/bỏ chọn checkbox.

---

## 3. Lệnh thi hành nhanh

- **Trước khi bàn giao UI:** `npm run lint:design` phải 0 lỗi (bắt token không tồn tại + DESIGN.md lệch `styles.css`) và không tăng cảnh báo.
- Input có wrapper dùng `<div class="field"><input class="w-full bg-transparent outline-none..." /></div>`. Nút dùng `.btn` (primary 44px) hoặc nút compact 28–32px (chips, icon button).
- **KHÔNG copy pattern từ landing page** — landing chạy trên biến legacy `--*-rgb` không định nghĩa (xem mục 6 DESIGN.md để migrate).
- Tự kiểm tra bằng phím Tab (Keyboard Navigation) trước khi hoàn tất: Focus ring phải là viền đơn duy nhất, ôm sát góc bo của phần tử.
