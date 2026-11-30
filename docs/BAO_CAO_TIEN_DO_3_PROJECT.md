# Báo cáo tiến độ đề tài ShrimpMate

> Bản này mô tả phạm vi có thể xác nhận từ repository backend hiện tại. Nội dung về frontend, firmware/phần cứng, dịch vụ AI độc lập, triển khai thực địa và kết quả thực nghiệm cần bổ sung bằng repository/log/biên bản tương ứng trước khi đưa vào báo cáo chính thức.

## Phạm vi backend quan sát được

Backend dùng NestJS với TypeORM; các module hiện có bao gồm xác thực, farmer/phân công, farm/pond, vụ nuôi, thiết bị, telemetry, cho ăn, quy tắc an toàn, AI integration, cảnh báo, quản trị, MQTT, notifications và Socket.IO. `main.ts` bật validation DTO và gọi seed khi khởi động. Dữ liệu chính được lưu qua entity/migration.

Các luồng tích hợp hiện có trong source:

- REST API cho farm/pond, user, crop season, device, telemetry, feeding schedule/record, alerts, safety rules và báo cáo.
- MQTT client cho telemetry, heartbeat, feeder command/status/ack.
- Socket.IO cho realtime; join pond room được kiểm tra, nhưng một số event cũng phát toàn namespace.
- Queue/scheduler/worker cho lịch cho ăn; hành vi phụ thuộc Redis/cấu hình fallback.
- AI service được gọi qua HTTP; backend có nhánh xử lý khi dịch vụ ngoài lỗi/không sẵn sàng.

## Giới hạn cần nêu

- Source backend không chứng minh hardware/firmware thật đã chạy ổn định hoặc broker có ACL/auth phù hợp.
- Không có căn cứ trong repository này để khẳng định XGBoost luôn chạy, FCM đang tích hợp, hay số liệu R²/MAE/MAPE, latency, tiết kiệm thức ăn hoặc năng suất đã đạt một mức cụ thể.
- Quyền được áp dụng ở controller và service; chưa nên tuyên bố cô lập dữ liệu đa tenant tuyệt đối nếu chưa có rà soát/test độc lập cho từng route.
- Feeding qua MQTT cần xác minh ACK/status với simulator/phần cứng; phản hồi HTTP không đồng nghĩa thao tác vật lý đã xong.
- Có unit/e2e tests/scripts trong repository nhưng báo cáo coverage hoặc kết quả test phải ghi theo lần chạy thực tế; tài liệu này không khẳng định tests đã chạy.

## Công việc cần hoàn tất trước báo cáo nghiệm thu

1. Chốt phiên bản source, migration và cấu hình triển khai.
2. Đính kèm bằng chứng chạy luồng MQTT/feeder và AI service đúng phiên bản.
3. Ghi rõ bộ dữ liệu, thiết bị, điều kiện đo, số lần chạy và cách tính mọi chỉ số thực nghiệm.
4. Rà phân quyền theo từng role/record và kiểm tra broadcast Socket.IO.
5. Đồng bộ sơ đồ ERD và đặc tả API với source ở thời điểm đóng băng.

Xem [API](./API.md), [mô hình dữ liệu](./DATABASE.md), [phân quyền](./ROLES_AND_PERMISSIONS.md) và [kịch bản Postman](./POSTMAN_TEST_FLOWS.md) làm tài liệu kỹ thuật backend.
