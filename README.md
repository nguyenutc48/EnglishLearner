# 🦉 LingoOwl — học ngoại ngữ cùng AI

Ứng dụng web **PWA** tự học **tiếng Anh 🇬🇧, tiếng Hàn 🇰🇷 và tiếng Trung 🇨🇳** cho người Việt, luyện đủ **4 kỹ năng Nghe – Nói – Đọc – Viết** với AI chạy cục bộ qua **Ollama**. Có XP, chuỗi ngày học (streak), huy hiệu, hạng (league) và **bảng xếp hạng công bằng**. Chạy hoàn toàn trên máy của bạn bằng Docker.

## Tính năng

| Kỹ năng | Cách học |
|---|---|
| 🎧 **Nghe chép chính tả** (như dailydictation.com) | AI viết một câu chuyện theo cấp độ → nghe từng câu (giọng đọc của trình duyệt, có nút đọc chậm 🐢) → gõ lại. So khớp từng từ, đánh dấu đúng / sai chính tả / thiếu / thừa; có gợi ý (chữ cái đầu) và xem đáp án. |
| ✍️ **Viết (dịch Việt → Anh)** | Một đoạn văn tiếng Việt, dịch từng câu. Nút **Kiểm tra** chỉ ra lỗi chính tả/ngữ pháp và *gợi ý cách viết tiếp câu của chính bạn* — **không tự sửa hộ**. Nút **Nộp câu** để chấm điểm và xem câu mẫu. |
| 🗣️ **Hội thoại (Nói)** | Role-play với AI (khách sạn, nhà hàng, trường học…). AI nói (TTS), bạn trả lời bằng **giọng nói** (nhận dạng giọng nói) hoặc gõ; AI sửa lỗi, đưa câu tự nhiên hơn. |
| 📖 **Đọc to** | Đoạn văn **trôi dần lên** như teleprompter, bạn đọc to và **ghi âm** để nghe lại; nhận dạng giọng nói tô màu từng từ đọc đúng/sót và chấm độ phủ. Sau đó có câu hỏi đọc hiểu. |

* **3 ngôn ngữ** học song song, đổi bằng một chạm ở màn hình chính (mỗi ngôn ngữ có lộ trình bài học riêng; XP và streak dùng chung, bảng xếp hạng lọc được theo ngôn ngữ).
* **6 cấp độ** cho mỗi ngôn ngữ: 🧒 *Basic · Bé* (trẻ 4–10 tuổi, chữ to), 🌱, 🌿, 🌳, 🚀, 👑 — gắn với chuẩn CEFR (Anh), **TOPIK** (Hàn: Pre-TOPIK → TOPIK 5–6) và **HSK** (Trung: Pre-HSK → HSK 6).
* **Tiếng Hàn / Trung**: hiện kèm phiên âm **romaja / pinyin** (tắt được ở Hồ sơ), gợi ý chép chính tả cho chữ Hán bằng pinyin, chấm Đọc to theo từng *chữ Hán* (tiếng Trung) hoặc từng *cụm từ* (tiếng Hàn), nhận dạng giọng nói `ko-KR` / `zh-CN`, chọn giọng đọc riêng cho từng ngôn ngữ. Cần bàn phím Hangul / pinyin trên thiết bị để gõ đáp án.
* **Bài học vô hạn** ở mỗi kỹ năng × cấp độ; **dễ → khó** liên tục: bài 1 rất nhẹ, độ dài và độ phức tạp tăng dần (ổn định sau ~25 bài); cứ 5 bài có 1 bài 🏆 *thử thách* (+50% XP).
* **Gamification**: XP, mục tiêu hằng ngày, 🔥 streak (+ băng bảo vệ 🧊), 14 huy hiệu, 5 hạng (Đồng → Kim cương), pháo giấy 🎉.
* **PWA**: cài lên điện thoại/máy tính, mở nhanh nhờ service worker, giao diện sáng/tối tự động.
* 📚 **Từ điển đa ngôn ngữ Anh · Hàn · Trung ⇄ Việt** (tab *Từ điển*): tự nhận ngôn ngữ/hướng dịch (Hangul → Hàn, chữ Hán → Trung, tiếng Việt có dấu → dịch sang ngôn ngữ đang chọn), tra từ (phiên âm / romaja / pinyin, hanja hoặc chữ phồn thể, loại từ, nghĩa, ví dụ có 🔊) hoặc dịch cả câu/đoạn; kết quả được cache; ⭐ lưu vào **Sổ từ** cá nhân.
* 🔎 **Tra nhanh ngay trong bài**: chạm vào một từ bất kỳ (tiếng Anh, Hàn hoặc Trung — trong bài đọc, hội thoại, đáp án…) để hiện bảng nghĩa; bôi đen một đoạn rồi bấm **Dịch**. Tắt/bật ở Hồ sơ → *Chạm vào từ để tra nghĩa*.
* 🔁 **Nghe chép phát lặp**: chọn phát 1–10 lần liên tiếp hoặc lặp vô hạn, chỉnh khoảng nghỉ và tốc độ ngay trong bài (⚙ *Cài đặt phát*) hoặc ở Hồ sơ.
* 👩👨 **Chọn giọng nam/nữ**, giọng Mỹ/Anh (tiếng Anh) hoặc một giọng cụ thể, cài riêng cho từng ngôn ngữ. Muốn nghe tiếng Hàn/Trung, thiết bị cần có giọng đọc tương ứng (Windows: *Cài đặt → Thời gian & ngôn ngữ → Giọng nói*). Trình duyệt không cung cấp giới tính nên app đoán theo tên giọng; nếu máy không có giọng nam/nữ phù hợp, app mô phỏng bằng cách đổi cao độ.
* 🔄 **Tự cập nhật**: build lại server là mọi thiết bị tự nhận bản mới (xem bên dưới).

## Chạy bằng Docker

Yêu cầu: Docker Desktop và [Ollama](https://ollama.com) đang chạy trên máy với một model đã tải, ví dụ:

```powershell
ollama pull qwen3:14b
```

```powershell
docker compose up -d --build
```

Mở **http://localhost:3000** → tạo tài khoản → học.

Cấu hình qua biến môi trường (xem [`.env.example`](.env.example), tạo file `.env` để ghi đè):

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `OLLAMA_URL` | `http://host.docker.internal:11434` | Địa chỉ Ollama (trên host) |
| `OLLAMA_MODEL` | `qwen3:14b` | Model dùng để sinh bài & chấm (bất kỳ model hỗ trợ JSON/structured output) |
| `OLLAMA_CONCURRENCY` | `1` | Số yêu cầu Ollama chạy đồng thời |
| `APP_TZ` | `Asia/Ho_Chi_Minh` | Múi giờ tính ngày học / streak / tuần xếp hạng |
| `PREFETCH` | `true` | Sinh sẵn bài kế tiếp trong nền |
| `DAILY_XP_CAP` | `1500` | Trần XP mỗi ngày |
| `PORT` | `3000` | Cổng web |

Dữ liệu (SQLite) nằm trong volume Docker `english_data` (`/data`). Trên Linux hãy cho Ollama lắng nghe ngoài loopback (`OLLAMA_HOST=0.0.0.0`) để container truy cập được.

> **Micro & giọng nói**: trình duyệt chỉ cho dùng micro ở `localhost` hoặc **HTTPS**. Nhận dạng giọng nói (bài Đọc & Nói) dùng dịch vụ có sẵn của **Chrome/Edge**; trình duyệt khác vẫn học được (gõ câu trả lời / tự đánh giá khi đọc). Muốn học từ điện thoại trong mạng LAN cần đặt sau HTTPS (ví dụ Caddy, Cloudflare Tunnel, Tailscale serve).

## Cập nhật phiên bản (client luôn nhận bản mới)

Sau khi sửa code chỉ cần:

```powershell
docker compose up -d --build
```

Server tính **mã build** (hash toàn bộ thư mục `public/`) và nhúng vào `index.html`, `/sw.js` (sinh động, `no-store`) và header `X-App-Build` của mọi API. Client phát hiện bản mới qua: lúc mở app, khi quay lại tab, mỗi 15 phút, hoặc ngay khi gọi API. Khi có bản mới:

* App cũ (kể cả đang kẹt service worker/cache của bản trước) tự xoá cache cũ và tải lại đúng 1 lần.
* Đang làm bài thì chỉ hiện banner "Có phiên bản mới"; thoát bài (hoặc bấm *Cập nhật ngay*) mới tải lại, không mất tiến độ.
* Hồ sơ → *Cập nhật* hiển thị phiên bản hiện tại và có nút **Kiểm tra cập nhật**.

> iPhone/iPad: ứng dụng đã thêm vào Màn hình chính cũng tự cập nhật theo cách trên (mở lại app một lần là nhận bản mới).

## Xếp hạng công bằng như thế nào?

1. **Cùng một bài cho mọi người.** Độ khó, chủ đề, độ dài, điểm tối đa của bài số *N* là hàm cố định của `(kỹ năng, cấp độ, N)`. Nội dung bài do AI sinh **một lần duy nhất** rồi lưu vào CSDL (khoá `UNIQUE(lang, skill, level, idx)`), người sau nhận đúng bản đó.
2. **Server chấm điểm**, client chỉ gửi câu trả lời. Chép chính tả và đọc to chấm bằng thuật toán xác định (khoảng cách Levenshtein theo từ / LCS). Viết & Nói do AI chấm với `temperature = 0`, seed cố định, **cache theo nội dung câu trả lời** và trộn thêm thành phần xác định (độ trùng từ với câu mẫu) → cùng câu trả lời luôn ra cùng điểm.
3. **XP = điểm tối đa của bài × độ chính xác.** Điểm tối đa phụ thuộc số câu và hệ số cấp độ (Bé ×1.0 … Nâng cao ×2.3); bài thử thách ×1.5.
4. **Không "cày" được:** làm lại bài chỉ được cộng *phần XP vượt kỷ lục cũ*. Gợi ý (−10%), xem đáp án (trần điểm), thử lại nhiều lần (−5%/lần) đều bị trừ. Có **trần XP mỗi ngày**.
5. **Streak**: +2% XP cho mỗi ngày liên tiếp (tối đa +20%); mỗi mốc 7 ngày tặng 1 🧊 băng bảo vệ (tự dùng khi lỡ đúng 1 ngày).
6. Bảng xếp hạng theo **Hôm nay / Tuần / Tháng / Mọi lúc**, lọc theo cấp độ; đồng điểm thì ai đạt trước xếp trên.

## Nâng cấp từ bản chỉ có tiếng Anh

CSDL cũ được **tự động di trú** khi server khởi động (bảng `lessons` thêm cột `lang`, mọi bài và tiến độ cũ được giữ nguyên và gán là tiếng Anh). Nên sao lưu thư mục dữ liệu trước khi nâng cấp: `docker cp english-learner:/data ./backup`. Tên container/service vẫn là `english-learner` / `english` để không hỏng cấu hình mạng hoặc tunnel đang dùng.

## Kiến trúc

```
server/            Node 24 + Express + SQLite (node:sqlite, không cần build native)
  languages.js     Cấu hình 3 ngôn ngữ (en/ko/zh): tách từ, nhãn cấp độ, giọng đọc, độ dài quy đổi
  curriculum.js    Giáo trình xác định: cấp độ, chủ đề, độ khó, XP, hạng
  lessons.js       Sinh bài bằng AI (structured output) + lưu DB + sinh trước trong nền
  ollama.js        Client Ollama + hàng đợi ưu tiên (người dùng ngắt được job nền)
  scoring.js       Chấm điểm thuần xác định (diff từ, LCS, F1)
  evaluate.js      Chấm Viết/Nói bằng AI, cache kết quả
  gamification.js  XP, streak, huy hiệu, bảng xếp hạng
  routes.js        REST API (/api/…)
public/            PWA thuần JS (ES modules), không cần bước build
  sw.js, manifest.webmanifest, js/lang.js (tiện ích ngôn ngữ), js/views/*, js/players/* (4 kỹ năng)
tests/             Unit test (node --test)
```

Chạy kiểm thử: `npm test` · Chạy không Docker: `npm install && npm start` (cần Node ≥ 22.13, biến `OLLAMA_URL=http://localhost:11434`).

## Giấy phép

MIT
