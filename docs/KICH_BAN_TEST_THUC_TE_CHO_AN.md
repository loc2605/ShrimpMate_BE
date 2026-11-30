# Kịch bản kiểm tra luồng cho ăn

> Dùng cho môi trường local/simulator. Các request tạo feeding record, tạo schedule, MQTT feeder-test và emergency-stop có side effect. Không chạy trên thiết bị thật nếu chưa kiểm tra an toàn.

## Trước khi bắt đầu

1. Khởi động backend, PostgreSQL và cấu hình MQTT broker; chuẩn bị simulator nếu cần.
2. Đăng nhập bằng tài khoản hiện có trong môi trường. Không dùng credential thật lưu trong tài liệu.
3. Chọn `pondId`, `deviceId`, `deviceUid` hợp lệ; xác nhận thiết bị feeder đang gắn ao và trạng thái phù hợp.
4. Kiểm tra `GET /mqtt/status`. Endpoint này chỉ báo trạng thái kết nối broker, không xác nhận thiết bị nhận lệnh.
5. Dùng `GET /admin/ai-service-status` để kiểm tra tình trạng dịch vụ AI. Response dự báo vẫn có thể được tạo qua nhánh dự phòng; cần đối chiếu response/status thực tế trước khi khẳng định model cụ thể đã chạy.

## Luồng quick-feed

1. Đọc telemetry gần nhất: `GET /ponds/:pondId/telemetry/latest`.
2. Tạo record: `POST /ponds/:pondId/feeding-records` theo `CreateFeedingRecordDto` hiện tại. Có thể truyền `source`, `requestedAmountKg` và các trường DTO cho phép.
3. Lưu `recordId` từ response. Tùy safety, thiết bị và broker, record có thể được chặn hoặc lệnh được publish.
4. HTTP response không chờ xác nhận hoàn tất từ thiết bị. Theo dõi MQTT `shrimpmate/devices/:deviceUid/feeder/status` và GET records của ao.
5. Simulator gửi status với `recordId`, `deviceUid`, `status` (`running`, `completed`, `stopped`, `failed`), timestamp và trường tùy chọn theo type.
6. So sánh record sau khi nhận status. Không coi `actualAmountKg` do client gửi khi tạo là số đo phần cứng đã xác nhận.

## Kiểm tra safety

Gọi `POST /ponds/:pondId/safety-rules/evaluate`; body theo `EvaluateSafetyDto` (`deviceId?`, `requestedAmountKg?`). Dùng telemetry/rule của môi trường để ghi lại quyết định thực tế. Không suy ra toàn bộ phản ứng vật lý từ response đánh giá.

## Lịch cho ăn

Tạo lịch qua `POST /ponds/:pondId/feeding-schedules`. Worker/scheduler xử lý theo cấu hình và thời gian; không có endpoint HTTP riêng để ép chạy lịch ngay. Theo dõi record, log backend và MQTT simulator. Hành vi retry/ACK phụ thuộc worker/queue đang chạy; không dùng một request thành công làm bằng chứng giao dịch exactly-once.

## Emergency Stop

Gọi `POST /devices/:id/emergency-stop` với thiết bị đã xác định. API cập nhật mode và gửi STOP khi MQTT khả dụng; response không chứng minh thiết bị đã nhận hoặc động cơ đã dừng. Xác minh bằng MQTT status/simulator hoặc thiết bị.

## Ghi nhận kết quả

Đính kèm timestamp, request/response đã ẩn token/PII, log backend, broker/simulator và trạng thái cuối. Đo latency/độ chính xác riêng theo nhiều lần chạy và nêu rõ thiết bị, dữ liệu, điều kiện. Xem [API](./API.md), [luồng Postman](./POSTMAN_TEST_FLOWS.md) và [báo cáo tiến độ](./BAO_CAO_TIEN_DO_3_PROJECT.md).
