# Xưởng 3D SmashFest

Mở **Editor → Xưởng 3D**. Chọn một model rồi dùng **Trước / Sau** để đối chiếu. Nút **Lấy làm mốc** lưu ngoại hình, biến đổi và ánh sáng studio hiện tại làm điểm so sánh. Hai bên dùng cùng camera. Hãy tắt chế độ so sánh để kéo trục biến đổi trực tiếp trong khung xem.

## Tạo và chỉnh asset

- **Biến đổi và tạo model** có trục di chuyển, xoay và co giãn, lưới, chế độ khung lưới và bám theo bước. Tạo một khối hộp, cầu, trụ, nón hoặc vòng từ bảng này. Xuất mẫu bằng **Tệp và ảnh tham chiếu → Tải GLB**. Có thể nhập lại GLB từ xưởng, Blender hoặc thư viện bên ngoài để xem và biến đổi.
- **Ánh sáng và độ bóng** có mẫu vật liệu, độ bóng lớp phủ, độ rộng và cường độ vệt sáng. Dùng **Lấy hướng đèn game** để đặt hướng vệt sáng theo đèn chính. **Ánh sáng game** và **Góc nhìn game** dùng để kiểm tra dưới điều kiện chơi thật. Các thanh cường độ đèn chính, đèn phụ và phản chiếu lưu cùng vật liệu. Môi trường HDRI dùng trong khung xem và nhận tệp Radiance `.hdr` dạng equirectangular đến 40 MB và 4096 × 2048 pixel. Độ nhạy và góc mở camera nằm trong phần **Góc xem và thông tin ánh sáng**.
- Thanh ở đáy Xưởng có **Lưu model** để mở lại bản chỉnh và hai chế độ nhập: **Nhập vào game: chỉ model này** áp dụng vật liệu, ánh sáng và biến đổi hiển thị cho đúng asset đang chỉnh; **Nhập vào game: tất cả model** chép toàn bộ vẻ ngoài (lớp, màu, ánh sáng) sang mọi asset 3D trong game, còn tỉ lệ, vị trí, góc xoay, metalness và roughness chỉ áp cho model đang chỉnh. **Hoàn tác áp dụng tất cả** khôi phục lần nhập cho tất cả gần nhất. GLB lưu lớp bóng PBR `KHR_materials_clearcoat`, màu phủ và hình học đã chỉnh. Vệt sáng cách điệu và các lớp shader riêng của SmashFest lưu bằng JSON reskin.

## Prompt và MCP

Trong **Chỉnh bằng prompt**, thử “gốm xanh lá, bóng nhẹ, studio dịu, xoay chậm”. **Gợi ý mẫu** dùng bảng màu và vật liệu có sẵn ngay trên trình duyệt. **Chép prompt cho ChatGPT** kèm thông số model đang xem và định dạng đầu ra. Dán JSON trả về vào ô đề xuất rồi chọn **Xem thử**. Artifact có thể hiện thêm **Hỏi Claude** khi runtime hỗ trợ lấy mẫu.

Ví dụ JSON có thể dán trực tiếp cho model có mục Vật liệu.

```json
{
  "skin": { "base": true, "tint": "#56b468", "shadow": true, "shadowOpacity": 0.22 },
  "studio": { "rig": "soft", "fill": 1.7 },
  "camera": { "orbit": 0.6, "zoom": 0.85 }
}
```

Project có MCP qua stdio. Chạy `npm run --silent mcp:assets` từ thư mục `lo-gom`, hoặc dùng cấu hình `.mcp.json` ở gốc repo. Dùng các tool `get_asset_edit_schema`, `prepare_asset_edit` và `suggest_asset_preset`. Kết quả là JSON để đưa vào bước xem thử. Server tra phiên bản định dạng từ source và xác thực các giá trị bằng cùng bộ kiểm tra với trình duyệt.

### Kết nối MCP trong ChatGPT

ChatGPT xử lý prompt trong cuộc trò chuyện bằng hạn mức tài khoản đang dùng. MCP SmashFest trả đề xuất đã kiểm tra định dạng để bạn dán về Xưởng 3D. Luồng này dùng tài khoản ChatGPT và không cần khóa OpenAI API.

Chạy `npm run mcp:assets:http` từ `lo-gom` để mở Streamable HTTP tại `http://127.0.0.1:3197/mcp`. Nếu dùng tunnel hoặc reverse proxy HTTPS, cấu hình origin Host thành `127.0.0.1:3197` và đặt `SMASHFEST_PUBLIC_MCP_URL` thành URL HTTPS của MCP trước khi chạy. Server phục vụ các công cụ MCP và GLB dựng tạm. Có thể dùng Secure MCP Tunnel với lệnh stdio nếu workspace đã cấu hình tunnel đó.

Trong [ChatGPT Plugins](https://chatgpt.com/plugins), chọn **Add custom MCP server**, đặt tên **SmashFest Assets** và nhập URL HTTPS kết thúc bằng `/mcp`. Với endpoint thử nghiệm chỉ đọc, chọn **No authentication**. Mở cuộc trò chuyện, chọn **SmashFest Assets**, rồi dán prompt chép từ Xưởng 3D. Sau khi ChatGPT trả JSON, dán vào **Đề xuất chỉnh sửa** và bấm **Xem thử**. [Hướng dẫn kết nối và kiểm thử của OpenAI](https://developers.openai.com/plugins/deploy/connect-chatgpt).

## Tạo model từ video qua ChatGPT

1. Trong **Xưởng 3D → Tạo từ video**, chọn video, tìm một góc rõ, kéo khoanh một asset và bấm **Chụp ảnh tham chiếu**. Chọn trạng thái cho mỗi ảnh và lặp lại ở vài góc. Xưởng xử lý video trong trình duyệt.
2. Chọn trạng thái cần dựng, nhập tên asset, rồi bấm **Tải bảng ảnh** và **Chép prompt dựng 3D**. Đính kèm bảng ảnh trong ChatGPT, chọn **SmashFest Assets Video** và dán prompt.
3. ChatGPT dùng ảnh tham chiếu để gọi `build_video_asset`. Công cụ dựng mesh 3D nhiều phần, lưu màu vật liệu PBR và trả link tải GLB. Đưa tệp đó trở lại bằng **Nhập GLB đã dựng**.

Bản đầu dùng các khối, hình tròn xoay và hình đùn từ đường viền cho một asset ở một trạng thái. Các ảnh giúp ước lượng hình và vật liệu. Cần thêm góc để kiểm chứng mặt khuất, và cần quy trình mesh/texture chi tiết cho asset phức tạp. Các link GLB dùng bộ nhớ tạm của MCP, tối đa 30 phút khi tunnel và server còn chạy. Với stdio, tệp nằm trong binary resource của kết quả tool.

## Công cụ và nguồn mở

- [Three.js TransformControls](https://threejs.org/docs/pages/TransformControls.html) và [HDRLoader](https://threejs.org/docs/pages/HDRLoader.html) dùng trong xưởng. [Giấy phép MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE).
- [Studio Small 03](https://polyhaven.com/a/studio_small_03) của Greg Zaal, bản 1K nhúng vào dự án và chỉ tải khi chọn. Thư viện Poly Haven có thêm HDRI, model và texture dùng theo [CC0](https://polyhaven.com/license).
- [TypeScript MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) và [Zod](https://github.com/colinhacks/zod) kiểm tra và trả đề xuất có cấu trúc.
- [Blender](https://www.blender.org/) có thể dựng và bake texture trước khi xuất [glTF 2.0](https://docs.blender.org/manual/en/latest/addons/import_export/scene_gltf2.html). [Blender MCP](https://projects.blender.org/lab/blender_mcp) là lựa chọn cho pipeline Blender trên máy có ứng dụng.
- [glTF Transform](https://gltf-transform.dev/) có thể dùng để tối ưu GLB lớn trước khi đưa vào game. Kiểm tra animation và phụ thuộc decoder sau khi nén.

Plugin **fal** trong thư mục plugin hỗ trợ tạo asset 3D qua dịch vụ có tài khoản riêng. Pipeline hiện tại dùng GLB và HDRI để kết quả từ các công cụ tạo asset có thể đưa vào xưởng.
