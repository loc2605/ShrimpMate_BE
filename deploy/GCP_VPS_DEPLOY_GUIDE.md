# Hướng dẫn triển khai ShrimpMate lên Google Cloud VPS (Compute Engine)

Tài liệu này hướng dẫn đầy đủ từ bước khởi tạo máy ảo trên **Google Cloud Platform (GCP)**, chạy script cài đặt tự động, kết nối **CI/CD GitHub Actions**, đến đấu nối **Mobile App** và **thiết bị ESP32**.

---

## 1. Kiến trúc triển khai Production (Single-VM + Caddy + nip.io HTTPS)

Toàn bộ hệ thống chạy đóng gói qua Docker Compose trên 1 máy ảo Ubuntu 24.04 LTS:

- **Caddy (`80`, `443`)**: Reverse proxy tự động cấp và gia hạn chứng chỉ SSL Let's Encrypt cho tên miền miễn phí `nip.io`:
  - Web Portal: `https://app.<VPS_IP>.nip.io`
  - Core Backend REST API & Socket.IO (`wss://`): `https://api.<VPS_IP>.nip.io`
- **Eclipse Mosquitto (`1883`)**: MQTT Broker có xác thực tài khoản (`allow_anonymous false`).
- **Mạng nội bộ Docker (`shrimpmate_internal`, không mở cổng ra Internet)**:
  - `web` (React/Vite tĩnh qua Nginx)
  - `backend` (NestJS API + Socket.IO + TypeORM auto-migration)
  - `ai` (Python FastAPI + XGBoost Regressor + TreeSHAP)
  - `postgres` (`timescale/timescaledb:latest-pg16`)
  - `redis` (`redis:7-alpine` với AOF persistence)

---

## 2. Tạo máy ảo (VM) trên Google Cloud Console

1. Truy cập **Google Cloud Console → Compute Engine → VM instances → Create Instance**:
   - **Name**: `shrimpmate-prod`
   - **Region / Zone**: `asia-southeast1` (Singapore) / `asia-southeast1-b`
   - **Machine type**: `e2-medium` (**2 vCPU, 4 GB RAM**) *(tối thiểu `e2-small` nhờ có 2 GB Swap)*
   - **Boot disk**: **Ubuntu 24.04 LTS**, kích thước **30 GB Balanced persistent disk**
   - **Firewall**: Tích chọn **Allow HTTP traffic** và **Allow HTTPS traffic**
2. **Gán IP tĩnh (Static External IP)**:
   - Vào **VPC network → IP addresses → Reserve external static IP address** (Region `asia-southeast1`), gán cho VM `shrimpmate-prod`.
   - Ghi lại địa chỉ IP tĩnh này (ví dụ: `34.124.xx.xx` gọi là `<VPS_IP>`).
3. **Mở cổng MQTT trên VPC Firewall**:
   - Vào **VPC network → Firewall → Create firewall rule**:
     - Name: `allow-shrimpmate-mqtt`
     - Targets: `All instances in the network` (hoặc tag `shrimpmate-mqtt`)
     - Source IPv4 ranges: `0.0.0.0/0` (hoặc IP trạm IoT nếu cố định)
     - Protocols and ports: **TCP `1883`**

---

## 3. Cài đặt tự động trên VPS

SSH vào máy ảo từ Google Cloud Console (nút **SSH**) hoặc terminal cục bộ:

```bash
curl -fsSL https://raw.githubusercontent.com/loc2605/ShrimpMate_BE/main/deploy/scripts/setup-vps.sh -o setup-vps.sh
sudo bash setup-vps.sh
```

Script `setup-vps.sh` sẽ tự động thực hiện:
1. Thiết lập múi giờ `Asia/Ho_Chi_Minh`, tạo 2 GB Swap, cài Docker Engine + Docker Compose plugin.
2. Cấu hình `ufw` (mở `22, 80, 443, 1883`) và bật `fail2ban`.
3. Clone 3 repo (`ShrimpMate_BE`, `ShrimpMate_AI`, `ShrimpMate_Web`) vào `/opt/shrimpmate/`.
4. Tự lấy `<VPS_IP>` và sinh tệp `/opt/shrimpmate/ShrimpMate_BE/deploy/.env.prod` với mật khẩu ngẫu nhiên mạnh và tên miền `app.<VPS_IP>.nip.io`, `api.<VPS_IP>.nip.io`.
5. Tạo tệp mật khẩu MQTT `/opt/shrimpmate/ShrimpMate_BE/docker/mosquitto/config/passwd`.
6. Đăng ký cronjob `02:30` sáng hằng ngày chạy `backup-db.sh` sao lưu PostgreSQL vào `/opt/shrimpmate/backups/`.

> **Lưu ý:** Sau khi script chạy xong, mở `/opt/shrimpmate/ShrimpMate_BE/deploy/.env.prod` để ghi lại mật khẩu `SEED_ADMIN_PASSWORD`, `MQTT_ESP32_PASS` và điền `SMTP_*` / `ESMS_*` nếu sử dụng gửi mail OTP và SMS.

---

## 4. Khởi chạy lần đầu & Khóa seed tài khoản

```bash
# Mặc định deploy khối cốt lõi: PostgreSQL/TimescaleDB, Redis, Mosquitto, Backend, Web, Caddy
# (Backend tự vận hành ổn định ở chế độ HEURISTIC_FALLBACK khi chưa bật container AI)
bash /opt/shrimpmate/ShrimpMate_BE/deploy/scripts/deploy.sh all
```

> **Kích hoạt dịch vụ AI (tùy chọn, có thể bật ngay hoặc sau này):** Khi đã sẵn sàng chạy mô hình XGBoost/TreeSHAP, chạy `bash /opt/shrimpmate/ShrimpMate_BE/deploy/scripts/deploy.sh ai` (hoặc push code lên `ShrimpMate_AI` để GitHub Actions tự chạy lệnh này). Backend tự động kết nối `http://ai:8000` mà không cần khởi động lại.

Sau khi các container lên `healthy` và đăng nhập thử thành công trên `https://app.<VPS_IP>.nip.io`:

1. Sửa `ENABLE_INITIAL_USER_SEED=false` trong `/opt/shrimpmate/ShrimpMate_BE/deploy/.env.prod`.
2. Khởi động lại container backend để tắt seed tự động:
   ```bash
   bash /opt/shrimpmate/ShrimpMate_BE/deploy/scripts/deploy.sh backend
   ```

---

## 5. Cấu hình CI/CD tự động deploy (GitHub Actions)

Cả 3 repo server (`ShrimpMate_BE`, `ShrimpMate_Web`, `ShrimpMate_AI`) đều đã có workflow `.github/workflows/ci-cd.yml`:
- Mỗi khi có `push` hoặc `pull_request` vào `main`, job `ci` tự động chạy lint, unit test và build kiểm tra.
- Khi merge/push vào `main`, nếu repo đã khai báo Secrets dưới đây thì job `deploy` sẽ tự SSH vào VPS và rollout container tương ứng.

### Tạo cặp khóa SSH cho GitHub Actions trên VPS:

```bash
ssh-keygen -t ed25519 -C "github-actions-shrimpmate" -f ~/.ssh/github_actions -N ""
cat ~/.ssh/github_actions.pub >> ~/.ssh/authorized_keys
cat ~/.ssh/github_actions
```

### Khai báo Secrets trên GitHub (Settings → Secrets and variables → Actions) cho cả 3 repo (`ShrimpMate_BE`, `ShrimpMate_Web`, `ShrimpMate_AI`):

| Secret Name | Giá trị |
|---|---|
| `VPS_HOST` | `<VPS_IP>` (IP tĩnh của VM Google Cloud) |
| `VPS_USER` | Tên user SSH trên Ubuntu (ví dụ tài khoản hiện tại `whoami`) |
| `VPS_SSH_KEY` | Toàn bộ nội dung private key `~/.ssh/github_actions` |
| `VPS_PORT` | `22` (tùy chọn) |

---

## 6. Kết nối Mobile App & Thiết bị ESP32 vào hệ thống trên VPS

### 6.1. Ứng dụng di động (`ShrimpMate_Mobile`)
Tạo tệp `ShrimpMate_Mobile/.env` theo mẫu `.env.example`:
```env
EXPO_PUBLIC_API_URL=https://api.<VPS_IP>.nip.io
EXPO_PUBLIC_SOCKET_URL=https://api.<VPS_IP>.nip.io
```
Sau đó build file cài đặt Android APK:
```bash
npx eas build -p android --profile preview
```

### 6.2. Thiết bị biên ESP32 (`ShrimpMate_IoT/src/main.cpp`)
Cập nhật 3 hằng số kết nối trong `src/main.cpp` rồi nạp lại firmware qua PlatformIO:
```cpp
constexpr char MQTT_HOST[] = "<VPS_IP>";
constexpr char MQTT_USERNAME[] = "shrimpmate_iot";
constexpr char MQTT_PASSWORD[] = "<MQTT_ESP32_PASS trong .env.prod>";
```

---

## 7. Kiểm tra vận hành & Khôi phục sự cố (Rollback)

- **Xem trạng thái container:**
  ```bash
  docker compose --env-file /opt/shrimpmate/ShrimpMate_BE/deploy/.env.prod -f /opt/shrimpmate/ShrimpMate_BE/deploy/docker-compose.prod.yml ps
  ```
- **Xem log realtime:**
  ```bash
  docker compose --env-file /opt/shrimpmate/ShrimpMate_BE/deploy/.env.prod -f /opt/shrimpmate/ShrimpMate_BE/deploy/docker-compose.prod.yml logs -f backend ai caddy
  ```
- **Rollback nhanh một dịch vụ:**
  ```bash
  cd /opt/shrimpmate/ShrimpMate_BE
  git checkout <commit_an_toan_truoc_do>
  bash deploy/scripts/deploy.sh backend
  ```
- **Phục hồi dữ liệu PostgreSQL từ bản sao lưu cục bộ:**
  ```bash
  gunzip -c /opt/shrimpmate/backups/shrimpmate_YYYYMMDD_HHMMSS.sql.gz | \
    docker compose --env-file /opt/shrimpmate/ShrimpMate_BE/deploy/.env.prod -f /opt/shrimpmate/ShrimpMate_BE/deploy/docker-compose.prod.yml exec -T postgres psql -U shrimpmate -d shrimpmate
  ```

---

## 8. Backup tự động lên Google Cloud Storage (GCS) & Snapshot ổ đĩa

Mặc định `backup-db.sh` chạy lúc `02:30` sáng hằng ngày và lưu file `.sql.gz` trên ổ đĩa nội bộ VPS (giữ 14 ngày). Để tránh mất dữ liệu khi VM gặp sự cố, nên bật thêm **2 lớp bảo vệ ngoài VM**:

### 8.1. Tạo Bucket GCS & Gắn quyền cho VM (không cần lưu key mật khẩu)
1. Khi tạo (hoặc chỉnh sửa lúc đang Stop) VM `shrimpmate-prod` trong **Compute Engine**, tại mục **Identity and API access → Access scopes**, chọn **Allow full access to all Cloud APIs** (hoặc **Read Write** cho **Storage**).
2. Kiểm tra Service Account gắn với VM (mặc định dạng `<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`).
3. Vào **Cloud Storage → Buckets → Create**:
   - **Name**: ví dụ `shrimpmate-db-backups-<project-id>` (tên duy nhất toàn cầu).
   - **Location type**: Region → **`asia-southeast1` (Singapore)** (cùng region với VM để miễn phí egress nội vùng và tốc độ cao).
   - **Storage class**: `Standard`.
   - **Access control**: Giữ bật **Enforce public access prevention on this bucket** + **Uniform**.
4. Vào tab **Permissions** của bucket vừa tạo → **Grant Access**:
   - **New principals**: dán email Service Account của VM.
   - **Role**: `Storage Object User` (`roles/storage.objectUser`).
5. Vào tab **Lifecycle → Add a rule** để tự dọn file cũ tiết kiệm chi phí:
   - **Action**: `Delete object`
   - **Object conditions**: `Age` = `30` days (tự động xóa bản backup quá 30 ngày trên GCS).

### 8.2. Kích hoạt Upload GCS trong `.env.prod` & Kiểm thử ngay
1. Mở `/opt/shrimpmate/ShrimpMate_BE/deploy/.env.prod` trên VPS và điền tên bucket:
   ```env
   GCS_BACKUP_BUCKET=shrimpmate-db-backups-<project-id>
   GCS_BACKUP_PREFIX=shrimpmate-db
   ```
2. Chạy thử ngay script backup và kiểm tra file đã lên bucket chưa:
   ```bash
   bash /opt/shrimpmate/ShrimpMate_BE/deploy/scripts/backup-db.sh
   gcloud storage ls gs://shrimpmate-db-backups-<project-id>/shrimpmate-db/
   ```
3. **Phục hồi trực tiếp từ một bản backup trên GCS:**
   ```bash
   gcloud storage cp gs://shrimpmate-db-backups-<project-id>/shrimpmate-db/shrimpmate_YYYYMMDD_HHMMSS.sql.gz - | gunzip | \
     docker compose --env-file /opt/shrimpmate/ShrimpMate_BE/deploy/.env.prod -f /opt/shrimpmate/ShrimpMate_BE/deploy/docker-compose.prod.yml exec -T postgres psql -U shrimpmate -d shrimpmate
   ```

### 8.3. Bật thêm Lịch Snapshot Ổ đĩa (Disk Snapshot Schedule)
Ngoài backup SQL, bạn có thể tạo thêm snapshot toàn bộ ổ đĩa 30 GB của VM (phòng trường hợp lỗi hệ điều hành hoặc cấu hình):
1. Vào **Compute Engine → Storage → Snapshots → Snapshot schedules → Create snapshot schedule**.
2. **Region**: `asia-southeast1` | **Schedule frequency**: `Weekly` (hoặc `Daily` giữ tối đa 7 snapshot).
3. Vào **Compute Engine → Storage → Disks** → chọn ổ đĩa của `shrimpmate-prod` → **Edit** → gắn **Snapshot schedule** vừa tạo.
