# Bộ ca kiểm thử cốt lõi backend và IoT

> Đây là kế hoạch/đặc tả ca kiểm thử liên kết với `test/test_closed_loop_e2e.js`, không phải báo cáo kết quả hiện tại. Mọi con số, response và kết luận đo được phải lấy từ lần chạy có log đi kèm; không suy ra rằng test đã chạy chỉ từ tài liệu này.

## Mục tiêu

Kiểm tra tích hợp backend với telemetry MQTT, đọc dữ liệu ao, safety, dự báo AI (nếu dịch vụ ngoài sẵn sàng), feeder simulator và Emergency Stop. Cần tách kết quả REST, MQTT và trạng thái vật lý/simulator.

## Phạm vi an toàn

- Chỉ chạy happy path cho `deviceUid` đã xác nhận là simulator. Không đặt `SHRIMPMATE_ALLOW_SIMULATED_FEED=true` cho thiết bị vật lý.
- Luồng feeding/E-Stop có thể phát lệnh phần cứng. Kiểm tra ID, ao, trạng thái thiết bị và lượng ăn trước khi chạy.
- Không xóa dữ liệu test; ghi lại ID và thời gian để đối chiếu. Kiểm tra source runner trước lần chạy vì script có thể thay đổi.
- Không lưu token, mật khẩu hoặc dữ liệu cá nhân vào tài liệu/log được chia sẻ.

## Điều kiện chuẩn bị

1. Khởi động PostgreSQL, backend, MQTT broker và simulator; Redis nếu luồng queue cần dùng.
2. Dùng tài khoản có quyền trên ao. Cấu hình môi trường theo hướng dẫn trong runner, không commit secret.
3. Đăng ký/gán đúng feeder vào ao, xác nhận `online`, mode không phải `emergency_stop`, và có crop season `active` nếu luồng yêu cầu.
4. Kiểm tra `GET /mqtt/status`. Đây chỉ xác nhận kết nối broker, không chứng minh thiết bị đã nhận lệnh.
5. AI health/status là dịch vụ ngoài. Không bắt buộc cho ca safety/telemetry. Nếu kiểm tra AI, ghi response status/model thực tế; backend có fallback.

## Ma trận ca kiểm thử

| ID | Luồng | Thực hiện | Bằng chứng cần lưu |
|---|---|---|---|
| ENV-01 | Điều kiện hệ thống | Kiểm tra backend, DB, broker, simulator và quyền ao | Log khởi động, response `/mqtt/status`, ID môi trường đã ẩn thông tin nhạy cảm |
| IOT-01 | Nhận telemetry | Simulator publish tới `shrimpmate/telemetry/<deviceUid>` | MQTT payload đã ẩn thông tin, log nhận, bản ghi DB mới |
| TEL-01 | Đọc latest/history | Gọi `/ponds/:pondId/telemetry/latest` và `/history` | Response đối chiếu timestamp/device/pond với DB |
| AI-01 | Dự báo | Gọi `/ponds/:pondId/ai/predict-feed` khi AI service sẵn sàng | Response, `/admin/ai-service-status`, log AI; phân biệt model với fallback |
| SAFE-01 | Safety block | Dùng dữ liệu test nguy hiểm trên simulator/sandbox rồi gọi evaluate/feeding | Safety decision, record và xác nhận không có lệnh FEED cho record bị chặn |
| FEED-01 | Feeding hoàn tất | Tạo record qua `/ponds/:pondId/feeding-records`, simulator nhận FEED và gửi feeder status | HTTP response, MQTT command/status, record trước/sau |
| STOP-01 | Emergency Stop | Gọi `/devices/:id/emergency-stop` trong khi simulator đang chạy | HTTP response, MQTT STOP, status simulator, record/device sau đó |

## Giao thức/route cần dùng

- Đánh giá safety: `POST /ponds/:pondId/safety-rules/evaluate`.
- Quick-feed tạo feeding record tại `POST /ponds/:pondId/feeding-records`; không có `/devices/:id/quick-feed`.
- Emergency Stop: `POST /devices/:id/emergency-stop`.
- Status feeder: `shrimpmate/devices/<deviceUid>/feeder/status`; payload type gồm `recordId?`, `deviceUid`, `status`, `actualAmountKg?`, `stoppedReason?`, `timestamp`.
- Command: `shrimpmate/devices/<deviceUid>/feeder/command`; publish không đồng nghĩa thiết bị đã thực thi.

## Cách báo cáo

Mỗi ca ghi ngày giờ, commit/version, cấu hình đã lược bỏ secret, dữ liệu/ID đã ẩn, bước chạy, kết quả mong đợi/thực tế, log và lỗi. Nếu tính latency/độ chính xác, mô tả đồng hồ, điểm bắt đầu/kết thúc, số lần lặp, cách tổng hợp và giới hạn. Không khẳng định FCM, XGBoost, TreeSHAP hay phần cứng thật hoạt động nếu không có bằng chứng tương ứng.
