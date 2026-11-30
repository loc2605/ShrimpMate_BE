# Hướng dẫn rà soát và bổ sung báo cáo KLTN

Tài liệu này là checklist biên tập cho luận văn ShrimpMate, không phải kết quả nghiệm thu. Mô tả code cần đối chiếu với backend trong repository; mô tả AI, frontend, firmware/phần cứng và thực nghiệm cần nguồn riêng. Không suy diễn tính năng đề xuất thành tính năng đã triển khai.

## Khung nội dung nên trình bày

1. **Bài toán và phạm vi**: giám sát môi trường, quản lý ao/vụ nuôi, cảnh báo và hỗ trợ/điều khiển cho ăn; phân biệt rõ phần mềm backend với thành phần tích hợp ngoài.
2. **Thiết kế hệ thống**: mô tả NestJS modular backend, PostgreSQL/TypeORM, MQTT, Socket.IO, queue/scheduler và AI HTTP integration theo cấu hình/phiên bản đã triển khai.
3. **Phân tích dữ liệu**: dùng [DATABASE.md](./DATABASE.md), nhưng kiểm tra entity/migration trước khi đưa ERD vật lý vào bản nộp.
4. **API và phân quyền**: dùng [API.md](./API.md), [ROLES_AND_PERMISSIONS.md](./ROLES_AND_PERMISSIONS.md); phân biệt role guard và quyền truy cập bản ghi.
5. **Triển khai/kiểm thử**: chỉ đưa log, ảnh chụp, request-response và kết quả chạy thật; checklist xem [POSTMAN_TEST_FLOWS.md](./POSTMAN_TEST_FLOWS.md).
6. **Đánh giá**: trình bày thiết lập, dữ liệu, thiết bị, số lần chạy, công thức và giới hạn trước mọi chỉ số định lượng.

## Tuyên bố không được ghi nếu chưa có bằng chứng

- Kết quả test 100%, coverage, benchmark/latency hoặc độ chính xác AI.
- Mô hình cụ thể (XGBoost, LightGBM, LSTM, YOLO, TreeSHAP), siêu tham số và dữ liệu huấn luyện, trừ khi có source/model và log tương ứng.
- Gửi FCM, SMS/email thành công mặc định; các kênh thông báo phụ thuộc cấu hình và hệ thống ngoài.
- Bảo đảm exactly-once cho MQTT, ACID cho toàn luồng nhiều dịch vụ, hoặc cô lập đa tenant tuyệt đối.
- Tiết kiệm chi phí/thức ăn, cải thiện năng suất hoặc hiệu quả kinh tế nếu chưa có thử nghiệm thực địa có phương pháp.

## Việc cần tự xác minh

Kiểm tra lại thông tin hành chính, tác giả, giảng viên, DOI/tài liệu tham khảo, nội dung trong file DOCX, mô tả giao diện/frontend và các hệ thống ngoài repository. Các số liệu trong bản thảo cần trích nguồn trực tiếp hoặc thay bằng số liệu đo của đề tài.
