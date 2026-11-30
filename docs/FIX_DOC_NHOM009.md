# Ghi chú chỉnh sửa báo cáo KLTN — Nhóm 009

Tài liệu biên tập này giúp rà bản thảo Word theo source backend hiện có. Nó không thay thế luận văn, không xác nhận repository AI/frontend/firmware hay dữ liệu thực nghiệm khác. Trước khi sử dụng các mô tả dưới đây, ghi lại commit/phiên bản source dùng để đối chiếu.

## Các nội dung kỹ thuật có thể mô tả từ backend

- Backend là ứng dụng NestJS được chia module, dùng TypeORM và PostgreSQL.
- Role gồm `admin`, `manager`, `farmer`; quyền route khai báo tại controller, còn quyền theo dữ liệu xử lý thêm trong service.
- MQTT topics/payload trong backend được liệt kê ở [API](./API.md); Socket.IO có room ao nhưng một số event phát toàn namespace.
- Safety rule được đánh giá trước một số luồng feeding; cách xử lý cụ thể cần mô tả theo service/DTO hiện hành.
- Backend gọi AI service ngoài bằng HTTP và có nhánh dự phòng. Chỉ ghi tên mô hình, đặc trưng, SHAP, dữ liệu huấn luyện nếu repository AI/phiên bản triển khai và kết quả có thể kiểm chứng.
- Alert có kênh realtime; email/SMS phụ thuộc cấu hình. Không ghi FCM nếu không có mã nguồn/biên bản triển khai FCM.

## Sửa các tuyên bố cần bằng chứng

Thay hoặc bỏ câu khẳng định tuyệt đối về “100% test/coverage”, latency, phần trăm giảm chi phí/thức ăn, độ chính xác mô hình, dữ liệu 4.000 dòng thực địa, bảo mật tuyệt đối, exactly-once, mô hình XGBoost/TreeSHAP đã chạy, FCM, SMS/email thành công mặc định. Những kết luận này cần log/test/dataset/triển khai tương ứng.

Nếu mô tả một mô hình nghiên cứu hoặc kết quả từ tài liệu tham khảo, tách rõ: công trình được trích dẫn, thiết kế đề xuất, phần code đã triển khai, và kết quả đo của đề tài. Không trình bày một đề xuất thành kết quả đã đạt.

## Kiểm tra trước khi nộp

1. Đối chiếu route và role với [API](./API.md) và [phân quyền](./ROLES_AND_PERMISSIONS.md).
2. Đối chiếu ERD/cột với entity và migration, theo [mô hình dữ liệu](./DATABASE.md).
3. Ghi môi trường, cấu hình, dataset, cách đo và số lần lặp cho mọi kết quả định lượng.
4. Nêu rõ giới hạn MQTT/Socket/queue và phạm vi bảo vệ dữ liệu nếu chưa kiểm thử security.
5. Xóa credential, email, số điện thoại, token, UUID môi trường cá nhân khỏi bản nộp.

Thông tin tên tác giả, giảng viên, DOI và nội dung khoa học cần tự xác minh với hồ sơ/trang xuất bản chính thức trước khi giữ trong luận văn.
