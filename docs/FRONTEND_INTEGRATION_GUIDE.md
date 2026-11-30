# Hướng dẫn tích hợp frontend

Tài liệu này chỉ mô tả hợp đồng frontend nhìn thấy trong backend. Base URL local mặc định `http://localhost:3000`; request JSON dùng `Authorization: Bearer <access_token>` trừ route Public. Xem [API.md](./API.md) để tra route đầy đủ.

## Xác thực và lỗi

- Gửi access token trong header `Authorization`.
- Đăng nhập dùng `POST /auth/login` với `identifier` và `password`; kiểm tra response thực tế để lấy token, không giả định tên trường nếu frontend chưa đồng bộ.
- `POST /auth/refresh-token` dùng refresh token; logout là `POST /auth/logout`.
- Server bật `ValidationPipe` với `whitelist` và `forbidNonWhitelisted`: trường ngoài DTO sẽ bị từ chối. Không gửi các thuộc tính mở rộng tùy tiện.
- Route bị guard có thể trả lỗi xác thực/phân quyền; lỗi nghiệp vụ cũng phụ thuộc trạng thái dữ liệu. Không hard-code mọi lỗi thành một response 422.

## Kết nối Socket.IO

Namespace `/` tại cùng host backend. Token có thể truyền qua `auth: { token }` lúc kết nối. Client gửi `join:pond` hoặc alias `subscribe_pond` cùng `pondId`; server xác thực user và quyền ao trước khi cho vào room `pond_<pondId>`. Rời room bằng `leave:pond` hoặc `unsubscribe_pond`.

Các event gồm `telemetry:update`, `feeder:status`, `feeding:completed`, `alert:new`, `device:status`. Telemetry và feeder status gửi vào room ao; `feeding:completed`, `alert:new`, `device:status` có thể phát toàn namespace. Client phải lọc theo `pondId` và không coi Socket.IO là kênh riêng tư tuyệt đối.

## Luồng tích hợp gợi ý

1. Đăng nhập và lưu token theo chính sách bảo mật của ứng dụng.
2. Tải farm/pond từ `/farms` và `/farms/:farmId/ponds`; không gọi `GET /ponds`.
3. Tải telemetry/cảnh báo/vụ nuôi/lịch sử cho ăn bằng các route có `pondId`.
4. Khi tạo feeding record, hiển thị trạng thái do backend trả về và tiếp tục theo dõi MQTT/Socket; HTTP thành công không chứng minh phần cứng đã hoàn tất.
5. Xử lý Socket.IO reconnect, join lại room và kiểm tra quyền mỗi lần subscribe.

Không giả định FCM được tích hợp trong backend này. Thông báo frontend có thể dùng polling/socket hoặc một hệ thống push riêng đã được cấu hình ngoài repository.
