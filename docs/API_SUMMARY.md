# Tra cứu nhanh API

Bảng endpoint đầy đủ, role, lưu ý DTO, MQTT và Socket.IO được duy trì tại [API.md](./API.md). File này là lối vào ngắn để tránh hai danh sách API cùng lệch source.

## Nhóm endpoint

- Xác thực/tài khoản: `/auth/*`
- Farmer/phân công: `/farmers/*`
- Trang trại/ao: `/farms/*`
- Thiết bị: `/devices/*`
- Vụ nuôi: `/ponds/:pondId/crop-seasons`, `/crop-seasons/:id`
- Cho ăn: `/ponds/:pondId/feeding-schedules`, `/ponds/:pondId/feeding-records`, `/feeding-schedules/:id`, `/feeding-records/:id`
- Telemetry: `/ponds/:pondId/telemetry/*`
- AI: `/ponds/:pondId/ai/*`
- Quy tắc an toàn: `/safety-rules/*`, `/ponds/:pondId/safety-rules/evaluate`
- Cảnh báo: `/alerts/*`, `/ponds/:pondId/alerts`
- Quản trị: `/admin/overview`, `/admin/reports/operational`, `/admin/reports/fcr`, `/admin/ai-service-status`
- MQTT: `GET /mqtt/status` (public), `POST /mqtt/devices/:deviceUid/feeder-test` (Admin)

Không tồn tại route độc lập `GET /ponds`, `GET /ponds/:id`, `/devices/:id/quick-feed`, `/devices/:id/feeder-command`, `/admin/reports/system-fcr` hoặc `/admin/reports/farms` trong controller hiện tại.

Xem [ROLES_AND_PERMISSIONS.md](./ROLES_AND_PERMISSIONS.md) để biết giới hạn role và caveat row-level. Endpoint ghi dữ liệu/điều khiển có thể gây side effect; xem trước request DTO và trạng thái thiết bị.
