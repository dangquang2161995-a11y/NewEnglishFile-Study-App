# NewEnglishFile Study App

App học bộ **New English File** (6 cấp: Beginner → Advanced) — sách PDF, audio, bài tập CD-ROM và đề kiểm tra trong một chỗ.
Tauri 2 + React + TypeScript. Không cần mạng, không cần AI.

## Cách app tìm dữ liệu

App **không chép** dữ liệu. Nó đọc thẳng thư mục `Tiếng anh` của bạn:

```
Tiếng anh\
 ├─ 1.BEGINNER … 6.ADVANCED     ← file gốc, giữ nguyên
 └─ _nef_data\
     ├─ library.json            ← danh mục (đường dẫn TƯƠNG ĐỐI)
     ├─ exercises\*.json        ← bài tập chuyển từ XML của CD-ROM
     ├─ tests\<cấp>\            ← đề + audio lấy ra từ file .nrg
     ├─ audio\beginner\         ← audio đề Beginner đổi từ .wma sang .mp3
     └─ tools\build_library.py  ← bộ quét
```

Vì mọi đường dẫn đều tương đối, **chép cả thư mục `Tiếng anh` sang máy khác / ổ khác rồi mở app, bấm "Đổi thư mục…" chọn lại là xong**. Tiến độ học lưu trong app trên máy, không mất khi đổi thư mục.

## Chạy app (Windows)

Cần có (máy đã từng build app Tauri thì đã đủ):
- Node.js 18+
- Rust (rustup) + Microsoft C++ Build Tools
- WebView2 (Windows 10/11 có sẵn)

```bash
npm install
npm run tauri dev      # chạy thử
npm run tauri build    # tạo file cài đặt: src-tauri/target/release/bundle/nsis/*.exe
```

Lần đầu mở app → **Chọn thư mục…** → chọn thư mục `Tiếng anh`.

## Khi thêm / sửa file dữ liệu

Chép file mới vào đúng thư mục cấp độ rồi chạy lại bộ quét (cần Python 3; `--extract` cần thêm ffmpeg):

```bash
python "E:\Tiếng anh\_nef_data\tools\build_library.py" "E:\Tiếng anh"            # quét nhanh
python "E:\Tiếng anh\_nef_data\tools\build_library.py" "E:\Tiếng anh" --extract  # + giải nén .nrg, đổi .wma
```

Trong app bấm **Tải lại thư viện**.

## Tính năng

- **Đọc sách cuộn liên tục**: lăn chuột để cuộn, Ctrl + lăn để phóng to, PageUp/PageDown lật trang.
- **Ghi chú trên sách/đề**: nháy đúp chuột để gõ chữ; giữ chuột 0,5 giây rồi kéo để vẽ (tích ô, khoanh); ✏️ Bút, 🖍 Tô, 🧽 Tẩy; đổi màu/độ dày. Ghi chú lưu trong app, không sửa file PDF gốc. Nút ❓ Hướng dẫn trên thanh công cụ sách.
- **Khớp audio với sách**: nút ▶ 1.12 ngay trên trang sách phát đúng bài; sách tự lật theo bài đang nghe. Elementary và một phần Beginner được nhận dạng tự động; các cấp khác bấm 📍 cạnh bài nghe rồi bấm lên trang để gắn (1 lần).
- **Bôi đen chữ** (cần mạng): 🌐 Dịch tiếng Việt · 🔤 Phiên âm IPA + nghe + nghĩa · ✔ Ngữ pháp (LanguageTool) · 🧩 Cấu trúc câu (từ loại, chủ ngữ/động từ, thì + công thức tiếng Việt, câu điều kiện, bị động…; phần này chạy offline). ⭐ lưu vào Sổ từ vựng.
- **Audio Workbook**: khi mở Workbook, cột 🎧 Nghe chuyển sang audio Workbook; bấm "Gắn lần lượt" để gắn nút ▶ vào từng bài nghe trong sách bài tập.

- **Bài học theo File**: sách mở bên trái (Student's Book / Workbook / Teacher's Book / Key), bên phải là bài nghe, bài tập và đề của File đó. Bấm 📌 để app nhớ trang đầu của mỗi File.
- **Trình phát audio**: tua, lặp A–B, lặp bài, tốc độ 0.5–1.5×. Phím tắt: Space, ← →.
- **Luyện tập** (từ CD-ROM): chép chính tả từng câu (Int/Upper/Adv), ngữ pháp trắc nghiệm / viết lại câu, từ vựng điền từ (có audio hoặc giọng máy đọc), Words & Phrases (Beginner), trắc nghiệm đọc hiểu, cấu tạo từ, bảng phát âm. Điểm được lưu.
- **Đề kiểm tra**: Entry / Quick / File / Progress / End-of-course test, đáp án, transcript, audio đề. File .doc mở bằng Word.
- **Tiến độ**: đánh dấu File đã học, nút "Học tiếp" ở trang chủ.

## Dữ liệu học của bạn

Tiến độ, điểm, ghi chú/nét vẽ trên sách, nút 📍 đã gắn, sổ từ và lịch ôn được lưu trong `Tiếng anh\_nef_data\user\state.json` (kèm bản sao lưu `state.json.bak`). Chép cả thư mục `Tiếng anh` sang máy khác là mang theo hết.

## Phụ đề cho mọi bài nghe

Chạy `Tiếng anh\_nef_data\tools\tao_phu_de.bat` (cần Python 3; tự cài faster-whisper). Máy có card NVIDIA chạy nhanh hơn. Có thể dừng và chạy tiếp. Sau đó trong app bấm 📝 Phụ đề trên thanh phát nhạc: đọc theo, chép chính tả từng câu, nói đuổi có thu âm.

## Giới hạn hiện tại

- Audio sách học **Pre-Intermediate** là 1 file dài cho mỗi CD (chưa cắt theo bài).
- Track audio **Intermediate** chưa ghép với số bài trong sách (nghe theo CD ở tab Nghe).
- Thiếu audio Workbook **Elementary** và vài trang cuối Workbook **Pre-Intermediate**.
- Sách scan chưa OCR nên chưa tìm kiếm chữ trong sách được.
