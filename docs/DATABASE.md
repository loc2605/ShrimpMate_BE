# Mô hình dữ liệu backend ShrimpMate

Tài liệu tóm tắt lược đồ TypeORM hiện tại. Entity và migration là nguồn quyết định; sơ đồ khái niệm trong luận văn cần được đối chiếu riêng trước khi chốt.

## Nhóm entity

| Nhóm | Entity | Vai trò chính |
|---|---|---|
| Tài khoản và truy cập | `User`, `FarmerAssignment` | Tài khoản theo role; phân công Farmer với farm và/hoặc pond |
| Cơ sở nuôi | `Farm`, `Pond` | Trang trại và ao; pond thuộc farm |
| Vụ nuôi | `CropSeason` | Thông tin thả nuôi, trạng thái, số liệu tính thống kê |
| Thiết bị và đo đạc | `Device`, `TelemetryReading` | Thiết bị gắn ao tùy chọn; lịch sử telemetry |
| Cho ăn | `FeedingSchedule`, `FeedingRecord` | Lịch theo ao và bản ghi từng lần cho ăn |
| An toàn/cảnh báo | `SafetyRule`, `Alert` | Cấu hình quy tắc, kết quả cảnh báo |
| AI | `AiRecommendation` | Lưu đề xuất và dữ liệu liên quan từ tích hợp AI |

## Quan hệ khái quát

```text
User (Manager) ──< Farm ──< Pond ──< CropSeason
                         ├──< Device ──< TelemetryReading
                         ├──< FeedingSchedule
                         ├──< FeedingRecord
                         ├──< Alert
                         └──< AiRecommendation
User (Farmer) ──< FarmerAssignment >── Farm/Pond
```

Chiều quan hệ và nullable phải kiểm tra trong từng entity/migration. Một số bảng lịch sử có quan hệ tới device, pond hoặc season có thể nullable để cho phép dữ liệu thiếu liên kết; không suy ra cascade chỉ từ sơ đồ này.

## Trạng thái/enum được dùng trong mã

- User role: `admin`, `manager`, `farmer`.
- Farm: `active`, `inactive`; Pond: `active`, `inactive`, `maintenance`.
- Crop season: `planned`, `active`, `completed`, `cancelled`.
- Device type: `feeder`, `sensor_node`, `edge_gateway`; status: `online`, `offline`, `error`, `maintenance`; mode: `automatic`, `manual`, `emergency_stop`.
- Feeding source: `schedule`, `manual`, `ai`; status: `requested`, `running`, `completed`, `stopped`, `failed`.
- Safety decision: `allowed`, `adjusted`, `blocked`; alert status: `open`, `acknowledged`, `resolved`.

## Khởi động và migration

`main.ts` gọi các seed khi ứng dụng khởi động; seed người dùng chỉ chạy ngoài production. Cấu hình kết nối và migration thuộc `src/database`. Không dùng tài liệu này để giả định database production đã được seed hoặc migration đã áp dụng thành công.

## Phạm vi xác nhận

Bảng này không liệt kê cột, chỉ mục, kiểu numeric/decimal hay chính sách xóa. Hãy đọc entity và migration trước khi viết bảng vật lý hoặc ERD cuối cùng trong luận văn; migration là lịch sử thay đổi, không phải mọi migration tạo bảng đều còn phản ánh schema hiện tại.
