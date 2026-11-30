# Tra cứu nhanh API ShrimpMate

> Đặc tả này được đối chiếu với controller/DTO hiện có trong backend. Base URL mặc định là `http://localhost:3000`. Trừ endpoint được ghi là Public, API cần `Authorization: Bearer <access_token>`. Các response có thể thay đổi theo nhánh nghiệp vụ; ví dụ không thay thế schema từ source.

## Quy ước

- Vai trò trong token: `admin`, `manager`, `farmer`.
- `Admin` xem toàn hệ thống; `Manager` thao tác dữ liệu trang trại được quản lý; `Farmer` truy cập dữ liệu được phân công. Hạn chế theo từng service không đồng nhất, đặc biệt một số thao tác thiết bị chỉ kiểm tra role mà chưa kiểm tra quyền sở hữu ao.
- Không có endpoint độc lập `GET /ponds` hoặc `GET /ponds/:id`; ao được truy cập qua `/farms/:farmId/ponds...`.
- DTO được kiểm tra toàn cục với `whitelist` và `forbidNonWhitelisted`; thuộc tính thừa bị từ chối.

## Endpoint

### Xác thực — `/auth`

| Method | Đường dẫn | Quyền | Ghi chú |
|---|---|---|---|
| POST | `/auth/register` | Public | Tạo tài khoản Manager |
| POST | `/auth/login` | Public | Đăng nhập bằng `identifier`, `password` |
| POST | `/auth/refresh-token` | Public | Đổi access token bằng refresh token |
| POST | `/auth/logout` | Đã đăng nhập | Đăng xuất |
| POST | `/auth/forgot-password` | Public | Yêu cầu khôi phục OTP |
| POST | `/auth/resend-otp` | Public | Gọi lại cùng luồng forgot-password |
| POST | `/auth/verify-reset-otp` | Public | Kiểm tra OTP |
| POST | `/auth/reset-password` | Public | Đặt mật khẩu mới |
| GET | `/auth/me` | Đã đăng nhập | Hồ sơ hiện tại |
| PATCH | `/auth/profile` | Đã đăng nhập | Cập nhật hồ sơ |
| PATCH | `/auth/change-password` | Đã đăng nhập | Đổi mật khẩu |
| GET | `/auth/admin-check` | Admin | Kiểm tra role |
| GET | `/auth/manager-check` | Manager | Kiểm tra role |
| GET | `/auth/farmer-check` | Farmer | Kiểm tra role |
| GET | `/auth/users` | Admin | Danh sách người dùng |
| PATCH | `/auth/users/:id/status` | Admin | Cập nhật trạng thái |
| PATCH | `/auth/users/:id/role` | Admin | Cập nhật vai trò |
| PATCH | `/auth/users/:id/unlock` | Admin | Mở khóa tài khoản |

OTP có cooldown/thời hạn/số lần thử lấy từ cấu hình; việc gửi OTP phụ thuộc cấu hình email/SMS. Không coi endpoint `verify-reset-otp` là bằng chứng OTP đã được tiêu thụ; luồng reset kiểm tra OTP lại.

### Farmer và phân công — `/farmers`

| Method | Đường dẫn | Quyền |
|---|---|---|
| POST, GET | `/farmers` | Manager, Admin |
| POST | `/farmers/assignments` | Manager, Admin; body có `farmerId` |
| GET | `/farmers/assignments/list` | Manager, Admin |
| DELETE | `/farmers/assignments/:assignmentId` | Manager, Admin |
| GET, PATCH | `/farmers/:id` | Manager, Admin |
| PATCH | `/farmers/:id/status` | Manager, Admin |
| POST | `/farmers/:id/assignments` | Manager, Admin |
| GET | `/farmers/:id/assignments` | Manager, Admin, Farmer |
| DELETE | `/farmers/:id/assignments/:assignmentId` | Manager, Admin |
| DELETE | `/farmers/:id/assignments` | Manager, Admin |

`AssignFarmerDto` nhận `farmId` bắt buộc, `farmerId` tùy chọn (bắt buộc khi dùng route không có `:id`), và `pondId` hoặc `pondIds` tùy chọn.

### Trang trại và ao — `/farms`

| Method | Đường dẫn | Quyền |
|---|---|---|
| GET | `/farms` | Admin, Manager, Farmer |
| POST | `/farms` | Manager |
| GET | `/farms/:id` | Admin, Manager, Farmer |
| PATCH, DELETE | `/farms/:id` | Manager |
| GET, POST | `/farms/:farmId/ponds` | GET: cả ba role; POST: Manager |
| GET, PATCH, DELETE | `/farms/:farmId/ponds/:id` | GET: cả ba role; sửa/xóa: Manager |

### Thiết bị — `/devices`

| Method | Đường dẫn | Quyền |
|---|---|---|
| GET | `/devices` | Admin, Manager, Farmer |
| POST | `/devices` | Admin, Manager |
| POST | `/devices/claim` | Manager |
| GET | `/devices/:id` | Admin, Manager, Farmer |
| PATCH | `/devices/:id` | Admin, Manager |
| DELETE | `/devices/:id` | Admin |
| POST | `/devices/:id/unassign` | Manager |
| POST | `/devices/:id/emergency-stop` | Admin, Manager, Farmer |
| POST | `/devices/:id/heartbeat` | Admin, Manager, Farmer |

### Vụ nuôi — `/crop-seasons`

| Method | Đường dẫn | Quyền |
|---|---|---|
| GET, POST | `/ponds/:pondId/crop-seasons` | GET: cả ba role; POST: Manager |
| GET | `/crop-seasons/:id` | Admin, Manager, Farmer |
| GET | `/crop-seasons/:id/statistics` | Admin, Manager, Farmer |
| PATCH, DELETE | `/crop-seasons/:id` | Manager |

### Cho ăn — `/feeding`

| Method | Đường dẫn | Quyền |
|---|---|---|
| GET | `/ponds/:pondId/feeding-schedules` | Admin, Manager, Farmer |
| GET | `/ponds/:pondId/feeding-schedules/recommendation` | Admin, Manager, Farmer |
| POST | `/ponds/:pondId/feeding-schedules` | Manager |
| PATCH, DELETE | `/feeding-schedules/:id` | Manager |
| GET, POST | `/ponds/:pondId/feeding-records` | Admin, Manager, Farmer |
| PATCH | `/feeding-records/:id` | Admin, Manager, Farmer |

Tạo feeding record có thể phát lệnh MQTT tùy safety, trạng thái thiết bị và cấu hình. DTO cho phép client gửi `actualAmountKg`; trường này không nhất thiết là số đo đã được phần cứng xác nhận. HTTP response không đồng nghĩa thiết bị đã hoàn thành thao tác.

### Telemetry — `/ponds/:pondId/telemetry`

| Method | Đường dẫn | Quyền |
|---|---|---|
| GET | `/ponds/:pondId/telemetry/latest` | Admin, Manager, Farmer |
| GET | `/ponds/:pondId/telemetry/history` | Admin, Manager, Farmer |
| POST | `/ponds/:pondId/telemetry` | Admin, Manager, Farmer |

Query lịch sử hỗ trợ `startDate`, `endDate`, `deviceId`, `limit` (mặc định 50, tối đa 500), `page` (mặc định 1). Payload đo gồm các trường như `ph`, `dissolvedOxygenMgL`, `temperatureC`, `salinityPpt`, `ammoniaMgL`, `tanMgL`, `turbidityNtu`, `measuredAt`, `rawData`, `isBuffered`; nhiều giá trị đo là tùy chọn.

### AI — `/ponds/:pondId/ai`

| Method | Đường dẫn | Quyền |
|---|---|---|
| POST | `/ponds/:pondId/ai/predict-feed` | Admin, Manager, Farmer |
| GET | `/ponds/:pondId/ai/forecast-biomass` | Admin, Manager, Farmer |
| GET | `/ponds/:pondId/ai/predicted-trends` | Admin, Manager, Farmer |
| GET | `/ponds/:pondId/ai/recommendations/latest` | Admin, Manager, Farmer |
| GET | `/ponds/:pondId/ai/recommendations?limit=` | Admin, Manager, Farmer |

Tích hợp AI gọi dịch vụ qua HTTP và có nhánh dự phòng khi lỗi/không sẵn sàng. Mã backend không đủ để khẳng định một mô hình XGBoost cụ thể luôn được nạp/chạy.

### An toàn — `/safety-rules`

| Method | Đường dẫn | Quyền |
|---|---|---|
| GET | `/safety-rules` | Admin, Manager, Farmer |
| POST | `/safety-rules` | Admin |
| PATCH, DELETE | `/safety-rules/:id` | Admin |
| POST | `/ponds/:pondId/safety-rules/evaluate` | Admin, Manager, Farmer |

### Cảnh báo — `/alerts`

| Method | Đường dẫn | Quyền |
|---|---|---|
| GET | `/alerts/summary?pondId=` | Admin, Manager, Farmer |
| GET | `/alerts` | Admin, Manager, Farmer |
| GET | `/ponds/:pondId/alerts` | Admin, Manager, Farmer |
| PATCH | `/alerts/:id/acknowledge` | Admin, Manager, Farmer |
| PATCH | `/alerts/:id/resolve` | Admin, Manager, Farmer |

### Quản trị và MQTT

| Method | Đường dẫn | Quyền |
|---|---|---|
| GET | `/admin/overview` | Admin |
| GET | `/admin/reports/operational` | Admin |
| GET | `/admin/reports/fcr` | Admin |
| GET | `/admin/ai-service-status` | Admin, Manager |
| GET | `/mqtt/status` | Public |
| POST | `/mqtt/devices/:deviceUid/feeder-test` | Admin |
| GET | `/` | Public; trả `Hello World!` |

## MQTT topics trong mã nguồn

| Hướng | Topic |
|---|---|
| Thiết bị → backend | `shrimpmate/telemetry/<deviceUid>`; wildcard `shrimpmate/telemetry/+` |
| Thiết bị → backend | `shrimpmate/ponds/<pondId>/devices/<deviceUid>/telemetry` |
| Hai chiều | `shrimpmate/devices/<deviceUid>/heartbeat` |
| Backend → thiết bị | `shrimpmate/devices/<deviceUid>/feeder/command` |
| Thiết bị → backend | `shrimpmate/devices/<deviceUid>/feeder/status` |
| Thiết bị → backend | `shrimpmate/devices/<deviceUid>/feeder/ack` |

MQTT payload/type và triển khai subscribe/publish cần được kiểm tra cùng firmware/broker trước khi tích hợp thiết bị thật. Đây không phải đặc tả ACL hoặc cam kết bảo mật broker.

## Socket.IO

Namespace `/`. Client có thể gửi JWT qua `handshake.auth.token`, query `token`, hoặc header Authorization. Sự kiện join `join:pond`/`subscribe_pond` kiểm tra đăng nhập và quyền ao; leave là `leave:pond`/`unsubscribe_pond`. `telemetry:update` và `feeder:status` gửi theo room `pond_<pondId>`. `feeding:completed`, `alert:new` và `device:status` cũng có lệnh phát toàn namespace; client không nên giả định toàn bộ sự kiện được cô lập theo ao.
