# Rà soát gameplay ngày 03/12/2026

Đã đối chiếu project với `smash-fest-547-apkpure-9774a5_Ingredients.zip` và manifest của `Smash+Fest!_547_APKPure.xapk`, package `com.flow.cannonball`, phiên bản 547.

## Các lỗi đã sửa

- Vật chạm cát ở tốc độ thấp vẫn vỡ, phát hiệu ứng và được loại khỏi mục tiêu. Bỏ ngưỡng tốc độ từng khiến vật còn nguyên rồi mờ đi.
- Va chạm với đất hình thành trong giai đoạn ổn định đầu màn được xử lý khi bắt đầu chơi. Kiểm tra đáy collider để phục hồi trường hợp vật quay nhanh xuyên đất hoặc đã ngủ trên đất.
- Mục tiêu và đạn dùng chung trọng lực của màn. Giá trị mặc định tương ứng 25 đơn vị Unity/s², quy đổi theo 0,706 m/đơn vị. Bước mô phỏng 0,01 giây và giới hạn 50 vòng giải ràng buộc cho các màn từ dữ liệu nguồn.
- Mảnh vỡ nhận hệ số trọng lực theo trọng lực thực của world. Thử va chạm trong Xưởng dùng cùng trọng lực và thông số đạn với gameplay đối với các mục tiêu từ catalog nguồn.
- Xét hết lượt theo chuyển động tương đối với bàn đỡ, đủ cả ba trục. Bỏ điều kiện thua cưỡng bức sau 6 giây. Chờ đạn đang bay và vật đang rơi trước khi kết luận.
- Dùng SAP broadphase để giảm xét cặp va chạm trong các cụm nhiều vật thể.
- Các màn dùng âm gốc tắt lớp âm va chạm tổng hợp bị phát chồng. Giới hạn số giọng phát đồng thời, hủy âm chờ khi đổi màn, dừng âm khi tắt tiếng, và cho phép mở lại AudioContext sau khi bị tạm ngưng.

## Đối chiếu tài nguyên

Đã kiểm tra tham chiếu model trong 1.000 màn, gồm 119.974 vật thể, 15 loại vật thể và 144 biến thể kích thước. Có đủ 221 model cần cho các màn này sau khi bổ sung.

Đã nhập thêm 18 GLB `JamJar_*_3DParticle_Ground_1x*`, gồm sáu màu hũ và ba kích thước. Gameplay chọn mảnh tương ứng khi hũ chạm cát. Trạng thái hũ vỡ trên cát trong Xưởng cũng dùng model này. Script import được cập nhật để giữ đủ model trong các lần import sau.

Đã có đủ 27 file âm thanh từ ZIP, gồm 25 hiệu ứng và hai bài nhạc. Kiểm thử trình duyệt giải mã thành công cả 27 file.

ZIP còn chứa tài nguyên TNT, wormhole, rocket, đĩa và các biến thể mảnh nổ. Chúng thuộc các cơ chế chưa được triển khai trong bản web và không được tham chiếu bởi 1.000 màn đang nhập. Việc có file âm thanh tương ứng trong thư mục chưa đồng nghĩa với việc cơ chế đã hoạt động.

## Hiệu ứng bắn và hũ mứt vỡ

Đã đối chiếu với bản quay màn hình gameplay gốc (60 khung/giây) và dựng lại hai prefab hạt từ ZIP thay cho hiệu ứng tự vẽ trước đây.

- **Hũ mứt vỡ** (`src/effects/jam-splash.js`): dựng lại `JamJar_<Vị>_ExplodeParticle` gồm 9 hệ hạt. Có vệt mứt bắn tung tóe, giọt mứt kéo dài theo hướng bay, mảnh thủy tinh xoay và rơi, khói màu và tia lửa. Có đủ sáu màu: Blueberry, Grapes, Honey, Strawberry, Apricot, Plum. Hũ 1×3 phát hiệu ứng ở cả hai đầu. Hũ vỡ trên cát không có lớp hạt văng ngang. Sprite lấy từ ZIP, gồm 32 file webp trong `src/effects/jam/`. Âm `Jar_Break` gốc vẫn phát; lớp âm chất lỏng tổng hợp cũ bị bỏ để không chồng âm.
- **Lửa nòng pháo** (`src/effects/cannon-fire.js`): dựng lại `CannonExplodeParticle` gồm 8 hệ hạt: ngọn lửa `muzzle_02`, tia `circle_05`, các lớp khói sáng và khói tối. Hiệu ứng sáng trắng vàng phía trước miệng nòng, đạt đỉnh khoảng 0,17 giây và tan trước 0,3 giây, khớp với video. Các sprite của đèn flash tự vẽ cũ đã tắt; chỉ còn giữ đèn PointLight.
- Hai hiệu ứng dùng chung bộ particle instanced `src/effects/sprite-bursts.js`. Mỗi texture chỉ tốn một draw call.
- Có hai thông số trong tab Tinh chỉnh → Hiệu ứng: `Cỡ vệt mứt khi hũ vỡ` (mặc định 1,7×, vì vệt ở tỉ lệ gốc trong prefab nhỏ hơn trong video) và `Cỡ lửa nòng pháo` (mặc định 1×).
- Mọi thanh trượt hiệu ứng: xem mục "Tab Tinh chỉnh" ở cuối tài liệu.
- Có hai chỗ lệch khỏi thông số prefab, cả hai chỉnh theo video. Ngọn lửa `SmokeMuzzle` có cỡ gốc 12, ra khoảng 4 m và che kín khẩu pháo, nên đã giảm xuống 3. Điểm phát được đẩy ra trước miệng nòng 0,8 đơn vị.
- Xưởng vẫn dùng mô hình vệt mứt cũ cho bản demo va chạm vì demo không có camera gameplay.

## Trái banh: va chạm, âm thanh và hiệu ứng

Đã đối chiếu video với `CannonBall.prefab` và phần disassembly của `Gameplay.Ball` (`OnHitGround`, `OnHitBlocker`, `OnHitInternal`). Cũng đã đối chiếu `BasicObject.OnGroundHit` và bảng `ParticleType` trong `dump.cs`.

| Sự kiện trong source | Âm | Hiệu ứng | Trước khi sửa |
|---|---|---|---|
| Banh trúng vật lần đầu (`OnHitInternal`) | âm Hit của vật | `BallObjectFirstHit` = `CannonBallHitObjectParticle`, rung | Đã có âm và hiệu ứng; thiếu rung |
| Banh trúng blocker lần đầu (`OnHitBlocker`) | `BlockerHit` | `BallObjectFirstHit` | Chỉ có âm |
| Banh chạm cát lần đầu (`OnHitGround`) | không | `BallGroundHit` = `GrassHitParticle`, giữ 60% tốc độ ngang, rung | Banh rơi xuyên cát phía trước bàn |
| Vật vỡ trên cát (`OnGroundHit`) | âm Break của vật | mảnh vỡ và `ObjectGroundHit` = `ObjectGrassHitParticle` | Thiếu bụi cát |
| Hũ mứt vỡ | `Jar_Break` | `JamJar_<Vị>_ExplodeParticle` | Đã sửa ở mục trên |

Đã sửa:

- **Banh rơi xuyên cát.** cannon-es chỉ tính hộp bao (AABB) của body tĩnh lúc tạo. Mặt cát được xoay nằm ngang sau khi tạo, nên AABB vẫn là của mặt phẳng dựng đứng và chỉ bao vùng z ≤ 0. Broadphase SAP vì vậy bỏ qua va chạm giữa cát và mọi thứ phía trước bàn. Banh bật ngược ra rơi xuyên xuống, không bao giờ vào trạng thái lăn trên cát. Đã thêm `floor.aabbNeedsUpdate = true` sau khi xoay ở `main.js`, `workshop-demo.js` và `xuong-asset/src/impact.js`.
- **Bụi cát** (`src/effects/ground-dust.js`): dựng lại `GrassHitParticle` và `ObjectGrassHitParticle` từ prefab. Gồm 20–30 cụm khói kem cộng sáng bốc lên từ vòng 0,4 đơn vị, và 5–9 hạt cát (`Ice_03`, `Ice_05`, màu cát) văng lên rồi rơi. Hai prefab chỉ khác cỡ khói: banh 1,5–2, vật 1–1,5.
- Banh trúng blocker lần đầu có thêm hiệu ứng trúng.
- Rung nhẹ (`navigator.vibrate`, theo nút Vibration) khi banh trúng vật lần đầu và khi chạm cát, giống `HapticManager.PlayCustom`.

Không đổi: `CannonBallParticle` (Star, Spark) trong prefab chỉ phát 0,5 hạt/giây và 0,1 hạt/đơn vị quãng đường, nên trong game gốc gần như không thấy đuôi. Video cũng không có đuôi.

## Kiểm chứng

- Chrome headless chạy bản web qua Vite với profile riêng.
- Cả 15 loại vật thể chạm cát chậm đều vỡ một lần, tính điểm một lần và dọn sạch mảnh vỡ.
- Đã thử tiếp xúc đất từ warmup, collider dài rơi nhanh, và vật đang ngủ mất điểm tựa. Vật trên được đánh thức, rơi xuống và giữ liên kết điểm với phát bắn gây đổ.
- Đã tải và bắn ở các màn 1, 15, 30, 50, 81, 121, 141, 161, bao gồm bàn xoay, trượt, nâng và blocker. Bàn xoay ở màn 81 giữ đủ 63 vật sau bốn giây chạy yên.
- Thử lượt một viên đạn với vật cuối rơi lâu hơn sáu giây, sau đó xác nhận thắng khi vật vỡ và mảnh được dọn. Thử lượt bắn hụt đứng yên, xác nhận kết thúc thua.
- Thử giới hạn âm cùng loại, dừng âm khi mute, hủy âm đang chờ và mở lại AudioContext bị suspend.
- Kiểm thử điểm số hiện có, build Vite và kiểm tra khoảng trắng trong diff đều qua. Build vẫn báo cảnh báo chunk JavaScript lớn hơn 500 kB.

## Giới hạn đối chiếu

Bản C# trong ZIP và `code/dump.cs` có nhiều hàm chỉ còn chữ ký, hằng số và địa chỉ native, phần thân đã mất khi trích xuất IL2CPP. Các sửa đổi dựa trên thông số serialized, cấu trúc sự kiện còn đọc được và kiểm thử bản web. Cannon-es và Unity PhysX có cách giải va chạm khác nhau, nên kết quả vật lý không được xác nhận trùng từng khung hình với APK.

Việc kiểm tra toàn bộ 1.000 màn là kiểm tra dữ liệu và tham chiếu tài nguyên. Kiểm thử gameplay trực tiếp bao phủ các màn và tình huống liệt kê ở trên. Hiệu năng trên thiết bị di động thực chưa được đo trong lượt rà soát này.

## Tab Tinh chỉnh

Tab chia làm 3 mục. Mỗi thanh trượt có:
- một dòng mô tả "tăng thì sao";
- dòng "Bản gốc: … · mặc định …";
- nhãn "từ phát bắn sau" hoặc "khi vào lại màn" nếu thanh đó không áp dụng ngay.

Nút **Chép giá trị** chép toàn bộ thông số dạng JSON. Các nút Hoàn tác, Làm lại và Về mặc định vẫn như cũ.

- **Lối chơi**:
  - Bắn: thêm `Độ xoáy còn lại khi chạm` (gốc 0,5).
  - Bóng: thêm `Tốc độ coi như đã dừng` (gốc 3 u/s) và `Tốc độ mất ở mỗi hũ tiếp theo` (gốc 0,2).
  - Vật thể: thêm `Lực làm sứt vật` (16) và `Lực làm vỡ ngay` (64).
  - Bàn và Camera: giữ nguyên.
  - Ánh sáng và cảnh: thêm `Ánh sáng môi trường` (0,75) và `Độ phơi sáng` (0,97).
  - Vệt sáng trên vật (mới): `Độ sáng vệt` (1), `Độ rộng vệt` (0,58), `Lệch vệt sang ngang`, `Nâng góc chiếu vệt`, `Tối hai mép` (0,35), `Viền sáng`, `Tối dần về chân`. Xem mục "Vệt sáng trên vật" bên dưới.
- **Hiệu ứng (VFX)**: có 4 nhóm. Mỗi nhóm có nút **Xem thử** để phát hiệu ứng ngay trên bàn với giá trị đang chỉnh.
  - Cả 4 nhóm dùng chung 6 núm:
    - Cỡ chung;
    - Số hạt (0 = tắt);
    - Tốc độ phát (giảm để quay chậm);
    - Độ sáng;
    - Màu nhuộm (sắc độ, đơn vị °);
    - Mức nhuộm màu (0 = màu gốc).
  - Bóng trúng vật (lửa quanh bóng): thêm cỡ quầng sáng, thời gian loé sáng (0,12 s), cỡ vòng lửa khói, cỡ tia lửa và độ văng xa của tia lửa.
  - Bụi cát: chỉ có 6 núm chung.
  - Lửa nòng pháo: thêm `Cỡ ngọn lửa lớn`.
  - Hũ mứt vỡ: chỉ có 6 núm chung. Mặc định Cỡ chung là 1,7×.
- **Âm thanh, rung và hiệu năng**:
  - Âm lượng hiệu ứng và Âm lượng nhạc.
  - `Độ dài rung` (18 ms, 0 = tắt).
  - `Độ nét tối đa` (1,75).
  - `Giới hạn khung hình` (0 = theo màn hình).
  - `Số vòng giải va chạm` (50).

Không chỉnh được trong tab:
- Cỡ bóng, vì nó đổi cả va chạm và dữ liệu màn.
- Vị trí vật trên bàn, vì chỉnh trong tab Thiết kế màn.
- Bước vật lý cố định 0,01 s, theo TimeManager của game gốc.

## Vệt sáng trên vật

Bản gốc không có vệt sáng này; nó được thêm theo yêu cầu, giống ảnh lon vàng trong Xưởng 3D. Mỗi vật có đúng **một vệt sáng dọc** như lớp sơn bóng, và hai mép tối hơn cho có khối.

- **Hướng**: vệt tính theo nắng chính của game (DirectionalLight ở (0,125; 0,421; 0,899), tức 8° ngang và 25° cao), nên nằm hơi lệch phải giữa vật. Hai thanh "Lệch vệt" và "Nâng góc" chỉ cộng thêm vào hướng này.
- **Cách làm** (`reskins.js`, "game look"): shader lấy khung bao của từng mẫu, đổi sang toạ độ ngang trên màn hình từ −1 (mép trái) đến 1 (mép phải). Vị trí vệt lấy từ vector nửa đường giữa nắng và mắt nhìn. Quanh vị trí đó cộng một dải sáng hẹp, và hai mép được tối dần theo |u|. Vì vậy cả lon tròn lẫn lon vuông, hộp, đá đều chỉ có một vệt dọc, không còn cả mặt phẳng bị loá trắng như bản trước.
- **Dáng vệt** (theo video gameplay gốc): game gốc không có đường sáng kẻ trên vật. Lon tròn chỉ có ánh nắng mềm của một thân trụ: vùng sáng rộng, hai bên tối dần mượt. Hộp gỗ phẳng gần như không có vệt. Vì vậy:
  - Vùng sáng rộng khoảng nửa thân vật ("Độ rộng vệt" mặc định 0,3; nửa bề rộng = 0,2 + 1,0 × giá trị). Vùng này nằm lệch phải giữa thân khoảng 10% bề rộng, về phía nắng.
  - Vùng sáng chủ yếu làm sáng chính màu của vật (xanh vẫn là xanh, sáng hơn khoảng 30%). Chỉ đỉnh vùng sáng có chút trắng.
  - Hai bên tối dần, phía khuất nắng (trái) tối hơn một chút.
- **Mặt sáng màu** (lon vuông trắng, băng): mặt càng sáng thì dải cộng thêm càng nhẹ (còn khoảng 55%), bỏ phần quầng rộng, và mép tối hơn một chút, để vệt vẫn đọc được mà mặt không bị trắng xoá.
- **Chỉ mặt đứng, phía có nắng**: mặt trên/dưới (pháp tuyến gần dọc) và phía khuất nắng không nhận vệt.
- **Theo độ nhám**: vật nhám có vệt nhẹ hơn, hệ số `1,15 − roughness`, thấp nhất 0,3. Đá (0,8) chỉ còn khoảng 0,35, lon (0,31) gần đủ.
- **Áp dụng cho**: vật thể, chướng ngại, pháo và bóng.
- **Không áp dụng cho**:
  - Bàn, vì mép trước dài và bo tròn bắt vệt suốt chiều dài nên bị bạc trắng.
  - Cảnh bãi biển.
- **Mẫu đã có skin từ Xưởng**: mẫu nào đã nhập skin riêng (hoặc skin chung) thì vẫn giữ màu, đổ bóng và viền của nó, được chiếu từ cùng hướng nắng này. Riêng lớp bóng loáng (specular) và lớp phủ (clear coat) của skin đó, trong game được thay bằng vệt dọc. Lý do: hai lớp này làm sáng đều cả một mặt phẳng; mặt lon vuông quay gần về phía nắng bị trắng toàn bộ. Lỗi này chỉ thấy trên bản deploy, nơi có ánh sáng chung lưu từ Xưởng 3D (specular bật, coat 0,09).

## Màn thắng: cụm logo SMASH FEST

Logo (cùng chữ "+20" bên trong) nằm ở 16% chiều cao màn hình, thấp hơn bản ghi hình 5%, theo yêu cầu, để không sát thanh xu/tim phía trên. Các chùm pháo hoa quanh logo được dời xuống cùng một khoảng (120/2436 đơn vị).


## Bổ sung theo source gốc

Đối chiếu `code/dump.cs`, `Menu.unity`, `Gameplay.unity` và prefab trong bản xuất Unity với bản làm lại. Những phần còn thiếu đã thêm:

- **Hướng dẫn tính năng mới.** Thẻ New Item cho bàn xoay (màn 81), bàn chạy ngang (121), Blocker (141) và bàn chạy dọc (161), dùng tranh và chữ gốc. Màn 1 có bàn tay `TutorialHand` chỉ vào chồng vật.
- **Trang chủ.**
  - Bấm ô mạng mở More Lives.
  - Khinh khí cầu trôi theo `BalloonAnim` (5 giây).
  - Trang Settings có link Privacy, Terms và Support.
  - Đồng xu quay 18 khung trong 0,3 giây.
- **Luồng chơi.**
  - Từ màn 19 (`SkipMenuLevelLimit`), thắng thì về trang chủ.
  - Hết bóng mà 15 giây vẫn chưa xong (`OutOfMovesForceFailDelay`) thì tính là thua.
  - Rung theo mẫu của Nice Vibrations: chọn, vỡ vật theo cỡ, thắng, thua.
  - Khi hết mạng, More Lives hiện trước popup chọn màn, để không mất tên lửa vào một màn không chơi được.
- **Rocket booster** (`PrelevelBoosterSelectButton`, `OpeningRocket`).
  - Mở từ màn 23. Nút có các trạng thái khoá, dấu cộng, số lượng, đã chọn và Free. Lần đầu dùng được miễn phí.
  - Hết tên lửa thì bấm dấu cộng mở popup **Fireworks** (`PrelevelBoosterBuyPopup`): mua x3 với giá 1900 xu.
  - Mỗi booster bắn 3 tên lửa (`RocketPerPrelevel`), cách nhau 0,1 giây. Tên lửa nhắm vật ở lớp trước (sâu 0,5 đơn vị), nổ trong bán kính 0,5 và đẩy vật xung quanh với lực 3 (`FirstHitBoomPower`).
  - Khi tên lửa còn bay thì chưa bắn được. Model là `Rocket.glb` lấy từ ZIP.
- **Gift Box, chuỗi thắng ngay lần đầu** (`StreakHelper`).
  - Mở từ màn 51. Mỗi lần thắng +1, tối đa 3. Thua hoặc bỏ màn thì về 0.
  - Mỗi bậc chuỗi bắn thêm 1 tên lửa ở đầu màn.
  - Popup chọn màn dùng bố cục `StreakContents`: hộp quà theo bậc, thanh 0/3, nút i mở tooltip, bản khoá "Reach Level 51 to unlock".
  - Popup thoát đổi thành "lose your Gift Box!" khi đang có chuỗi.
- **Shop** (`ShopPage`).
  - Mục Bundles có Small, Medium và Large Bundle: xu, tên lửa và giờ mạng vô hạn.
  - Mục Coin Packs có 6 gói (`flow.cannonfest.coin1..6`).
  - Khi mua: hiện màn chờ của `IAPManager`, rồi popup Completed!, sau đó cộng đồ.
  - Mạng vô hạn hiện biểu tượng ∞ cùng đồng hồ đếm ngược. Trong thời gian này thua không mất mạng.
  - Remove Ads cũng chạy luồng mua này. Bản này không có quảng cáo nên không có gì để gỡ.

**Giá trị tự đặt.** Archive không giữ các giá trị sau (chúng nằm trong code `IAPLibrary` hoặc trên store):
- Số xu của từng gói: 1 000 / 2 000 / 2 500 / 5 000 / 10 000 / 25 000, theo tên sprite `Coin2000`…`Coin25000`.
- Nội dung bundle: 2 000 xu, x1 tên lửa, 2h / 5 000, x3, 6h / 25 000, x5, 12h.
- Giá tiền hiển thị.
- Thời gian các chặng bay của tên lửa: leo 0,55 s, lượn 0,28 s, lao 0,32 s.

**Không làm.**
- Rate Us: gọi hộp đánh giá gốc của Google Play, không có giao diện trong game.
- Fail Offer: bị tắt bằng cờ cấu hình từ xa `FailOfferEnabled`.
- Rewarded ads.
- Chuyển stage: mọi màn chỉ có một stage.
- Wormhole, TNT và Disc: không có trong dữ liệu màn.
