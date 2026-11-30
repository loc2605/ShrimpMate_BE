# Tài liệu ShrimpMate Backend

Backend quản lý trang trại/ao nuôi tôm, vụ nuôi, thiết bị, dữ liệu telemetry, cho ăn, quy tắc an toàn, cảnh báo và tích hợp dịch vụ AI. Công nghệ triển khai và hành vi được mô tả ở đây dựa trên source trong repository; phần cứng, dịch vụ AI ngoài và dữ liệu thực nghiệm cần xác minh độc lập.

## Tài liệu chính

- [Đặc tả API, MQTT và Socket.IO](./docs/API.md)
- [Tra cứu nhanh API](./docs/API_SUMMARY.md)
- [Mô hình dữ liệu](./docs/DATABASE.md)
- [Phân quyền](./docs/ROLES_AND_PERMISSIONS.md)
- [Hướng dẫn tích hợp frontend](./docs/FRONTEND_INTEGRATION_GUIDE.md)
- [Luồng kiểm thử Postman](./docs/POSTMAN_TEST_FLOWS.md)
- [Kịch bản demo cho ăn](./docs/DEMO_SCRIPT_POSTMAN.md)
- [Kịch bản kiểm tra cho ăn thực tế](./docs/KICH_BAN_TEST_THUC_TE_CHO_AN.md)
- [Bộ ca kiểm thử cốt lõi](./docs/CORE_TEST_CASES.md)
- [Báo cáo tiến độ dự án](./docs/BAO_CAO_TIEN_DO_3_PROJECT.md)
- [Tài liệu rà soát/chỉnh sửa KLTN](./docs/HUONG_DAN_CHINH_SUA_VA_BO_SUNG_KLTN.md)
- [Ghi chú hiệu chỉnh tài liệu Nhóm 009](./docs/FIX_DOC_NHOM009.md)

## Chạy local

Yêu cầu Node.js/npm tương thích với `package.json`, PostgreSQL và (nếu dùng các luồng tương ứng) MQTT broker, Redis, dịch vụ AI ngoài.

```bash
npm install
cp .env.example .env
npm run start:dev
```

Điền cấu hình thật vào `.env` theo `src/config`; không đưa secret hoặc thông tin cá nhân vào tài liệu. `main.ts` bật CORS, ValidationPipe (`whitelist`, `forbidNonWhitelisted`) và gọi seed khi khởi động; seed user chỉ chạy ngoài production. Kiểm tra database/migration và các dịch vụ tích hợp trước khi dùng môi trường production.

## Kiến trúc rút gọn

- NestJS controllers/services; TypeORM và PostgreSQL.
- MQTT cho telemetry, heartbeat và lệnh/trạng thái feeder.
- Socket.IO cho cập nhật realtime; quyền join room được kiểm tra theo ao, nhưng một số event phát toàn namespace.
- Queue/scheduler cho lịch cho ăn; phụ thuộc cấu hình Redis và có hành vi fallback trong source.
- Tích hợp AI HTTP; kết quả có thể dùng nhánh dự phòng khi dịch vụ ngoài không sẵn sàng.

Repository này không tự chứng minh phần cứng thật đã được kết nối, mô hình XGBoost/FCM đang triển khai, hay chỉ số hiệu năng/độ chính xác thực nghiệm. Chỉ đưa các nội dung đó vào luận văn khi có mã/dữ liệu đo và quy trình xác minh riêng.
