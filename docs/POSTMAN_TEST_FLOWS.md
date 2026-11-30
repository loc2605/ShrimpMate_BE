# Luồng kiểm thử API bằng Postman

Đây là checklist thao tác thủ công, không phải bằng chứng rằng mọi tính năng đã được kiểm thử hoặc đạt coverage 100%. Endpoint/payload chuẩn nằm trong [API.md](./API.md); các route chỉ được dùng nếu có trong controller hiện tại.

## Chuẩn bị

- Khởi động PostgreSQL và backend theo cấu hình local; kiểm tra seed/migration phù hợp môi trường.
- Cấu hình MQTT broker khi kiểm tra telemetry/feeder. Cấu hình Redis khi kiểm tra hàng đợi; kiểm tra AI service nếu cần xác nhận phản hồi từ dịch vụ ngoài.
- Dùng tài khoản do môi trường hiện tại cung cấp. Không đưa mật khẩu hoặc thông tin cá nhân thật vào repository.
- Tạo Postman environment: `baseUrl`, `adminToken`, `managerToken`, `farmerToken`, `farmId`, `pondId`, `deviceId`.

## Các luồng cơ bản

### 1. Đăng nhập và role

`POST /auth/login` body `{ "identifier": "...", "password": "..." }`. Lưu token theo response thực tế. Thử `/auth/admin-check`, `/auth/manager-check`, `/auth/farmer-check` với token đúng/sai role.

### 2. Farm, pond, farmer

Dùng Manager tạo farm (`POST /farms`) và pond (`POST /farms/:farmId/ponds`), tạo Farmer (`POST /farmers`) rồi phân công bằng `POST /farmers/:id/assignments` hoặc `POST /farmers/assignments`. Kiểm tra danh sách farmer/assignment và quyền truy cập bằng từng token. Các endpoint này ghi dữ liệu.

### 3. Telemetry và cảnh báo

Dùng `POST /ponds/:pondId/telemetry` với DTO hiện tại, sau đó gọi `GET /ponds/:pondId/telemetry/latest` và `/history`. Kiểm tra alert qua `/alerts` hoặc `/ponds/:pondId/alerts`. Việc POST telemetry không mô phỏng đầy đủ xác thực thiết bị MQTT.

### 4. AI và safety

Gọi `POST /ponds/:pondId/ai/predict-feed`, `GET /ponds/:pondId/ai/forecast-biomass` và `/recommendations/latest`. Gọi `POST /ponds/:pondId/safety-rules/evaluate` (không phải `/safety-rules/evaluate`). Kết quả AI có thể dùng fallback; kiểm tra `/admin/ai-service-status` để biết dịch vụ ngoài có sẵn hay không.

### 5. Feeding và thiết bị

Tạo feeding schedule hoặc feeding record chỉ trên môi trường an toàn. Quick feed có thể phát lệnh xuống thiết bị; Emergency Stop gọi `POST /devices/:id/emergency-stop`. Xác minh trạng thái qua response, log backend, MQTT simulator/phần cứng và record sau đó. Không dùng route `/devices/:id/quick-feed` hay `/devices/:id/feeder-command`.

## Route cần tránh do không có trong source hiện tại

Không dùng `/admin/reports/system-fcr`, `/admin/reports/farms`, `GET /ponds`, `GET /ponds/:id`, `/devices/:id/quick-feed`, `/devices/:id/feeder-command`, `/safety-rules/evaluate`. Dùng `/admin/reports/fcr`, `/admin/reports/operational`, các route farm-scoped và route safety có `pondId`.

Không ghi kết quả kiểm thử hoặc số liệu hiệu năng vào luận văn nếu chưa chạy, lưu request/response và mô tả rõ môi trường, dữ liệu, số lần lặp.
