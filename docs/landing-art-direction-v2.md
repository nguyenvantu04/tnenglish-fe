# Landing TN English — Art direction v2 (product-fidelity)

> Thay thế hướng ở `docs/landing-motion-system.md`. Lý do: bản v1 dựng minh hoạ cách điệu
> (thanh sóng + pill từ) chứ chưa dựng **chính giao diện sản phẩm**, và phần thân trang lặp lại
> một lưới 3 card giống nhau. Yêu cầu mới: visualization phải trung thực với UI thật của app
> ("chuẩn màu sắc sản phẩm"), mỗi section một nhịp thị giác khác nhau, và có ít nhất một demo
> tương tác có nghĩa.

## 1. Phân tích vì sao bản v1 chưa hấp dẫn

| Vấn đề                                                                                | Bằng chứng                                                                 | Hệ quả                                                                         |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Hero mô tả sản phẩm bằng ẩn dụ (sóng + câu minh hoạ) chứ không cho thấy màn hình thật | `landing-panel` chỉ có waveform + một câu + progress                       | Người xem biết "có nghe chép chính tả" nhưng không thấy sản phẩm trông thế nào |
| Thân trang lặp nhịp: 3 card giống hệt nhau cho 3 kỹ năng                              | `.landing-cards` = `repeat(3, 1fr)` với cùng cấu trúc icon/title/copy/link | Mắt không có điểm dừng, section nào cũng "một hàng card"                       |
| Không có vấn đề của người học, chỉ có tính năng                                       | Không có section nào nói "vì sao nghe mãi vẫn không vào"                   | Thiếu mạch chuyện vấn đề → giải pháp                                           |
| Demo tương tác chưa có: chỉ có nút replay một hiệu ứng trang trí                      | `[data-demo-replay]` phát lại animation                                    | Không chứng minh được giá trị sản phẩm                                         |
| Dữ liệu sản phẩm thật không được dùng                                                 | Dataset mở 2.083 từ nằm sẵn trong repo, chưa xuất hiện trên landing        | Nội dung chung chung, không đặc trưng TN English                               |

## 2. Ba hướng art direction

|          | **A. Product-fidelity editorial**                                                                                                        | B. Cinematic dark studio                   | C. Duolingo-style playful           |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------- |
| Ý tưởng  | Trang là một **bản trình diễn sản phẩm**: mỗi kỹ năng là một màn hình thật của app, đặt trong bố cục editorial sáng, nhịp điệu khác nhau | Nền tối, spotlight, sản phẩm như thiết bị  | Gradient rực, mascot, bubble        |
| Ưu       | Trung thực, dễ cập nhật khi UI đổi, tận dụng đúng token hiện có                                                                          | Kịch tính                                  | Vui                                 |
| Nhược    | Đòi hỏi dựng UI thật kỹ                                                                                                                  | Vi phạm R10 (light-only); lấn khối Premium | Lệch giọng tự học; đã có ở khu game |
| Kết luận | **Chọn**                                                                                                                                 | Loại                                       | Loại                                |

## 3. Nhịp thị giác từng section (không section nào lặp layout)

| #   | Section          | Layout                                                                        | Visualization thật                                                                                     |
| --- | ---------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | Hero             | 2 cột lệch 1.02/0.98                                                          | **Dictation workspace thật**: player 48px, replay/last-3s, speed pills, slots từ khoá, transcript diff |
| 2   | Vấn đề người học | Dải editorial full-width, chữ lớn, không card                                 | Một câu tiếng Anh bị "nhoè" ở các đoạn nối âm, sáng dần theo cuộn                                      |
| 3   | Dictation        | Khung app đảo nhịp: màn hình bên **trái**, các bước bên phải + ghim theo cuộn | Transcript từng segment + diff đúng/sai, progress theo câu                                             |
| 4   | Shadowing        | Panel bo góc nền brand-50 nhạt (không dàn trải toàn chiều rộng)               | **Score panel thật**: waveform, chip từ đúng/sai, chip phoneme kèm điểm                                |
| 5   | Vocabulary       | Dải card ngang (khác hẳn lưới dọc) + demo tương tác                           | **Thẻ từ thật** từ dataset mở + quiz chọn nghĩa có chấm điểm                                           |
| 6   | FAQ              | 2 cột                                                                         | —                                                                                                      |
| 7   | CTA cuối         | Panel gradient                                                                | —                                                                                                      |

## 4. Dữ liệu thật dùng trên trang

- Nguồn: `tools/vocab_open/open_dataset.json` (23 bộ, 2.083 từ A1–B1; Oxford 3000/5000 + FVDP Anh–Việt GPL + ipa-dict + Wiktionary CC-BY-SA).
- Trích nguyên văn `text`, `ipa`, `partOfSpeech`, `translation`, `example`, `exampleTranslation`, `cefrLevel` của một số từ tiêu biểu (achieve, improve, journey, habit, patient…).
- Không bịa số liệu, không testimonial, không "48k học viên". Các con số duy nhất được phép là cấu trúc thật: 3 kỹ năng, 4 bước của một vòng luyện, 2.083 từ / 23 bộ (đếm trực tiếp từ file dataset).

## 5. Màu sắc & token

- Chỉ dùng token trong `DESIGN.md §1` (brand, surface, outline, hairline, danger, gold). Không hex thô.
- Trạng thái đúng/sai của chip mô phỏng **đúng ngữ nghĩa** panel thật (đúng = emerald, sai = danger) nhưng dùng token semantic của dự án thay cho `green-500`/`red-500` mà component thật đang dùng — visualization giữ đúng hue, markup mới vẫn hợp R1/R7.
- Đậm nhạt giữ nguyên tỉ lệ 60/30/10 của brand: nền `surface` chủ đạo, brand chỉ ở điểm nhấn.

## 6. Motion (phục vụ trải nghiệm sản phẩm, không trang trí)

1. **Hero**: chữ hiện theo dòng có mask → workspace trượt vào → slot từ khoá sáng dần → waveform "phát" theo vận tốc cuộn (biến `--energy`).
2. **Vấn đề**: các cụm nối âm sáng dần theo cuộn (giải thích trực quan vì sao khó nghe).
3. **Dictation**: ghim theo cuộn, 3 chặng nghe → viết → đối chiếu; từ hiện dần, từ sai gạch + chip sửa.
4. **Shadowing**: waveform + chip từ sáng lần lượt (stagger) khi vào khung nhìn; vòng điểm chạy tới đích và số đếm tăng dần; chip phoneme yếu (<60) đổi màu trạng thái.
5. **Vocabulary**: thẻ từ thật trượt ngang theo cuộn; quiz là tương tác thật của người dùng.
6. Micro-interaction: CTA magnetic, spotlight theo con trỏ trên thẻ, scrollspy nav, FAQ mở mượt.
7. `prefers-reduced-motion`: nhánh riêng của `gsap.matchMedia()` — không ẩn, không ghim, nội dung ở trạng thái cuối.

## 7. Bằng chứng QA (đo trên trình duyệt thật, không suy đoán)

### 7.1 Cấu trúc render

7 section theo đúng thứ tự: hero → problem → dictation → shadowing → vocabulary → faq → CTA cuối. Trong DOM có 2 `work-window` (hero + màn dictation), 72 thanh sóng (2×36), panel điểm với 5 chip từ + 3 chip phoneme, rail 5 thẻ từ thật, 4 lựa chọn quiz, 3 chunk nối âm, 3 dòng segment; pin spacer chỉ xuất hiện từ 1024px; không tràn ngang; chiều cao trang 7468px.

### 7.2 Scroll storytelling của màn dictation (ghim theo cuộn)

| Cuộn  | Counter | Bước active | Segment active | Từ chờ gõ | Từ bị đánh dấu | Khối sửa | Đồng hồ | Energy sóng |
| ----- | ------- | ----------- | -------------- | --------- | -------------- | -------- | ------- | ----------- |
| +300  | 01      | 0           | 0              | 5         | 0              | ẩn       | 0:00    | 0.300       |
| +900  | 01      | 0           | 0              | 5         | 0              | ẩn       | 0:08    | 0.589       |
| +1500 | 02      | 1           | 1              | 0         | 0              | ẩn       | 0:08    | 0.120       |
| +2100 | 03      | 2           | 2              | 0         | 1              | hiện     | 0:08    | 0.549       |

Ba chunk của dải "vấn đề" đều chuyển sang `is-sharp` khi vào khung nhìn (3/3).

### 7.3 Panel shadowing

Đích 78 → hiển thị 78; vòng `stroke-dasharray: 327` và `stroke-dashoffset` chạy tới 72 (= 327 × 0.22, khớp `--score-offset`); 5/5 chip từ và 3/3 chip phoneme hiện; chip từ sai dùng `danger-600`; chip phoneme yếu `/ɡl/48` được đánh dấu `danger-600`.

### 7.4 Quiz tương tác (demo sản phẩm thật)

- Chọn đúng: `vocab-feedback.is-right`, viền trái `#10b981`, điểm 1/1, đáp án đúng được đánh dấu, 4 nút disable.
- Chọn sai: `vocab-feedback.is-wrong`, viền trái `danger-600`, đánh dấu đúng 1 sai + 1 đúng, điểm 1/2.
- "Từ tiếp theo": từ mới (`improve`), feedback xoá, nút mở lại, điểm giữ nguyên.
- Phản hồi kèm ví dụ thật của từ (`to make much progress in one's studies` — "tiến bộ nhiều trong học tập").

### 7.5 Kiểm thử & build

- `ng test`: **42 file / 268 test PASS**, riêng landing 11 test (cấu trúc 7 section, không số liệu bịa, các màn sản phẩm tồn tại, quiz chấm đúng/sai + sang từ mới, mọi lựa chọn quiz đều là dữ liệu thật).
- `ng build --configuration production`: PASS. Chunk lazy `landing-page` 306 kB thô / **79.8 kB gzip**; CSS component 40.9 kB (dưới ngưỡng 80 kB).
- Console: chỉ còn cảnh báo abort của View Transition ở tầng router — **tái hiện được ở `/vocab`**, tức là hành vi sẵn có của app (`withViewTransitions()`), không phải do trang landing; cùng với lỗi API offline vì backend `localhost:8080` không chạy.

### 7.6 Vòng QA trực quan thứ hai (review độc lập → sửa → đo lại)

| Phát hiện của review                                        | Cách sửa                                                                                              | Số đo xác nhận                                                                                                                |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Số `78` chen sát vòng điểm và nhãn "Điểm mẫu"               | Đưa số vào **giữa vòng**, nhãn xuống dưới; vòng tăng lên 9rem                                         | `numberInsideRing: true`, vòng 144×144, `stroke-dashoffset` vẫn chạy tới 72                                                   |
| Dải magenta full-bleed quá nặng, phá nền sáng               | Thay bằng **panel bo góc nền brand-50** + viền brand-200, chữ tối                                     | nền panel `color(srgb 1 0.9604 0.9774)`, viền `rgb(255,207,223)` 1px, radius 32px, `sectionBg: none`, tiêu đề `rgb(33,26,28)` |
| Hero và Dictation trùng nhịp (cùng 2 cột, khung bên phải)   | **Đảo nhịp** màn dictation: màn hình bên trái, các bước bên phải                                      | `windowOnLeft: true` — screen `left 105`, steps `left 857`                                                                    |
| Chấm `........` và ô xám của từ chưa gõ trông như wireframe | Từ chưa gõ thành **ô trống có gạch chân**; dãy chấm thành **thanh tiến độ mảnh** có vạch chia theo từ | pending: `background: rgba(0,0,0,0)` + `inset 0 -2px 0`; track cao 4.8px, 13 vạch đã tô                                       |
| Chữ IPA hơi nhạt                                            | `brand-700` + `font-weight: 500`                                                                      | —                                                                                                                             |
| Rail mobile cắt thẻ thứ hai, có thanh cuộn thô              | Ẩn scrollbar của rail, thẻ rộng `min(78vw, 16rem)` để thẻ sau lộ rõ                                   | thẻ 256px (66vw), **peek 98px**, `scrollbarWidth: none`, không tràn trang                                                     |

Cũng sửa một lỗi thứ tự CSS do chính bản vá gây ra: override mobile của `.vocab-card` bị rule cơ bản đứng sau ghi đè (đã chuyển xuống sau khối `min-width: 1024px`).
