# Bàn giao bản xưởng kim loại của SmashFest

Chủ dự án muốn các vật, trạng thái trúng đạn, bàn, pháo và bãi biển bám sát video và sáu ảnh đã gửi, có thể xoay và điều chỉnh trong cùng web editor. Studio sở hữu Smash Fest 3D, nên được dùng asset trong gói ZIP. **Trước khi dựng model, nền, âm thanh hay bất cứ thứ gì, hãy tìm trong ZIP trước.** Chỉ tái dựng vật thể của game trong các khung có quảng cáo; bỏ qua nội dung quảng cáo.

## Nguồn tham chiếu

- Checkout `D:\Smashfest\SmashFest-main`, nhánh `main`. Chạy `git status -sb` trước khi sửa.
- MP4 gốc trong Downloads (`1795749590620_…mp4`, 105,5 s) và sáu JPG tiền tố `179574960`. Khung đã cắt nằm ở `lo-gom/public/reference`.
- ZIP `D:\Smashfest\smash-fest-547-apkpure-9774a5_Ingredients.zip` (bản v547) có:
  - `output/unity/meshes/*.obj`: pháo (`CannonBody`, `CannonBottom`), các mảnh bàn, mục tiêu.
  - `output/unity/textures`, `output/unity/sprites`: texture, nền `AllBackground`, `Sky`, `CannonPlatformSand`, `BGStage1–3`, mây.
  - `unity_project/ExportedProject/Assets/Scenes/Gameplay.unity`: vị trí camera, pháo, nền, đèn. Prefab ở `Assets/GameObject/`, GUID tra qua các tệp `.meta`.
  - `output/unity/data/Resources/levels/prod-14/LevelN.json`: dữ liệu màn gốc (loại vật, kích thước, vị trí, bàn).
  - `physics.md`, `feel.md`, `gdd.md`, `code/dump.cs` (enum `ObjectType`).
- Video là bản game mới hơn v547: tranh nền và pháo giống ZIP, nhưng màu lon, hộp và bàn khác.

## Màn gốc và giao diện gốc (theo video ScreenRecording 27/11, 3 phút 15 giây)

- Video mới quay các màn liên tiếp của game (pháo đài thùng có chóp, tường caro, hình xoắn ốc, hũ sơn, thùng đứng...), gần với Level 7–16 trong `prod-14`. Video là bản mới hơn v547: bố cục vài màn khác một chút (ví dụ màn đầu có 5 cột thay vì 6), lon bạc có vệt sóng xanh, thùng có ván ngang không sao, bàn gỗ không phao. Asset vẫn lấy từ ZIP, màu được tô lại cho gần video.
- **Đủ 1000 màn của `prod-14`.** `lo-gom/scripts/import-levels.py <zip>` ghi:
  - `src/original-levels/index.json`: số màn, số bóng, độ khó, số chặng, và thứ tự lặp `loopList` của `metadata.json` (sau màn 1000 game chơi lại theo thứ tự này).
  - 20 tệp `chunk-NN.json`, mỗi tệp 50 màn; game chỉ tải khối chứa màn đang mở.
  - 204 GLB cần dùng, chép vào `src/targets/`.
- `src/original-catalog.js` ánh xạ `ObjectType` và `size` sang GLB nguyên vẹn, mảnh vỡ (`_Nx/_Ny/_Nz`, mảnh `1xN` xoay theo trục), hình va chạm, màu và khối lượng theo `ObjectMassMaps` (lon 1 mỗi khối, chóp 0,75, đá 4–12, thùng 2,5–7,5, trụ gỗ và băng 3–…). Có đủ các loại 1000 màn dùng: lon, chóp, hũ sơn, khối và trụ đá, thùng và trụ gỗ, khối và trụ băng (ma sát 0,05). Màn gốc đứng đầu danh sách, các màn tự dựng ở sau.
- **Bàn chuyển động và Blocker** theo script `Table` và `Blocker`. Mỗi bàn là một thân vật lý riêng, xoay quanh chốt:
  - `doRot` xoay `rotSpd` độ mỗi giây.
  - `movH` trượt giữa hai vị trí x tuyệt đối.
  - `movV` nâng hạ giữa hai độ lệch; cột bàn kéo dài theo.
  - Trượt và nâng hạ bắt đầu sau 0,5 s. Mỗi lần đổi chiều, vật đang nằm trên bàn nhận cùng mức đổi vận tốc.
  - Blocker là biển sao treo trên cột từ trên xuống, xoay `rotInSecEuler` độ mỗi giây và đi lại giữa `minPos` và `maxPos`. Cột và biển tách từ `Blocker.glb`.
- **Bắn theo `Cannon` và `Ball` gốc:**
  - Giữ tay để quay pháo, thả tay thì bắn.
  - Nòng nhìn theo `(dir.x × 5, dir.y + 0.7, dir.z)` nên luôn ngóc khoảng 30–35°.
  - Đạn bay cung thấp với tốc độ 180 và trọng lực 25 (đơn vị Unity), tới bàn sau khoảng 0,2 s.
  - Ngay trước va chạm đầu tiên, đạn giảm còn lực bắn đã chọn và mất nửa độ xoáy (`ApplySlowBeforeFirstHit`). Vật bị trúng đẩy cả cụm vật đang chạm nó (`ApplyBoomOnFirstHit`, xung lực 3/khoảng cách).
  - Khối lượng đạn là 1,5 so với 1 của lon.
  - Thưởng 20, 50 hoặc 100 xu theo độ khó.
- `main.js` dựng bàn từ `pos/rot/dim` (StagesRoot lùi 1 đơn vị, `dim.z` là độ lệch tâm mặt bàn) và đặt vật theo vị trí tương đối với chốt bàn. Model nạp lười theo từng màn.
- `lo-gom/scripts/import-ui.py <zip>` lấy sprite giao diện vào `src/ui/`, nhạc và tiếng giao diện vào `src/ui/audio/`. `src/original-ui.js` dựng:
  - Ô Balls và nút cài đặt theo đúng RectTransform của `TopPanel` trên canvas 1125 × 2436 (khớp chiều cao). Ô Balls là sprite chín mảnh kèm thẻ chữ "Balls". Nút có các bản màu Normal, Hard và Super Hard theo `difficulty`.
  - Menu cài đặt gốc: Music, Sfx, Haptic và Exit xếp dọc dưới bánh răng trên nền tối. Music bật nhạc `Gameplay_Music`.
  - Màn Loading.
  - Thẻ New Item lấy từ `GenericItemTutorialData`: Stone, Box, Log, Paint Jar, Ice.
  - Màn thắng: logo SMASH FEST, xu lưu theo trình duyệt, pháo hoa và pháo giấy.
  - Hộp "Continue? Add 5 balls to continue!" với Play On.
  - Chữ trong game giữ tiếng Anh như bản gốc.
- **Màn mở đầu theo scene `Splash` và `Menu`:**
  - Ảnh GameSplash (logo SMASH FEST) hiện 1,4 s.
  - Sau đó là trang Home của `Menu.unity`, gồm:
    - nền HomeBG, trời và 5 đám mây trôi;
    - ô xu (số xu đang có) và ô mạng ("5 Full");
    - nút Play "Level N", đổi sang màu Hard hoặc Super Hard theo độ khó;
    - thanh dưới Shop, Home, Settings. Shop chưa có hàng nên tắt. Settings mở trang cài đặt với Music, Sound, Vibration.
  - Vị trí và cỡ lấy từ RectTransform của scene.
  - Tiến độ (màn đang tới) lưu trong trình duyệt. Exit trong menu khi chơi quay về Home.
  - `?play` trên URL bỏ qua màn mở đầu, dùng cho script kiểm thử.
- **Âm thanh theo `AudioHelper` và `AudioData`:**
  - `src/original-audio.js` có đủ 27 clip trong ZIP (trùng các tệp `.resource` của APK). Mỗi loại âm phát tối đa 3 lần trong 0,1 s.
  - Nhạc `Homepage_Music` ở Home, `Gameplay_Music` khi chơi.
  - Tiếng bắn `Cannon`.
  - Lần đầu bóng chạm vật (`BasicObject.GetHitAudioType`): lon và chóp → `Can_Hit`, đá → `Stone Hit`, thùng → `Box_Hit`, khúc gỗ → `BoxCylinder_Hit`, băng → `Ice_Hit`. Chạm Blocker → `Blocker_Hit`.
  - Vật rơi xuống cát phát âm vỡ theo loại (`PlayBreakAudio`). Hũ sơn vỡ → `Jar_Break`.
  - Thắng: `Level_Win`, rồi `Coin_Appear` và `Coin_Hit` khi xu cộng vào. Hết bóng: `Level_Fail`. Mọi nút: `UI_Click`.
  - Ở màn gốc, tiếng tổng hợp cũ tắt hẳn; hiệu ứng hình vẫn giữ.
  - `Cart_*`, `Portal_*` và `Rocket_*` đã có trong danh sách nhưng chưa dùng, vì 1000 màn không có cổng, tên lửa hay xe đẩy.
- **Bóng theo `Ball` gốc:**
  - Bóng xuyên qua hũ sơn và làm vỡ hũ, tốc độ còn 50% ở hũ đầu và 80% ở các hũ sau.
  - Chạm cát thì mất 40% tốc độ ngang và không nảy, rồi lăn tiếp.
  - Thời gian giống game gốc: bóng nằm yên 0,5 s thì mờ trong 0,5 s; trên cát lăn 1,5 s rồi mờ trong 0,75 s.
- Khung chơi giữ tỉ lệ 1170 × 2532 của video, không có tay kéo đổi cỡ; cỡ theo chiều cao cửa sổ (xem phần Game Editor).
- **Cảnh vật theo scene:**
  - 70 đám mây của `CloudsController`, dùng 5 prefab mây với sprite 01, 03, 12, 17, 10. Mây nằm trên vòng bán kính 89,5 quanh điểm (0; 0; −39,5), cao 19–24, quay quanh trục đứng 0,2–0,5° mỗi giây, độ mờ theo prefab.
  - Đèn theo hướng Directional Light của scene, chiếu thấp từ phía trước bên phải, nên bóng đổ về trái và ra sau như video.
  - Mặt hứng bóng không ghi độ sâu, nên hiện đủ nửa dưới của ụ cát, gồm cả mâm xoay đỏ cam dưới chân pháo.
- Mã IL2CPP: `libil2cpp.so` (ARM 32 bit, chế độ A32) và `global-metadata.dat` trích từ XAPK; `code/script.json` trong ZIP cho địa chỉ hàm. Luật đã dùng lấy từ `Cannon`, `Ball`, `GameController`, `Table`, `CloudsController` và `ObjectMassMaps`.

## Game Editor (bố cục theo artifact "Game Editor" anh Minh Lam gửi)

- Trang là một bàn làm việc: bảng điều khiển bên trái, sân chơi tối neo bên phải đúng tỉ lệ 1170 × 2532, cao hết cửa sổ (không còn giới hạn 390 × 844). Có bản sáng và tối, Tiếng Việt và English.
  - Khối điều khiển màn (`#play-controls`: chọn màn, Chơi lại, Màn tiếp, Trang chủ, Âm thanh, Chế độ chơi, dòng trạng thái và gợi ý) nằm dưới tiêu đề bảng điều khiển. Ở `#play`, `workbench.js` chuyển khối này lên trên sân.
  - Đã bỏ nút Góc thứ nhất / góc toàn cảnh và phím V; camera luôn ở sau nòng pháo.
- Các tab:
  - **Tinh chỉnh** (`src/tuning.js`): khoảng 30 thông số chia nhóm Bắn, Bóng, Vật thể, Bàn, Camera và cảnh, Âm thanh. Kéo là áp dụng ngay. Có tìm kiếm không dấu, hoàn tác/làm lại, đưa từng thông số về mặc định, "Lưu làm mặc định…" có bảng so sánh.
  - **Màn chơi**: 1000 màn gốc cùng màn tự tạo. Tìm theo số hoặc tên; lọc theo độ khó, kiểu bàn, blocker, chất liệu và "chỉ màn đã sửa". Nhãn "nháp"/"mới". Có Màn mới, Nhân bản, Bỏ bản nháp/Xoá màn, lưu mọi màn đã sửa ra JSON.
  - **Thiết kế màn** (`src/editor/designer.js`):
    - Hai khung nhìn của bàn đang chọn (trước và trên) với công cụ Chọn, Đặt, Xoá; kéo thả, quét chọn, nhấp đúp chọn cùng loại.
    - Hoàn tác/làm lại 100 bước; sao chép, dán, nhân đôi; xoay 90°, đặt nằm, lật, thả xuống; bước lưới và tự xếp chồng; phím tắt.
    - Bảng vật (15 loại, độ dài, hướng); bảng thuộc tính vật (loại, cỡ, vị trí, góc xoay, bàn).
    - Bàn: thêm/xoá, vị trí, độ cao, góc, kích thước, xoay/trượt/nâng hạ với thông số. Blocker: đủ 10 thông số. Nhiều chặng.
    - Kiểm tra màn: lơ lửng, chồng nhau, ngoài bàn, thiếu model, phạm vi chuyển động… Thử độ vững chạy vật lý 5 giây rồi chọn sẵn vật bị rơi hoặc xê dịch.
    - Mẫu dựng nhanh (tường, xen kẽ, kim tự tháp, các tháp, bậc thang, pháo đài, hũ trên kệ, ngẫu nhiên).
    - Tạo màn bằng Claude (khả năng `sample`, chỉ chạy trên claude.ai).
    - Nhập/xuất JSON dạng Unity (`LevelN.json`) hoặc dạng gọn, có thông báo lỗi cụ thể.
  - **Phiên bản**: ghi chú, lưu, "Dùng lại" (hoàn tác được), xoá bấm hai lần.
  - **Chơi thử**: bảng Màn, Lượt, Người, Thắng %, Bóng, Thời gian, Khung/s theo bản dựng; nhật ký lượt chơi trong phiên.
  - **Xưởng 3D**: xưởng model cũ.
  - **Kiểm tra**: WebGL, âm thanh, toàn màn hình, ghi db chung, khung hình.
  - **Trạng thái**: phiên bản, commit, thời điểm dựng, kết nối, vai trò, FPS, thân vật lý, lệnh vẽ, số màn.
- Đường dẫn có `#play` chỉ hiện game (kèm trang Home) cho người chơi thử; "Về Editor" chỉ hiện với người có quyền sửa.
- Lưu trữ (`src/editor/store.js`): trên claude.ai dùng db chung của artifact; chạy cục bộ thì dùng localStorage. Các mục lưu:
  - `levels/<số màn>`: bản nháp và màn mới (số từ 1001);
  - `versions`;
  - `sessions`: mỗi lượt thắng hoặc hết bóng;
  - `config/tuning` và `config/defaults` (chỉ người sửa artifact được ghi `config/defaults`).

## Xuất bản artifact

- Artifact: https://claude.ai/artifact/X6zbyH8enQdZJKkKy4gj5z (riêng tư cho tới khi chia sẻ). Bản gộp một trang cũ vẫn ở https://claude.ai/artifact/SKWnmBfFTWBCG7hoCuAv8k.
- Quy trình:
  1. Chạy `npm run build` rồi `node scripts/artifact-page.mjs`.
  2. Script viết `dist/artifact.html` (bỏ khung tài liệu, vì artifact tự thêm).
  3. Script đổi mọi `.glb` thành glTF JSON (`.gltf.json`, nhúng dữ liệu nhị phân bằng data URI, vì artifact không phục vụ `.glb`) và sửa URL trong bundle.
  4. Script chia tệp thành các đợt tối đa 250 tệp / 60 MB trong `dist/artifact-batches.json`. Đợt đầu đẩy kèm trang, các đợt sau đẩy cùng đường dẫn tệp trang.
  5. Khả năng khai báo: `db` (luật: `config/defaults` chỉ admin ghi), `user`, `sample`, `downloads`.
- CSP của artifact chặn mọi `fetch` tới URL `data:` hoặc `blob:`. Vì vậy:
  - `src/gltf-load.js` tự tải tệp model cùng nguồn, dựng lại GLB trong bộ nhớ và tải texture bằng thẻ ảnh;
  - `vite.config.js` đặt `assetsInlineLimit: 0` để không nhúng tài nguyên.
  - Trước khi đăng, nên thử trang dưới một CSP chặt (`default-src 'self'; img-src 'self' data: blob:; connect-src 'self'`).
- Khi đăng lại, chỉ cần đẩy trang cùng các tệp mới hoặc đổi tên; tệp không gửi lại vẫn được giữ.

## Đã làm

- **Camera và bố cục ba màn tham chiếu** dựng theo `Gameplay.unity`. Main Camera ở (0; 5,83; −39,5), chúc 3°, ống kính dọc 30°. Một đơn vị Unity bằng 0,706 m, nên mặt bàn gốc y = 1,9 trùng `deckTop` 1,34 m. Đo ở khung game 390 × 844 (canvas 352 × 684):
  - Biển trong tranh nền ở khoảng 24–25% (video 25%).
  - Mép trước mặt bàn 59% (video 57%).
  - Miệng pháo 81% (video 81%).
  - Bàn Ba tháp rộng 89% bề ngang (video 90%).
  - Đỉnh tháp 31%.
- **Nền:** sprite gốc trong `lo-gom/src/backdrop/` đặt đúng vị trí, kích thước, PPU và tâm sprite của scene: `Sky` và `AllBackground` ở z = 139,5, `CannonPlatformSand` ở z = −20,29. Mặt đất chỉ hứng bóng như ShadowPlane gốc. Bãi biển 3D `vinh-nang.glb` chỉ còn dùng cho các màn cũ.
- **Pháo:** `phao-goc.glb` dựng từ mesh gốc theo cây RigCannon > CannonRoot > Cannon. Nòng xoay theo hướng phóng đường đạn. Clip `Khai hỏa` giật lùi và ép thân (feel gốc: ép còn 0,75).
- **Bàn:** `ban-goc.glb` gồm các mảnh của prefab Table (mặt, 4 cạnh, 4 góc, cột, đế, phao, ngôi sao, vỏ sò, cát). `makeTable` kéo giãn như script Table, nâng hạ bằng TablePoleScaler.
- **Màn:**
  - Hai bàn theo `Level4.json`: bàn ở x = ±2,7, lùi 5, xoay ±40°, mỗi bàn 5 × 5.
  - Tường sao theo `Level6.json`: 5 × 5 trên bàn rộng 5.
  - Ba tháp không có trong v547, nên dựng theo ảnh. Bàn lùi 2,74 như `Level5`.
- **Vật:** theo tỉ lệ khối 1 × 1 × 1 của GLB gốc (trước đây bị kéo cao 0,8). Khối sao: mặt tối, khung thép, sao xanh phát sáng (`emissiveMap`). Lon vàng: lá xanh và nắp vàng. Hộp tím không còn viền sao.
- **Va chạm và đường đạn:**
  - Khối va chạm lăng trụ 8 cạnh của lon được xoay nửa bước, để mặt phẳng hướng về pháo.
  - Viên đạn va chạm bằng khối 20 mặt (`makeBallShape`), vì phép thử cầu–đa diện của cannon-es để lọt đạn khi trúng cạnh.
  - Vận tốc phóng giải đúng phương trình có trọng lực và cản tuyến tính (`launchTo` trong `main.js`). Cách bù cũ đẩy dư vận tốc đứng khoảng 16% ở lực Nhẹ, khiến đạn bay vượt tầng trên.
  - Quét bắn trong Edge headless (bỏ các lượt headless ngừng cấp khung hình): Hai bàn 18/18 trúng, Tường sao 21/21. Ba tháp ở lực Chuẩn chỉ trượt khi nhắm lệch ra ngoài mép chóp nhọn; sau khi sửa đường đạn, 23/23 trúng ở lực Nhẹ và Mạnh. Trong khung trình duyệt của app, 12 lượt liên tiếp ở cả ba màn đều trúng.
- **Popup và màn thắng/thua theo APK** (`src/original-popups.js`, `src/original-ui.js`; vị trí lấy từ RectTransform của `Gameplay.unity`, `Menu.unity` trên canvas 1125 × 2436, sprite thêm vào `scripts/import-ui.py`):
  - Trang chủ, nút Level: mặt nút màu đặt lọt trong viền vàng `AllButtonsBack` như ảnh game. Thêm nút Remove Ads (`NoAdsIconFull`) bên phải, mở `NoAdsPopup`. Popup này không bán được gì, chỉ báo không mua được ở bản này.
  - Bấm Level ở trang chủ mở `PrelevelPopup` loại Menu: "Level N", ô booster tên lửa (khoá tới màn 23), nút Play. Màn Hard và Super Hard có khung tím/đỏ, nhãn "Hard!" hoặc "Super Hard!" kèm biểu tượng.
  - Cài đặt → Exit mở `ExitPopup` "Are You Sure?" (tim vỡ, "If you give up now, you will lose a life!", Quit). Game dừng khi popup mở; đóng popup thì chơi tiếp.
  - Hết bóng mở `EgoPopup` "Continue?": dải xanh, mặt trời quay, huy hiệu +5. Play On tốn 900 xu; không đủ xu thì nút rung và bảng xu nhấp đỏ.
  - Bỏ cuộc (Quit hoặc đóng Continue?) mất 1 mạng rồi mở `PrelevelPopup` loại TryAgain ("Level N", Try Again). Nút đóng của popup này về trang chủ.
  - Mạng: tối đa 5, hồi 1 mạng mỗi 30 phút. Thời gian hồi không có trong ZIP, đây là lựa chọn của bản web. Trang chủ hiện số mạng và "Full" hoặc mm:ss. Hết mạng mà bấm Play hoặc Try Again thì mở `MoreLivesPopup` (đồng hồ, "Time to next life!", Refill 900 xu).
  - Xu: người mới có 1000 xu, đủ một lần Play On hoặc Refill. Số xu ban đầu của game không có trong ZIP; video có khoảng 1100.
  - Thắng (theo video): cảnh tối đi, logo hiện từng chữ, pháo hoa phát sáng (hồng, tím, trắng, xanh ngọc, vàng), confetti bắn lên từ bàn. Thêm "+20" và xu xoay (`coins_00…34`) bay từng đồng vào bảng xu, mỗi đồng một tiếng ping. Pháo hoa và confetti tính theo thời gian (công thức đóng), không phụ thuộc tốc độ khung hình.
  - Sprite 9-slice được nén lossless và có nền lót cùng hình, để không lộ đường nối mảnh.
  - Chưa làm trang Shop: ZIP chỉ có sprite, không có nội dung gói và giá (trong scene chỉ là chữ mẫu "9,99$").
- **Ụ cát dưới chân bàn**: lấy texture cát của tranh nền, không chiếu sáng (`sandMoundMaterial` trong `arena.js`), cùng màu cát quanh bàn như video.
- **Hiệu ứng bóng trúng vật** (`src/hit-effect.js`) theo `ParticleType.BallObjectFirstHit` của game, tức prefab `CannonBallHitObjectParticle` trong ZIP:
  - Hai hệ hạt cộng sáng (Additive), màu trắng. Smoke: 10–20 đám `smoke_13`, mỗi đám rộng 1–1,5 đơn vị. Spark: 15–20 vệt `glow01` bay 3–5 đơn vị/s trên mặt phẳng hướng về camera. Texture chép từ ZIP vào `src/effects/`.
  - Bản web thêm một chớp sáng `glow01` 0,12 s ở tâm cho dễ thấy trên cát sáng.
  - Hiện ở lần chạm vật đầu tiên của bóng, cùng lúc đẩy cụm vật. Hũ sơn vỡ thì không hiện, như game.
  - Vật gốc bị trúng mà không vỡ không còn chớp lửa cũ của `impact-feedback.js`.
  - Tab Tinh chỉnh, nhóm Hiệu ứng: cỡ (mặc định 2× bản gốc) và độ sáng (mặc định 1,3×). Ở 1× hiệu ứng nhỏ như vệt sáng mờ trong video.
- **Hiệu năng vật lý (sửa giật/đơ):**
  - `shared/impact/fast-sat.js` thay `ConvexPolyhedron.findSeparatingAxis` của cannon-es bằng bản nhanh cho cùng kết quả (đã so 17.158 lần gọi, trục trùng từng bit). Bước vật lý màn 120 từ 19,8 ms còn 10 ms.
  - `shared/impact/friction-average.js` sửa lỗi cannon-es 0.20: ma sát gộp (`enableFrictionReduction`) đảo cánh tay đòn của hai vật. Hậu quả cũ: bàn xoay quay mà vật đứng yên, trượt 0,3–2,2 m rồi rơi; hũ chồng lên nhau tự xoay và rung mãi. Nay vật đi theo bàn (trượt 0,2–8,7 cm trong 3 s).
  - Lắng màn (`loadStage` → `settleSome` trong `main.js`): dừng khi một cửa sổ 0,15 s không vật nào xê dịch quá 1 cm hay nghiêng quá 1,5°, tối đa 3 s như trước (màn tự đổ vẫn mở trên đống đã đổ). Chạy từng lát (24 ms, sau màn hình tải 50 ms) qua `MessageChannel`, không khoá trang. Màn ổn định mở trong 0,65 s, đúng thời gian tối thiểu của màn hình tải. Trước đây đơ 1,8–4,7 s.
  - Vật đứng yên trên bàn chuyển động của màn gốc được ngủ và đi theo bàn như một phần của bàn (`rideTables`). Vận tốc của nó là vận tốc bàn tại điểm đó, nên trúng đạn là thức dậy đang chạy cùng bàn. Bàn chuyển động có `sleepSpeedLimit: Infinity` để không tự đánh thức vật. Bàn trượt/nâng của màn tự dựng vẫn giữ vật thức như cũ.
  - Khi chơi, vật nào đứng yên (theo bàn của nó) qua hai cửa sổ 0,25 s thì ngủ (`restTargets`), vì rung tiếp xúc giữ vài vật trên ngưỡng ngủ của cannon rất lâu sau phát bắn.
  - Đo bản build: màn 120 và 717 (bàn xoay, 189 và 324 vật) 59–60 fps lúc chờ; sau phát bắn màn 120 vẫn 60 fps, màn 717 xuống 30 fps khoảng 2,5 s rồi về 55. Trước khi sửa, các màn này chỉ khoảng 3 fps (đo bản dev).
  - Còn lại: vài màn (300, 371, 470, 569, 701, 734, 800, 866, 900) tự đổ khi lắng, với cả ma sát cũ lẫn mới. Màn hình tải của chúng kéo dài 2–4,5 s nhưng không đơ. Đây là chỗ cannon-es khác Unity, chưa sửa.
- **Xưởng:**
  - Thêm nút Mặt trước, Mặt bên, Mặt đáy, Mặt trên và nút Nhập GLB.
  - Xuất rồi nhập lại chạy được với vật, pháo (2 clip), bàn và cổng.
  - Đủ 32 lựa chọn với 59 trạng thái mở không lỗi.
- **Editor:** thẻ kết quả và sơ đồ 2D dùng vật kim loại mới; sơ đồ vẽ riêng từng bàn.

## Chỗ chỉ khớp gần đúng

- **Ụ cát và pháo** đứng đúng vị trí scene. Pháo nâng 0,22 đơn vị: 0,2 bù cho trục quay đã hạ để thân pháo ngồi vào giá, cộng 0,02 cho khớp video. Ụ cát trong video là bản vẽ dẹt hơn sprite v547, nên sprite được ép dọc còn 0,7, mép mâm xoay giữ nguyên chỗ (`videoLift` trong `arena.js`).
- **Lực va chạm** không thể giống Unity hoàn toàn. Đạn giảm xuống lực bắn đã chọn (Chuẩn 24 m/s) thay vì 90 đơn vị/s của game, vì cannon-es không có va chạm liên tục cho vật nhanh như vậy.
- **Màu hũ sơn trong video không khớp `prod-14`.** Ví dụ màn 11 trong dữ liệu là hũ đỏ, video là hũ xanh. Mã gốc không đổi màu khi chơi, nên máy quay video đang chơi bộ màn tải về khác.
- **Bàn trong video rộng hơn số liệu v547 khoảng 1 ô,** nên Hai bàn và Tường sao có thêm `margin`.
- **Màu bàn và vật theo bản v547 khác video.** Bàn gốc màu xanh/cam, video xanh/xanh lá/tím. Lon, hộp, khối sao được tô lại màu theo video bằng `metal-finish.js` (shader gốc là Toony Colors Pro 2 với matcap, chưa dựng lại).
- **Tháp Ba tháp có thể sâu 2 hàng** (trong ảnh thấy chóp thứ hai phía sau), nhưng vẫn giữ 1 hàng, 34 mục tiêu.
- **Chưa thử trên điện thoại thật.**

## Lệnh

- Trong `lo-gom`: `npm ci`, `npm run dev -- --host 127.0.0.1 --port 3101`, `node --test tests/round-score.test.js`, `npm run build`. `/?panel=workshop` mở xưởng.
- Trong `xuong-asset`: `python scripts/extract-original.py <zip>` rồi `node scripts/create-original.mjs`. Chép `public/models/phao-goc.glb` và `ban-goc.glb` sang `lo-gom/src/models`.

Chỉ push khi chủ dự án yêu cầu; kiểm tra remote trước khi push và giữ commit của cộng tác viên.
