import type { ConfigService } from '@nestjs/config';

/**
 * Chuẩn hóa ngưỡng timeout mất kết nối thiết bị (giây) dùng chung giữa DeviceHealthService và AdminService.
 */
export function resolveDeviceStaleTimeoutSeconds(configService?: ConfigService): number {
  const configuredSeconds = process.env.DEVICE_STALE_TIMEOUT_SECONDS
    ? Number.parseInt(process.env.DEVICE_STALE_TIMEOUT_SECONDS, 10)
    : configService?.get<number | undefined>('device.staleTimeoutSeconds');
  if (configuredSeconds && Number.isFinite(configuredSeconds) && configuredSeconds > 0) {
    return configuredSeconds;
  }

  const envMinutes = process.env.DEVICE_STALE_TIMEOUT_MINUTES;
  if (envMinutes) {
    const parsedMin = Number.parseInt(envMinutes, 10);
    if (Number.isFinite(parsedMin) && parsedMin > 0) {
      return parsedMin * 60;
    }
  }

  return (configService?.get<number>('device.staleTimeoutMinutes', 15) ?? 15) * 60;
}
