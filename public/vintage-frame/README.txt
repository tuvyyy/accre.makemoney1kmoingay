BỘ ASSET VINTAGE FRAME — DÙNG CHO NEXT.JS

Đã gồm:
- corner-tl.png
- corner-tr.png
- corner-bl.png
- corner-br.png
- ornament-top.png
- ornament-bottom.png
- ornament-left.png
- ornament-right.png
- frame-master-transparent.png
- preview-on-dark.png

CÁCH ĐẶT VÀO PROJECT

1. Tạo thư mục:
   public/vintage-frame/

2. Copy 8 file corner/ornament vào thư mục trên.
   Không cần dùng frame-master-transparent.png trong production.

3. Đường ngang và đường dọc phải vẽ bằng CSS.
   Không kéo giãn 8 ảnh.
   Mỗi ảnh dùng object-fit: contain và giữ nguyên aspect ratio.

4. Frame component:
   - position: fixed
   - inset responsive
   - pointer-events: none
   - aria-hidden="true"
   - z-index thấp hơn modal/drawer
   - không đặt trong phần tử cha có transform/filter/perspective

5. Responsive:
   Desktop >= 1280px:
   - đủ 8 asset
   - inset 14–20px
   - corner 70–100px

   Tablet 768–1279px:
   - đủ 8 asset nhưng thu nhỏ
   - inset 10–14px
   - corner 56–78px

   Mobile < 768px:
   - giữ 4 corner + top/bottom ornament
   - ẩn ornament-left và ornament-right
   - inset 5–7px
   - corner 40–58px

6. Không dùng:
   - background-size: 100% 100%
   - một ảnh frame kéo giãn
   - SVG do AI tự vẽ lại
   - overflow: hidden trên body