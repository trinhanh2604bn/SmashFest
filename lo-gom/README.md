# Lò Gốm Náo Nhiệt

Prototype game vật lý 3D trên web. Three.js dựng cảnh và Cannon ES mô phỏng chuyển động, va chạm và chồng vật thể.

Chạy với Node.js 20.19+ hoặc 22.12+.

```sh
npm install
npm run dev
```

`npm run build` tạo bản tĩnh trong `dist/`. `npm run preview` phục vụ bản build để kiểm tra.

Nhấp hoặc chạm vào vật thể để bắn. Ở 1000 màn gốc, giữ tay để quay pháo, thả tay thì bắn, như game. Để chơi bằng bàn phím, dùng Tab để chọn sân chơi, phím mũi tên để ngắm và phím cách để bắn. Nhấn R để chơi lại.

Camera luôn nhìn từ sau nòng pháo như game (đã bỏ góc toàn cảnh và phím V).

Sân chơi giữ đúng tỉ lệ 1170 × 2532 của video và cao hết cửa sổ (cửa sổ 900 px cho sân 390 × 844, 1080 px cho 473 × 1024). Các nút chọn màn, chơi lại, màn tiếp, trang chủ, âm thanh nằm ở đầu bảng điều khiển bên trái; ở chế độ chơi (`#play`) chúng nằm trên sân.

Game mở bằng góc nhìn thứ nhất với pháo ở dưới màn hình và mặt bàn nằm giữa sân. Bàn là prefab Table gốc (`src/models/ban-goc.glb`): mặt, cạnh và góc bàn được kéo giãn theo kích thước từng chặng như script Table của Unity, kèm cột, đế, phao cứu sinh và vỏ sò. Vùng va chạm và khung nhìn theo bố cục từng chặng.

Đầu danh sách là đủ 1000 màn của game gốc (`prod-14`), nhập bằng `python scripts/import-levels.py <zip>`. Tệp `src/original-levels/index.json` liệt kê mọi màn. Dữ liệu chi tiết nằm trong các khối 50 màn và chỉ tải khi mở màn thuộc khối đó. Màn gốc có:

- bàn xoay, trượt và nâng hạ theo script `Table`; vật đứng yên trên bàn ngủ và đi theo bàn (`rideTables` trong `src/main.js`);
- Blocker treo trên cột;
- khối và trụ băng trơn;
- đường đạn, cách giảm tốc và đẩy cụm vật lấy từ `Cannon` và `Ball` trong `libil2cpp.so`;
- 70 đám mây trôi của `CloudsController`;
- giao diện đặt theo `TopPanel` của scene: ô Balls, menu cài đặt Music, Sfx, Haptic và Exit;
- màn mở đầu: ảnh GameSplash rồi trang Home của scene `Menu` (nút Play "Level N", xu, mạng, thanh Shop/Home/Settings);
- đủ 27 clip âm thanh gốc qua `src/original-audio.js`: nhạc Home và màn chơi, tiếng bắn, tiếng chạm và vỡ theo từng loại vật, Blocker, thắng, thua, xu, nút bấm;
- bóng biến mất như game gốc: nằm yên 0,5 s, hoặc lăn trên cát 1,5 s, rồi mờ dần.

Thêm `?play` vào URL để bỏ qua màn mở đầu và vào thẳng màn đang chơi. `#play` ẩn bảng điều khiển, chỉ để lại game cho người chơi thử.

Trang là Game Editor dạng bàn làm việc: bảng điều khiển với các tab Tinh chỉnh, Màn chơi, Thiết kế màn, Phiên bản, Chơi thử, Xưởng 3D, Kiểm tra, Trạng thái (`src/editor/`), sân chơi ở bên phải. Để xuất bản thành artifact: `npm run build`, rồi `node scripts/artifact-page.mjs` (xem BAN-GIAO-CLAUDE.md).

Xem [hướng dẫn Xưởng 3D](docs/asset-workshop.md) để tạo model, thử HDRI, chỉnh bằng prompt và dùng MCP.

Ba màn tham chiếu sau đó (Ba tháp thiếc, Hai bàn tím, Tường sao xanh) dựng lại camera Main Camera của scene `Gameplay.unity`: cao 5,83, lùi 39,5, chúc 3°, ống kính dọc 30°. Một đơn vị Unity (một khối mục tiêu) bằng 0,706 m trong game, nên mặt bàn gốc ở y = 1,9 trùng với `deckTop` 1,34 m. Nền là sprite gốc trong `src/backdrop/`: trời (`Sky`), tranh toàn cảnh (`AllBackground`) đặt xa phía sau và vành cát quanh mâm xoay (`CannonPlatformSand`). Hai bàn lấy vị trí, góc xoay ±40° và độ lùi từ `Level4.json`; tường sao lấy từ `Level6.json`. Các màn cũ vẫn dùng bãi biển 3D `src/models/vinh-nang.glb` với hai clip Sóng ven bờ và Mây trôi.

Bảy màn dùng các bố cục Một vật, Hàng domino, Tháp 4–3–2, Cột chịu lực, Kim tự tháp xen kẽ, Hai trụ chung cầu và Pháo đài rỗng. Hai trụ dùng bàn trượt. Màn Pháo đài có hai chặng với bàn nâng hạ rồi bàn trượt và dùng chung 28 viên đạn. Bàn nâng hạ di chuyển mặt bàn và vật thể theo chiều dọc trong khi đế bàn nằm trên cát. Khi hết đạn, game chờ diễn biến vật lý trước khi chốt kết quả.

`src/levels.js` chọn bố cục và số đạn mỗi màn. `src/main.js` điều khiển lượt chơi và `src/arena.js` dựng sân chơi Three.js. Có ba mức bắn 11, 24 và 30 m/s.

Khẩu pháo là RigCannon gốc (`src/models/phao-goc.glb`: thân `CannonBody`, giá `CannonBottom`, texture `Cannon.png`). Nòng xoay theo hướng phóng của đường đạn tới điểm ngắm, nên lực bắn nhẹ làm nòng ngẩng cao hơn. Khi bắn, game phát clip `Khai hỏa` (giật lùi và ép thân) và tạo chớp lửa ở miệng pháo. Viên đạn va chạm bằng khối 20 mặt để không lọt qua cạnh khối va chạm của lon.

`src/models/` chứa GLB của Xưởng Asset 3D và các vật thể trích từ `Ingredients/output/models/` trong gói ZIP Android v547. `src/models.js` ghép từng hũ và thùng với mẫu vỡ tương ứng. Khi vật vỡ, các phần của GLB trở thành các mảnh có collider và quán tính riêng.

`src/impact-playfield.js` áp dụng năng lượng tiếp xúc để xác định cú chạm nhẹ, sứt hoặc vỡ. Vật mất điểm tựa rơi theo trọng lực. Mảnh còn trên bàn và mảnh xuống sàn đều mờ dần sau va chạm. Game dùng chung bố cục, thông số vật lý, dấu sứt, khói, bụi, tia lửa và mẫu âm với Xưởng Asset qua `../shared/impact/`.

Asset gốc lấy từ gói ZIP bằng `../xuong-asset/scripts/extract-original.py` (cần ffmpeg). Sau đó `node scripts/create-original.mjs` trong `xuong-asset` dựng `phao-goc.glb` và `ban-goc.glb`; chép hai tệp này từ `xuong-asset/public/models` sang `src/models`. Trước khi tự dựng model, nền hoặc âm thanh mới, hãy tìm trong ZIP: `output/unity/meshes`, `textures`, `sprites`, `audio`, scene `unity_project/ExportedProject/Assets/Scenes/Gameplay.unity` và dữ liệu màn `output/unity/data/Resources/levels/prod-14/`.
