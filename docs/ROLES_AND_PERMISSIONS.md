# Phân quyền ShrimpMate Backend

Role kiểm tra ở controller bằng JWT và `RolesGuard`; quyền sở hữu/phân công dữ liệu còn do từng service quyết định. Bảng dưới đây phản ánh role decorator hiện tại, không thay thế kiểm tra row-level ở service.

| Nhóm chức năng | Admin | Manager | Farmer |
|---|---:|---:|---:|
| Đăng ký tài khoản Manager | Public | Public | Public |
| Quản lý user qua `/auth/users...` | Có | Không | Không |
| Tạo/quản lý Farmer và phân công | Có | Có | Không |
| Tạo/sửa/xóa farm, pond | Tạo: không; sửa/xóa: không | Có | Không |
| Đọc farm/pond | Có | Có | Có, phạm vi phụ thuộc service/assignment |
| Tạo thiết bị | Có | Có | Không |
| Claim/gỡ thiết bị | Không | Có | Không |
| Đọc/cập nhật telemetry | Có | Có | Có |
| Tạo/cập nhật feeding record | Có | Có | Có |
| Quản lý feeding schedule | Không | Có | Không |
| Cấu hình safety rules | Có | Không | Không |
| Đánh giá safety rule | Có | Có | Có |
| Đọc/cập nhật alerts | Có | Có | Có |
| AI prediction/forecast | Có | Có | Có |
| Admin overview/reports | Có | Không | Không |
| Kiểm tra trạng thái AI | Có | Có | Không |
| MQTT status | Public | Public | Public |
| MQTT feeder test | Có | Không | Không |

## Lưu ý triển khai

- Endpoint `/auth/users/:id/unlock` có thật; role Admin.
- `/farmers/assignments` và `/farmers/assignments/list` có thật; Manager/Admin. Có thêm route theo farmer ID.
- `/devices` POST cho phép Admin và Manager. Không mô tả đây là thao tác chỉ dành Admin.
- Các route Farmer/Manager có JWT không đồng nghĩa mọi thao tác đều xác minh quyền sở hữu ao giống nhau. Cần rà service trước khi tuyên bố tenant isolation hoàn chỉnh.
- Heartbeat HTTP được cả ba role gọi theo controller; không phải endpoint dành riêng cho thiết bị đã xác thực bằng credentials riêng.
- Socket.IO kiểm tra quyền khi join room ao. Một số event khác vẫn phát toàn namespace; xem [API](./API.md).

## Ý nghĩa cho luận văn

Mô tả đây là phân quyền theo role kèm quy tắc truy cập dữ liệu trong service, và nêu giới hạn kiểm soát theo từng luồng. Không khẳng định hệ thống đã chứng minh cô lập dữ liệu đa tenant toàn diện nếu chưa có kiểm thử security tương ứng.
