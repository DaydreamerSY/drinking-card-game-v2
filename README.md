# Drinking Card Game (web)

Bản web của game bốc bài uống bia, port từ project Godot cũ ([Drinking-game](https://github.com/DaydreamerSY/Drinking-game)).
Chạy thẳng trên trình duyệt điện thoại, không cần cài đặt, chơi được cả khi mất mạng.

**Chơi:** https://daydreamersy.github.io/drinking-card-game-v2/

## Cách chơi

1. Bấm **Come and Play**, chọn chế độ, **tửu lượng** của bàn và gói bài.
2. Chạm lá bài để **lật**, làm theo nội dung, rồi **vuốt** lá bài đi để bốc lá tiếp theo.
3. Trên máy tính: `Space`/`Enter`/`→` để lật hoặc bỏ bài, `←` để ném sang trái.

Ván đang chơi được lưu lại, tắt trình duyệt mở lại vẫn **Chơi tiếp** được.

## Chế độ

| Chế độ | Deck | Ghi chú |
| --- | --- | --- |
| **Nhóm bạn** | Cơ bản + gói tuỳ chọn (Công sở, 18+) | Chơi đông người |
| **Tới nái 18+** 😈 | Tới nái + 18+ | Cho cặp đôi (hoặc nhóm: "người ấy" là người bạn chọn khi bốc lá) |
| **Couple 18+** 💋 | Couple + Tới nái | Chỉ dành cho couple, đô cao hơn, dùng tiếng lóng thay từ nhạy cảm ("chuyện ấy", "mây mưa", "lâm trận", "áo mưa", tư thế tiên ông vác cày, cưỡi ngựa, úp thìa...) |

Hai mode 18+ có cổng xác nhận tuổi; mọi thử thách đụng chạm đều kèm "nếu người ấy đồng ý" hoặc lựa chọn uống thay.

## Tửu lượng và độ "xỉn"

Chọn ở đầu game, ảnh hưởng tới 2 thứ:

- **Hiệu ứng xỉn tăng dần đều** theo số lá đã lật: `độ xỉn = số lá đã lật / số lá tới max`.
  Con kiến max sau ~22 lá, Sương sương ~36, Dân chơi ~55, Bợm nhậu ~80, Hũ chìm ~110.
- **Thứ tự lá bài**: mỗi lá có `Level` (độ đô 1-5). Deck tăng đô dần từ `startLevel` lên `peakLevel`
  rồi giữ nhịp "nặng - nhẹ" xen kẽ. Tửu lượng yếu thì đô thấp, lá nặng bị đẩy về cuối và có lá
  **Giải lao** (uống nước, ăn mồi, chốt phương án về nhà) dày hơn. Hai lá liền nhau tránh trùng loại.

Hiệu ứng theo độ xỉn (chỉ dùng `transform`/`opacity`, chạy trên GPU):

| Hiệu ứng | Mô tả |
| --- | --- |
| Lật bài | chậm hơn, lật quá đà rồi lắc lư, nghiêng trục, có khi xoay thêm 1 vòng, xỉn nặng thì **lật hụt** rồi mới lật được |
| Bỏ bài | quỹ đạo lảo đảo, xoáy mạnh hơn, khựng giữa không trung (nấc), xỉn nặng thì **tuột tay** rơi xuống |
| Kéo bài | lá bài trễ theo ngón tay, tay run |
| Màn hình | cả bàn chơi lắc lư, nhìn đôi (chữ bị bóng mờ trôi), chữ uốn éo, viền tối dần, ám màu, **chớp mắt**, **nấc cụt** (rung máy) |
| Hạt | vệt sáng theo ngón tay; bong bóng bia nổi lên |

Riêng hai mode 18+ ("độ nóng" thay cho "độ xỉn"):

| Hiệu ứng | Mô tả |
| --- | --- |
| Nhịp tim | màn hình, lá bài và đồng hồ đo đập theo nhịp "thình thịch", nhịp nhanh dần theo độ nóng; viền đỏ hồng nóng lên theo từng nhịp |
| Hơi nước | màn hơi mờ bốc lên từ dưới đáy như kính bị đọng hơi |
| Lật bài | lật hé một góc, ngập ngừng rồi mới lật hẳn; lật xong có dấu son môi in lên lá bài, tim/môi bung ra, máy rung theo nhịp tim |
| Bỏ bài | lá bài bay đi để lại vệt trái tim lấp lánh |
| Hạt | tim bay lên, cánh hoa hồng rơi, lấp lánh; mode Couple có thêm dấu son môi hiện rải rác |

Thêm `?xin=0.8` vào URL để xem trước hiệu ứng ở độ xỉn 80% (`?local=1` để chơi bằng bản `data/cards.json` thay vì Google Sheet). Cài đặt có mức **Đầy đủ / Nhẹ / Tắt** cho người dễ chóng mặt
(mặc định là Nhẹ nếu máy bật *reduce motion*).

## Nội dung bài (Google Sheet)

Nội dung nằm ở tab **Contents** của [Google Sheet](https://docs.google.com/spreadsheets/d/1TIEmAhKgK1IX2-0EfAxEZ73ruPjLnO1KOa8HiZ4dJgQ/edit).
Game đọc sheet trực tiếp (endpoint `gviz` có CORS), cache lại trên máy, nếu offline thì dùng bản `data/cards.json` đi kèm.
Sửa sheet là game tự cập nhật ở ván mới (hoặc **Cài đặt → Cập nhật từ Google Sheet**).

| Cột | Giá trị |
| --- | --- |
| `Content` | nội dung lá. Viết `||đáp án||` ở cuối để tạo đáp án ẩn (chạm để xem) |
| `Level` | độ đô 1-5: 1 khởi động nhẹ ... 5 max đô (cạn ly, bí mật sâu, thử thách táo bạo) |
| `Category` | Ai mà, Chỉ định, Cả bàn, Minigame, Thử thách, Thật lòng, Luật, Giải lao |
| `Pack` | Cơ bản, Công sở, 18+, Tới nái, Couple |
| `Status` | giữ / sửa / mới (chỉ để review, game bỏ qua) |

Lần review 2026-11-26: 255 lá cũ gom từ các tab → giữ 41, sửa 190 (chính tả, viết rõ luật, thêm lựa chọn uống thay,
thêm điều kiện đồng ý cho thử thách đụng chạm), xóa 24 (trùng lặp, nhắc tới chất cấm), thêm 407 lá mới → 638 lá; sau đó thêm 65 lá Couple → **703 lá**.
Chi tiết từng lá ở `content/review-log.csv` và tab *Review 2026-11-26* trên sheet. Tab cũ được backup ở *Contents backup 2026-11-26*.

Sửa nội dung bằng code: chỉnh `tools/build_content.py` rồi chạy `python tools/build_content.py`
(sinh `content/cards.csv`, `content/review-log.csv`, `data/cards.json`). Muốn đẩy lên sheet: chạy server local,
mở `tools/sheet-copy.html`, bấm copy rồi Ctrl+V vào ô A1 của tab Contents.

## Góp bài

Ai cũng góp được lá bài mới, nhưng **không có lá nào vào game mà chưa được duyệt**:

1. Người chơi bấm **Góp bài** (màn hình chính, Cài đặt, hoặc màn hết bài) hoặc mở [Google Form](https://docs.google.com/forms/d/e/1FAIpQLSfuteYvttcnOB9x1ukTTujSoK-FsfLoxrbz4XxSZqwuIDuzVA/viewform).
   Bạn nào quen GitHub thì mở issue theo mẫu *Góp bài*.
2. Bài gửi vào sheet riêng **"Góp bài Drinking Card Game - chờ duyệt"** (tách khỏi sheet nội dung game).
3. Tác giả duyệt, sửa chữ nếu cần, rồi chép lá được chọn sang tab `Contents` (hoặc thêm vào `tools/build_content.py`).

Sheet nội dung game để **chỉ xem** với người có link, nên không ai sửa thẳng được bài đang chạy trong game.

## Tối ưu cho trình duyệt

So với bản Godot (export web ~30 MB engine + mỗi lá bài là một RigidBody, tạo toàn bộ deck cùng lúc):

- Không framework, không build step. Toàn bộ HTML + CSS + JS ~90 KB (~26 KB gzip).
- Ảnh PNG 16-bit (~7 MB) → WebP vừa màn hình điện thoại (~147 KB); font → WOFF2 chỉ giữ Latin + tiếng Việt (~50 KB), preload.
- Chỉ render 3 lá trên bàn cùng lúc; mọi chuyển động dùng `transform`/`opacity` trong **một** vòng `requestAnimationFrame`,
  vòng lặp tự ngủ khi không có gì chuyển động và khi tab bị ẩn.
- Particle vẽ trên 1 canvas với sprite dựng sẵn + pool cố định, giới hạn DPR 1.5.
- Tự phát hiện máy yếu (FPS thấp liên tục) → giảm hạt, tắt bóng mờ.
- Service worker: chơi offline, tải lại tức thì; cài lên màn hình chính như app (PWA, fullscreen).
- Giữ màn hình sáng khi đang chơi (Wake Lock), rung nhẹ khi lật bài, hỗ trợ bàn phím và trình đọc màn hình.

## Chạy local

```powershell
python -m http.server 8765
```

Mở http://localhost:8765. Ảnh/font được sinh từ project Godot bằng `tools/optimize_assets.py` (cần `pillow fonttools brotli`).

## Góc khều donate

Game làm cuộc nhậu của bạn vui hơn? Tác giả xin khều nhẹ 1 ly trà đá (hoặc 1 két bia) để viết thêm bài mới.
Donate là tự nguyện, game không khóa tính năng nào.

<img src="assets/img/donate-qr.webp" alt="QR MoMo / VietQR - NGUYEN QUANG LOC" width="260">

Quét bằng MoMo hoặc app ngân hàng bất kỳ (VietQR / NAPAS 247), chủ tài khoản **NGUYEN QUANG LOC**.
[Mở ảnh QR](https://daydreamersy.github.io/drinking-card-game-v2/assets/img/donate-qr.webp)

Trong game, góc donate chỉ hiện lúc **bắt đầu ván mới, từ ván thứ 2 trở đi** (lúc cả bàn còn tỉnh và vẫn nhớ ván trước vui thế nào),
không bao giờ hiện giữa ván. Bấm "Lần sau nha" thì 3 ván sau mới xin lại; bấm "Đã donate" thì 45 ngày không xin nữa. Lúc nào cũng mở được trong Cài đặt.

## Lưu ý pháp lý

- **Chỉ dành cho người từ 18 tuổi** (Luật Phòng, chống tác hại của rượu, bia 2019, Điều 5: cấm người chưa đủ 18 tuổi uống rượu, bia).
  Game hỏi xác nhận tuổi ở lần chơi đầu.
- Luật cũng cấm **xúi giục, ép buộc người khác uống**: mọi lá bài đều có lựa chọn, ai không muốn thì từ chối; có lá Giải lao (nước lọc, ăn mồi,
  chốt phương án về nhà) và nhắc "Đã uống rượu bia, không lái xe".
- Nội dung 18+ nằm trong mode riêng, phải tự bật và xác nhận; chỉ dùng tiếng lóng, không có hình ảnh; mọi đụng chạm cần sự đồng ý.
- Game không thu thập dữ liệu nào: mọi thứ lưu trong trình duyệt (localStorage).

## Credits

- Hình nền, lá bài, nút: từ project Godot gốc.
- Font: ZT Mota của [Zelow Type](https://www.fontspace.com/zt-mota-font-f91368) (bản Việt hóa 1FTV; tác giả phát hành miễn phí),
  [Fraunces](https://github.com/undercasetype/Fraunces) (Undercase Type, SIL Open Font License 1.1) bản nghiêng, trục SOFT tối đa
  cho tiêu đề và chữ trên lá bài ở các mode 18+.

Chơi vui, uống có trách nhiệm. **Đã uống rượu bia, không lái xe.** Bạn chơi ngu đừng đổ tại bia rượu.
