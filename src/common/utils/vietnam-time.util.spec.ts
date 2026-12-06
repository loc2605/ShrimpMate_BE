import {
  getVietnamDateKey,
  getVietnamDateParts,
  getVietnamDayBounds,
} from './vietnam-time.util';

describe('vietnam-time.util', () => {
  it('computes Vietnam date parts (UTC+7) across UTC midnight rollover', () => {
    // 2026-12-06T17:30:00Z === 2026-12-07 00:30:00+07:00 (Monday = 1)
    const utcMoment = new Date('2026-12-06T17:30:00.000Z');
    const parts = getVietnamDateParts(utcMoment);

    expect(parts).toEqual({
      year: 2026,
      month: 12,
      day: 7,
      dayOfWeek: 1,
      hours: 0,
      minutes: 30,
      dateKey: '2026-12-07',
      timeHHmm: '00:30',
    });
    expect(getVietnamDateKey(utcMoment)).toBe('2026-12-07');
  });

  it('computes exact UTC bounds for a Vietnam calendar day', () => {
    const utcMoment = new Date('2026-12-06T17:30:00.000Z');
    const { startOfDay, endOfDay, nextDayStart } = getVietnamDayBounds(utcMoment);

    expect(startOfDay.toISOString()).toBe('2026-12-06T17:00:00.000Z');
    expect(endOfDay.toISOString()).toBe('2026-12-07T16:59:59.999Z');
    expect(nextDayStart.toISOString()).toBe('2026-12-07T17:00:00.000Z');
  });

  it('returns empty string for invalid date input', () => {
    expect(getVietnamDateKey('invalid-date')).toBe('');
  });
});
