# Writing — isolated UI preview

Bản xem trước W1 ngày 29/11/2026, theo `docs/plans/writing-module-design-and-implementation-plan.md`.

## Mở bản xem trước

URL: **http://127.0.0.1:4216/**

Dev server riêng, dùng dependencies đã có của frontend. Nếu server đã dừng, chạy từ thư mục này bằng Windows cmd:

```text
node ..\..\node_modules\@angular\cli\bin\ng.js serve --host 127.0.0.1 --port 4216
```

Không thay `angular.json`, package scripts, route, sidebar hoặc i18n production. Không cần cài thêm package. Không chạy cùng lệnh hai lần nếu cổng đã có server.

## Những gì có thể xem

- Thư viện `Đề viết / Bài của tôi`, tìm kiếm, bộ lọc trình độ và dạng bài.
- Sáu đề do dự án tự soạn để minh họa UI A1–B2; **chưa phải bộ nội dung production đã được chuyên gia duyệt**.
- Workspace dùng textarea native, đề bài thu/mở, gợi ý độ dài, số từ và lưu nháp trong phiên.
- Nộp → trạng thái chờ → nhận xét mẫu, bốn tiêu chí, ưu điểm, ưu tiên và liên kết tới đúng trích đoạn.
- Sửa bài → nộp lần tiếp theo → chọn lại từng lần nộp. Mở nhận xét cũ không ghi đè bản sửa đã lưu.
- VI/EN, sidebar minh họa 256/80px và mobile drawer. Đây **không phải sidebar production**, không sửa hay thay animation/menu production.
- `Tùy chọn xem trước` ở cuối màn hình, mặc định đóng: mở bài mẫu, nhận xét, hai lần nộp, bài trống, lỗi, chờ lâu, chưa xác nhận gửi, hết lượt, tạm ngừng, chưa đủ cơ sở chấm, nhận xét thiếu, lỗi lưu và hộp chọn phiên bản.

### Luồng duyệt nhanh

1. Cuối trang → mở **Tùy chọn xem trước → Mở bài viết mẫu**.
2. **Gửi nhận xét** → nhận xét biên tập sẵn 70/100.
3. **Xem trong bài → Quay lại gợi ý** để xem highlight và focus.
4. **Chỉnh sửa bài**: đổi `I go` thành `I went`, `very interested` thành `very interesting`.
5. **Gửi lại bài đã sửa** → nhận xét biên tập sẵn 80/100. Chọn lại lần 1 để xem bản gốc.
6. Hoặc chọn **Mở hai lần nộp** để xem ngay trạng thái trên.

**Điểm chỉ xuất hiện cho đúng đề `weekend` và đúng một trong hai văn bản mẫu** (chuẩn hóa xuống dòng và khoảng trắng đầu/cuối). Văn bản tự nhập khác không được gán điểm mẫu hay gửi ra ngoài. Điểm 70/80 chỉ để minh họa bố cục, không phải chấm AI, IELTS hoặc chứng nhận CEFR.

## Dữ liệu và giới hạn quan trọng

- Chỉ `sessionStorage`, khóa `tnenglish-writing-ui-preview-v1`, origin cổng 4216; không `HttpClient`, API, JWT, DB hay provider AI. Font Google có request mạng riêng, không chứa bài viết.
- Lưu nháp debounce 850ms và khi blur/điều hướng. Reload cùng tab có thể khôi phục bản đã lưu. **Không bảo đảm giữ bài khi đóng phiên/tab, xóa storage hoặc trình duyệt thu hồi dữ liệu.** Không nhập dữ liệu riêng tư để review UI.
- Preview không có account thật nên chưa có namespace user/auth-generation hoặc khôi phục sau hết phiên đăng nhập.
- Nút mở fixture có chủ đích thay dữ liệu preview của đề `weekend`. Không dùng như nơi lưu bài thật.
- Lỗi lưu/xung đột là mô phỏng chủ động; không phải phát hiện conflict nhiều tab/server. Offline thật vẫn lưu cục bộ được, không mô phỏng backend sync.
- Queued/running chỉ là chờ giả lập. Retry và “Kiểm tra lại” không gọi AI; không có SQL job queue, distributed idempotency/quota hoặc xác minh chi phí. Reload khi pending chuyển sang lỗi để không giả vờ worker vẫn chạy. Trạng thái chưa xác nhận gửi có thao tác kiểm tra cùng bản nộp.
- Hết lượt/tạm ngừng giữ draft và không tạo submission mới. Chưa đủ cơ sở hoặc nhận xét một phần không hiện điểm; partial cũng không hiện điểm từng tiêu chí.
- Giới hạn preview 1.000 từ/10.000 UTF-16 code units; paste vượt giới hạn được giữ trong ô viết, không âm thầm cắt hoặc lưu đè bản an toàn. Ngưỡng gửi demo là 5 từ; **chưa triển khai ngưỡng server 5 từ có chữ cái + 20 ký tự trong kế hoạch**.
- Chưa có quyền nội dung/version/block, lịch sử phân trang, API, admin CRUD, tích hợp hoạt động, retention/deletion hoặc đánh giá chất lượng AI.
- Không di chuyển preview thẳng vào production: cần store/domain/API riêng và đi qua các gate W2–W7.

## Quan sát đã thực hiện

Xem chi tiết và ảnh ở **`docs/previews/writing-module/README.md`**.

Đã quan sát thư viện, lọc/tìm/empty, viết/lưu/reload, bài tự nhập không điểm, sample submit/revise/history, bản sửa chưa nộp giữ nguyên, lỗi/thử lại, chờ lâu/quay lại, unknown/quota/unavailable/not-assessable/partial, lỗi lưu/leave/conflict, VI/EN, highlight/return, Tab/Escape/dialog wrap, native undo/redo, Unicode và paste dài, offline cục bộ.

Các CSS viewport đã đo: 1366×900, 1280×800, 1024×768, 768×1024, 375×812, 320×568, 812×375. Không thấy tràn ngang ở editor/review đã quan sát. Reduced motion: nút primary có transition 0s, animation none.

Chưa xác nhận 200% browser zoom (shortcut không đổi viewport/DPR), bàn phím ảo/IME trên máy thật, screen reader, đóng/mở lại phiên, storage bị chặn thật hoặc backend/auth thật. Không có tuyên bố accessibility hay chất lượng chấm điểm đầy đủ.

Không tạo/sửa/chạy test; không chạy lint hoặc production build. Dev server phục vụ xem UI được phép. LSP cuối trên 6 file: 5 clean, `styles.css` có 4 cảnh báo CSS language server không nhận Tailwind `@source`; không có lỗi trong pass primary này. Đây không thay thế owner verification.
