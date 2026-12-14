# KẾ HOẠCH & KỊCH BẢN QUAY VIDEO DEMO HỆ THỐNG SHRIMPMATE

> **Đề tài:** ShrimpMate – Hệ thống phần mềm quản lý và cảnh báo tự động cho hệ thống cho tôm ăn thông minh sử dụng IoT và AI  
> **Nhóm thực hiện (Nhóm 009):**
> - **Phan Hữu Lộc** (`22653351`) — Phụ trách Core Backend (NestJS/Safety Engine), AI Microservice (FastAPI/XGBoost/TreeSHAP), Phần cứng IoT ESP32 & Admin Console.
> - **Đoàn Lan Hương** (`22002095`) — Phụ trách Web Portal (React/Vite), Mobile App (React Native/Expo), Giám sát đa nền tảng & Tích hợp thời gian thực.

---

## 1. Nguyên tắc & Phạm vi Demo (Chỉ tập trung chức năng cốt lõi)

### 1.1. Các chức năng cốt lõi được đưa vào Video Demo
1. **Giám sát chất lượng nước 6 thông số theo chuẩn QCVN 02-19:2014** (`DO`, `pH`, `Nhiệt độ`, `Độ mặn`, `NH₃`, `Độ đục`) và biểu đồ chuỗi thời gian.
2. **Dự báo khẩu phần ăn bằng AI (XGBoost Regressor + TreeSHAP XAI)** theo 7 đặc trưng sinh học/môi trường + dự báo xu hướng DO 1–2 giờ tới.
3. **Chốt chặn an toàn Safety Rule Engine (3 mức quyết định) & Cảnh báo thời gian thực (Socket.IO + Redis Cooldown):**
   - Mức 1 (`DO = 5.8 mg/L`): **ALLOWED** — cho rải 100%.
   - Mức 2 (`DO = 3.7 mg/L`): **ADJUSTED** — tự động giảm 50% khẩu phần.
   - Mức 3 (`DO = 2.6 mg/L`): **BLOCKED** — bật cảnh báo khẩn cấp mức 3 (`CriticalAlertModal`) + khóa liên động không phát lệnh MQTT (`SafetyBlockedModal`).
4. **Ứng dụng Mobile App cho Người nuôi (Farmer) ngoài bờ ao:** phân quyền RBAC chỉ thấy đúng ao được phân công (`POND-01`), thao tác chạm mượt (không dùng con trỏ chuột), cho ăn nhanh, khóa an toàn và **Dừng Khẩn Cấp 1 chạm (E-Stop)** / Khôi phục.
5. **Cổng quản trị Admin Console:** quản lý Bộ quy tắc an toàn toàn cục & Kiểm thử truyền thông trực tiếp qua **MQTT Test Console**.
6. **Tích hợp phần cứng thực tế ESP32 (`DEV-FEEDER-003`):** vặn biến trở thay đổi thông số môi trường nước thực tế → phản ánh tức thì lên Web/Mobile & điều khiển **Servo 360°** thực thi cữ ăn / dừng E-Stop.

### 1.2. Các chức năng phụ chủ động bỏ qua để giữ video cô đọng
- Quên mật khẩu / Gửi OTP đa kênh, Đổi mật khẩu lần đầu, Cập nhật hồ sơ cá nhân.
- Các thao tác CRUD tạo/sửa/xóa trang trại, ao nuôi, nhân sự cơ bản.
- Xuất báo cáo CSV, khóa/mở khóa tài khoản brute-force, danh mục thiết bị tĩnh.

---

## 2. Cấu trúc Video Demo Hoàn Chỉnh đã dựng

Video tổng hợp đã xuất tại: [ShrimpMate_Demo_HoanChinh_N009.mp4](file:///D:/KLTN/demo_videos/ShrimpMate_Demo_HoanChinh_N009.mp4) (`1920×1080`, `h264`, `aac 44100 Hz stereo`, tổng thời lượng **`05:14.59`**).

> **Các tinh chỉnh đã áp dụng:**
> - **Chỉ giữ 1 lần đăng nhập Web duy nhất** ở đầu Phần 1 (`01_web_monitoring_ai.mp4`). Đã cắt bỏ đoạn đăng nhập Web lặp lại ở Phần 2 (cắt từ `12.20s`, còn `40.33s`) và Phần 4 (cắt từ `12.30s`, còn `18.67s`).
> - **Loại bỏ các chú thích thừa** trên thẻ chuyển cảnh và khung nền Mobile/Phần cứng.

| Phân đoạn | Thời điểm trên Video ghép | Nguồn / Xử lý | Thời lượng |
| :--- | :---: | :--- | :---: |
| **Intro** | `00:00.0 – 00:04.0` | Thẻ mở đầu Nhóm N009 | `4.00s` |
| **Thẻ Phần 1** | `00:04.0 – 00:06.5` | Thẻ giới thiệu Phần 1 | `2.50s` |
| **Phần 1 — Web Giám sát & AI** | `00:06.5 – 00:53.4` | [01_web_monitoring_ai.mp4](file:///D:/KLTN/demo_videos/01_web_monitoring_ai.mp4) *(1 lần đăng nhập Web)* | `46.87s` |
| **Thẻ Phần 2** | `00:53.4 – 00:55.9` | Thẻ giới thiệu Phần 2 | `2.50s` |
| **Phần 2 — Web Safety 3 cấp & Cảnh báo** | `00:55.9 – 01:36.2` | [02_web_safety_3levels_alert.mp4](file:///D:/KLTN/demo_videos/02_web_safety_3levels_alert.mp4) *(cắt từ `12.20s`)* | `40.33s` |
| **Thẻ Phần 3** | `01:36.2 – 01:38.7` | Thẻ giới thiệu Phần 3 | `2.50s` |
| **Phần 3 — Mobile App Farmer** | `01:38.7 – 02:23.2` | [03_mobile_farmer_feeding_estop.mp4](file:///D:/KLTN/demo_videos/03_mobile_farmer_feeding_estop.mp4) *(khung dọc 16:9)* | `44.47s` |
| **Thẻ Phần 4** | `02:23.2 – 02:25.7` | Thẻ giới thiệu Phần 4 | `2.50s` |
| **Phần 4 — Web Admin & MQTT** | `02:25.7 – 02:44.3` | [04_web_admin_rules_mqtt.mp4](file:///D:/KLTN/demo_videos/04_web_admin_rules_mqtt.mp4) *(cắt từ `12.30s`)* | `18.67s` |
| **Thẻ Phần 5** | `02:44.3 – 02:46.8` | Thẻ giới thiệu Phần 5 | `2.50s` |
| **Phần 5 — Phần cứng ESP32 thật** | `02:46.8 – 05:10.6` | [phancung.mp4](file:///D:/KLTN/demo_videos/phancung.mp4) *(giữ nguyên âm thanh gốc)* | `143.79s` |
| **Outro** | `05:10.6 – 05:14.6` | Thẻ kết thúc & cảm ơn | `4.00s` |

---

## 3. Lời thoại Thuyết minh Chia Đôi 2 Thành viên (Khớp đúng Video `05:14.59`)

> **Phân công thuyết minh 4 phần phần mềm:**
> - **Người 1 (Thành viên 1 — Đoàn Lan Hương):** Mở đầu + **Phần 1 & Phần 2** *(toàn bộ luồng Web Giám sát, AI & Safety 3 cấp độ)*.
> - **Người 2 (Thành viên 2 — Phan Hữu Lộc):** **Phần 3 & Phần 4** *(toàn bộ Mobile App Farmer & Web Admin Console + MQTT)*, câu dẫn Phần 5 và lời kết.
> - **Phần 5 (`02:46.8 – 05:10.6`):** Phát **âm thanh gốc** đã quay trực tiếp cùng phần cứng ESP32 (`phancung.mp4`).

### NGƯỜI 1 (Đoàn Lan Hương): Mở đầu + Phần 1 & Phần 2 (`00:00.0 – 01:36.2`)

| Mốc Video | Nội dung hiển thị trên màn hình | Lời thoại Người 1 |
| :--- | :--- | :--- |
| **00:00.0 – 00:06.5** | Intro Nhóm N009 → Thẻ Phần 1 | *"Chào quý thầy cô, nhóm 009 xin trình bày video demo hệ thống ShrimpMate trên Web, Mobile và phần cứng ESP32."* |
| **00:06.5 – 00:22.0** | Đăng nhập Web (duy nhất 1 lần) → Trang Tổng quan `POND-01` | *"Đầu tiên, em đăng nhập vào Web Portal bằng tài khoản Quản lý trang trại. Tại trang Tổng quan, hệ thống hiển thị nhanh sản lượng thức ăn đã rải, số máy đang trực tuyến và 6 chỉ số môi trường của ao POND-01."* |
| **00:22.0 – 00:35.0** | Mục **Giám sát Nước & Trạm IoT** (`6` đồng hồ SVG + biểu đồ lịch sử) | *"Chuyển sang mục Giám sát Nước và Trạm IoT, người quản lý theo dõi trực tiếp 6 chỉ số theo chuẩn QCVN cùng biểu đồ lịch sử biến thiên theo thời gian thực."* |
| **00:35.0 – 00:53.4** | Mục **Lịch cho ăn & AI** → bấm **Dự báo mới** (`13.18 kg` + `7` thẻ TreeSHAP) | *"Tại mục Lịch cho ăn và AI, khi bấm Dự báo mới, mô hình XGBoost trả về khuyến nghị 13,18 kg mỗi cữ, kèm 7 yếu tố đóng góp TreeSHAP minh bạch giúp người nuôi hiểu rõ nguyên nhân."* |
| **00:53.4 – 01:13.0** | Thẻ Phần 2 → vào **Điều khiển Máy cho ăn** → chọn `5.0 kg` (`DO = 5.80 mg/L`) → **ALLOWED** | *"Tiếp theo là cơ chế bảo vệ 3 cấp độ của Safety Rule Engine. Ở mức bình thường khi oxy hòa tan đạt 5,8 mg/L, bấm xả 5 kg sẽ được hệ thống duyệt 100% và phát lệnh qua MQTT."* |
| **01:13.0 – 01:24.0** | `DO = 3.70 mg/L` → bấm xả `5.0 kg` → giảm 50% còn `2.5 kg` (**ADJUSTED**) | *"Khi DO hạ xuống 3,7 mg/L ở vùng cảnh báo, hệ thống tự động giảm 50% khẩu phần xuống còn 2,5 kg để tránh tôm thiếu oxy sau ăn."* |
| **01:24.0 – 01:36.2** | `DO = 2.60 mg/L` → bật **CriticalAlertModal** + **SafetyBlockedModal (BLOCKED)** | *"Còn khi DO tụt xuống ngưỡng nguy cấp 2,6 mg/L, cảnh báo mức 3 lập tức bật theo thời gian thực và khóa liên động hoàn toàn lệnh xả cám."* |

---

### NGƯỜI 2 (Phan Hữu Lộc): Phần 3 & Phần 4 + Dẫn Phần 5 & Kết thúc (`01:36.2 – 05:14.6`)

| Mốc Video | Nội dung hiển thị trên màn hình | Lời thoại Người 2 |
| :--- | :--- | :--- |
| **01:36.2 – 01:55.0** | Thẻ Phần 3 → Đăng nhập Mobile App (Farmer) → **Giám Sát Nước** (RBAC `Ao 1`) & **Lịch Cữ / AI** | *"Chuyển sang phần ứng dụng di động và quản trị. Khi đăng nhập Mobile App bằng tài khoản Farmer, phân quyền RBAC chỉ hiển thị đúng Ao 1 được giao. Người nuôi dễ dàng xem 6 chỉ số nước, khẩu phần ngày và dự báo AI ngay ngoài bờ ao."* |
| **01:55.0 – 02:13.0** | Tab **Trạm Ăn** → Cho ăn nhanh → `DO = 2.6` bật banner đỏ **BLOCKED** & **ĐÃ KHÓA XẢ CÁM** | *"Tại tab Trạm Ăn, người nuôi thao tác chạm mượt để kích hoạt cho ăn nhanh từ xa. Khi DO xuống mức nguy hiểm 2,6 mg/L, ứng dụng lập tức chuyển banner đỏ và khóa nút xả cám đồng bộ với Web."* |
| **02:13.0 – 02:23.2** | Bấm **DỪNG KHẨN CẤP (E-Stop)** → **KHÔI PHỤC / BẬT TỰ ĐỘNG** | *"Trong tình huống khẩn cấp, chỉ cần một chạm Dừng Khẩn Cấp để ngắt nguồn động cơ qua MQTT ngay lập tức, sau đó khôi phục lại chế độ tự động."* |
| **02:23.2 – 02:35.0** | Thẻ Phần 4 → Trang **Tổng quan Admin** → tab **An toàn nước** (Global Safety Rules) | *"Ở cổng Admin Console, quản trị viên giám sát toàn mạng lưới thiết bị và tinh chỉnh trực tiếp bộ quy tắc an toàn nước áp dụng chung cho toàn trang trại."* |
| **02:35.0 – 02:44.3** | Tab **Kiểm thử MQTT** → Broker **Đang hoạt động** → bấm **Phát Xung Lệnh Test Feeder** | *"Tại màn hình Kiểm thử MQTT, kỹ thuật viên kiểm tra Broker trực tuyến và phát xung kiểm tra trực tiếp xuống máy cho ăn."* |
| **02:44.3 – 02:46.8** | Thẻ Phần 5 (*trước khi vào video phần cứng*) | *"Và sau đây là phần kiểm chứng đồng bộ trực tiếp trên mạch phần cứng ESP32."* |
| **02:46.8 – 05:10.6** | Video thực tế phần cứng ESP32 (`phancung.mp4`) | *(Giữ nguyên âm thanh gốc quay trực tiếp phần cứng — không lồng tiếng đè)* |
| **05:10.6 – 05:14.6** | Outro cảm ơn Nhóm N009 | *"Trên đây là toàn bộ demo hệ thống ShrimpMate. Nhóm 009 xin cảm ơn quý thầy cô đã theo dõi."* |

---

## 4. Ghi chú thu âm lồng tiếng

1. **Người 1** thu liền mạch đoạn `00:00.0 – 01:36.2` (hoặc thu riêng 2 đoạn `Phần 1` và `Phần 2`), căn đúng nhịp chuyển trang trên màn hình.
2. **Người 2** thu đoạn `01:36.2 – 02:46.8` và đoạn kết `05:10.6 – 05:14.6`, chừa trống hoàn toàn khoảng `02:46.8 – 05:10.6` để giữ nguyên âm thanh thực tế của phần cứng ESP32.
