# Claude tiếp quản bản xưởng kim loại của SmashFest

Hãy tiếp tục triển khai và tự kiểm thử bản này. Chủ dự án muốn các vật, trạng thái trúng đạn, bàn, pháo và bãi biển bám sát video và sáu ảnh đã gửi, có thể xoay và điều chỉnh trong cùng web editor. Hãy phân biệt gameplay với hình minh họa splash khi so sánh. Chỉ tái dựng vật thể của game trong các khung có quảng cáo.

## Checkout và nguồn tham chiếu

- Làm trên bản bàn giao từ checkout `D:\Smashfest\SmashFest-main`. Nhánh main đã pull fast-forward từ `469e923` lên `bda42b2` trước khi sửa. Kiểm tra HEAD và trạng thái trước khi bắt đầu.
- MP4 gốc trong Downloads có tên `1795749590620_693992925653808686_8562441630811143004.mp4` (105,50 giây, xoay dọc bằng metadata). Sáu JPG trong cùng thư mục có tiền tố `179574960`. ZIP nguồn ở `D:\Smashfest\smash-fest-547-apkpure-9774a5_Ingredients.zip`.
- Ảnh tĩnh đã cắt và đưa vào tab xưởng ở `lo-gom/public/reference`. 6,2 s thấy đáy lon và chóp nghiêng; 16,8 s thấy thanh cầu và cột nghiêng; 20,8 s thấy tấm vỏ tím tách trên cát; 54 và 87 s thấy mặt chính, mặt bên của khối sao; dưới bàn, mảnh của khối sao có màu vàng cam. Camera video chủ yếu chính diện. Mặt khuất, độ nhám và kích thước vật lý cần suy từ GLB và hình chiếu.
- Khởi chạy trong `lo-gom` bằng `npm ci` và `npm run dev -- --host 127.0.0.1 --port 3101`. Đường dẫn `/?panel=workshop` mở xưởng hợp nhất. `xuong-asset` là app đời trước đồng thời chứa các script tạo GLB.

## Bản đã có

- Ba màn tham chiếu đầu danh sách là Ba tháp thiếc, Hai bàn tím, Tường sao xanh. Các màn cũ nằm sau. Hai bàn dùng hai hình hộp va chạm với khoảng trống vật lý ở giữa.
- `metal-catalog.js`, `models.js`, `metal-finish.js` trong `lo-gom/src` ánh xạ 11 mục tiêu sang GLB nguyên vẹn/hỏng của ZIP. Thiếc/sắt dùng vật liệu PBR và đổi màu theo atlas UV. Mesh chứa nhiều cụm rời được tách theo liên thông; gameplay và xưởng dùng cùng template. Âm Can_Hit và Can_Break được trích từ ZIP.
- `asset-room.js` dùng chung renderer với game, có OrbitControls, chọn asset/trạng thái, kéo kích thước ba chiều, độ kim loại, độ nhám, khoảng bung, tốc độ, và xuất GLB. `workshop-demo.js` dùng cannon-es và playfield của game. Tham số ở tab này hiện tác động bản xem trước; va chạm thử dùng kích thước gameplay.
- `xuong-asset/scripts/create-model.mjs`, `create-table.mjs`, `create-beach.mjs`, `shore-props.mjs` dựng pháo cobalt, mâm phân múi, bàn phao, cổng, chòi, thuyền, cờ, ván và phụ kiện. Chạy ba script bằng Node từ xuong-asset. Copy các GLB kết quả từ public/models sang lo-gom/src/models sau mỗi lần chỉnh.
- Đã build cả hai app và chạy 2 test điểm thành công ở checkpoint. Trước lần chỉnh cuối về camera/phụ kiện, Edge 390 × 844 đã mở hết 26 lựa chọn lúc đó, chuyển sang trạng thái tách vỏ, bắn thử trong xưởng, quay lại game và giữ đúng 19 viên. Lượt đầu có 34 mục tiêu, 20 viên. Các bổ sung sau lần chạy này cần đối chiếu trực tiếp.

## Việc còn lại theo thứ tự

1. Đối chiếu ảnh render của HEAD cuối cùng ở 390 × 844 với ảnh chính diện đầu tiên. Đo đường chân trời (~25% chiều cao), mặt bàn (~57%), miệng pháo (~81%), bề rộng bàn (~90%). Camera ba màn mới và lớp bờ biển vừa được sửa; kiểm tra cổng, chòi, bệ xoay nhìn thấy đúng tỷ lệ và hướng, kể cả khi đổi kích thước editor. Khung camera cũ cho thấy toàn bộ pháo và đường chân trời quá thấp.
2. So mặt đáy, hoa văn và trạng thái từng asset với video. Tinh chỉnh lon vàng họa tiết lá, hộp tím, khối sao xanh phát sáng, hộp nẹp chéo và sóng xanh bạc trong splash. Kiểm tra thanh đỏ trắng khi nằm ngang và khi bung, khối sao rơi chuyển sang mảnh vàng. Đối chiếu số cột, khoảng trống và phối cảnh hai bàn với JPG. Kiểm tra các props cuối cùng gồm dây cờ, bóng biển, sò quạt, xu, vương miện và biển gỗ. Có thể tinh chỉnh hoặc thay các chi tiết còn sơ lược bằng model chính xác hơn.
3. Chạy mọi tùy chọn xưởng và mọi clip sau lần tái xuất GLB. Thử góc trước, bên, đáy, phát lại, nút tải GLB rồi nhập lại file đã xuất. Kiểm tra slider trên clip; kiểm tra mute, vệt lăn, thời gian biến mất, collider khối và chỗ tiếp xúc giữa các tầng. Kiểm tra trên điện thoại thật nếu có. Dọn các chỗ còn dùng đồ họa cũ như dải hũ ở màn kết quả và sơ đồ 2D editor cho các chỉ số vật mới. Xưởng độc lập cũ vẫn tồn tại, xưởng tích hợp là luồng chính cần nghiệm thu.
4. Cập nhật ghi chú dựa trên kết quả đo, chạy `npm run build` ở cả hai app và `node --test tests/round-score.test.js` ở lo-gom. Báo trung thực chỗ nào chỉ khớp gần đúng. Theo yêu cầu gần nhất, mốc push là khi hạn mức 5 giờ Codex còn 10% (đã dùng ít nhất 90%). Kiểm tra trạng thái GitHub trước khi push, giữ commit cộng tác viên.
