export const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface VietnamDateParts {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number;
  hours: number;
  minutes: number;
  dateKey: string;
  timeHHmm: string;
}

/**
 * Trích xuất các thành phần ngày/giờ theo múi giờ Việt Nam (UTC+7 / Asia/Ho_Chi_Minh),
 * độc lập hoàn toàn với múi giờ hệ điều hành (tránh lệch 7 tiếng khi deploy Linux/Docker UTC).
 */
export function getVietnamDateParts(dateInput: Date | string | number = new Date()): VietnamDateParts {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const shifted = new Date(date.getTime() + VIETNAM_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const dayOfWeek = shifted.getUTCDay();
  const hours = shifted.getUTCHours();
  const minutes = shifted.getUTCMinutes();
  const pad = (n: number) => String(n).padStart(2, '0');

  return {
    year,
    month,
    day,
    dayOfWeek,
    hours,
    minutes,
    dateKey: `${year}-${pad(month)}-${pad(day)}`,
    timeHHmm: `${pad(hours)}:${pad(minutes)}`,
  };
}

export function getVietnamDateKey(dateInput: Date | string | number = new Date()): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return getVietnamDateParts(date).dateKey;
}

/**
 * Trả về mốc đầu ngày (00:00:00.000+07:00), cuối ngày (23:59:59.999+07:00)
 * và đầu ngày kế tiếp dưới dạng Date UTC chuẩn để truy vấn PostgreSQL timestamptz.
 */
export function getVietnamDayBounds(dateInput: Date | string | number = new Date()): {
  startOfDay: Date;
  endOfDay: Date;
  nextDayStart: Date;
} {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const shifted = new Date(date.getTime() + VIETNAM_UTC_OFFSET_MS);
  const dayStartUtcMs =
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) -
    VIETNAM_UTC_OFFSET_MS;
  const nextDayStartUtcMs = dayStartUtcMs + 24 * 60 * 60 * 1000;

  return {
    startOfDay: new Date(dayStartUtcMs),
    endOfDay: new Date(nextDayStartUtcMs - 1),
    nextDayStart: new Date(nextDayStartUtcMs),
  };
}
