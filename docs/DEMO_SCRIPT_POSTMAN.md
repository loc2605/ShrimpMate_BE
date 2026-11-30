# Kịch bản demo ShrimpMate bằng Postman

Kịch bản demo cần dùng ID và tài khoản của môi trường đang chạy; không dựa vào credential/UUID hard-code trong tài liệu. Các thao tác gửi telemetry, tạo feeding record, schedule, feeder-test hoặc emergency-stop có thể thay đổi dữ liệu hay điều khiển thiết bị. Chỉ chạy với simulator hoặc thiết bị được phép.

## Trình tự demo gợi ý

1. Đăng nhập Admin, Manager, Farmer qua `POST /auth/login` và lưu token tương ứng.
2. Manager tạo farm/pond hoặc chọn dữ liệu có sẵn (`POST /farms`, `POST /farms/:farmId/ponds`); tạo Farmer và phân công qua `/farmers`.
3. Xem telemetry qua `/ponds/:pondId/telemetry/latest` và `/history`; kiểm tra alerts.
4. Xem AI forecast/recommendation. Nêu rõ kết quả có thể đến từ heuristic fallback nếu dịch vụ ngoài không sẵn sàng.
5. Tạo feeding record trên simulator, kiểm tra safety decision, MQTT publish và cập nhật trạng thái từ thiết bị. HTTP response không chứng minh lượng thức ăn thực tế.
6. Thực hiện emergency stop trên môi trường an toàn; xác minh nhận lệnh riêng qua simulator/thiết bị.
7. Xem báo cáo tại `/admin/overview`, `/admin/reports/operational`, `/admin/reports/fcr` bằng Admin.

Không trình bày OTP email/SMS, FCM, mô hình cụ thể hoặc latency như đã nghiệm thu nếu không có cấu hình và bằng chứng tương ứng. Route chi tiết và giới hạn xem [API.md](./API.md) và [POSTMAN_TEST_FLOWS.md](./POSTMAN_TEST_FLOWS.md).
