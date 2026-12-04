import {
  getDispensedAmountKg,
  getLocalDateKey,
  isDispensedFeedingRecord,
  isScheduledForDay,
  summarizeTodayFeeding,
  toNumOrNull,
} from './feeding-metrics.util';

describe('feeding-metrics.util', () => {
  describe('toNumOrNull', () => {
    it('parses valid numbers and numeric strings and rejects empty/NaN', () => {
      expect(toNumOrNull(5)).toBe(5);
      expect(toNumOrNull('12.500')).toBe(12.5);
      expect(toNumOrNull(0)).toBe(0);
      expect(toNumOrNull('0')).toBe(0);
      expect(toNumOrNull('')).toBeNull();
      expect(toNumOrNull(null)).toBeNull();
      expect(toNumOrNull(undefined)).toBeNull();
      expect(toNumOrNull('abc')).toBeNull();
    });
  });

  describe('getDispensedAmountKg & isDispensedFeedingRecord', () => {
    it('handles completed records with actual or fallback to requested', () => {
      const completedActual = { status: 'completed', requestedAmountKg: '10.000', actualAmountKg: '9.500' };
      expect(getDispensedAmountKg(completedActual)).toBe(9.5);
      expect(isDispensedFeedingRecord(completedActual)).toBe(true);

      const completedZeroActual = { status: 'completed', requestedAmountKg: '10.000', actualAmountKg: '0' };
      expect(getDispensedAmountKg(completedZeroActual)).toBe(0);
      expect(isDispensedFeedingRecord(completedZeroActual)).toBe(true);

      const completedNullActual = { status: 'completed', requestedAmountKg: '8.000', actualAmountKg: null };
      expect(getDispensedAmountKg(completedNullActual)).toBe(8);
      expect(isDispensedFeedingRecord(completedNullActual)).toBe(true);
    });

    it('handles running records using only actualAmountKg without falling back to requestedAmountKg', () => {
      expect(getDispensedAmountKg({ status: 'running', requestedAmountKg: '10', actualAmountKg: null })).toBe(0);
      expect(getDispensedAmountKg({ status: 'running', requestedAmountKg: '10', actualAmountKg: '3.2' })).toBe(3.2);
      expect(isDispensedFeedingRecord({ status: 'running', requestedAmountKg: '10', actualAmountKg: '3.2' })).toBe(false);
    });

    it('handles stopped records (safety-blocked vs partial manual stop)', () => {
      const blocked = {
        status: 'stopped',
        safetyDecision: 'blocked',
        requestedAmountKg: '10',
        actualAmountKg: '5',
      };
      expect(getDispensedAmountKg(blocked)).toBe(0);
      expect(isDispensedFeedingRecord(blocked)).toBe(false);

      const partialStopped = {
        status: 'stopped',
        safetyDecision: 'allowed',
        requestedAmountKg: '10',
        actualAmountKg: '4.25',
      };
      expect(getDispensedAmountKg(partialStopped)).toBe(4.25);
      expect(isDispensedFeedingRecord(partialStopped)).toBe(true);

      const zeroStopped = {
        status: 'stopped',
        safetyDecision: 'allowed',
        requestedAmountKg: '10',
        actualAmountKg: '0',
      };
      expect(getDispensedAmountKg(zeroStopped)).toBe(0);
      expect(isDispensedFeedingRecord(zeroStopped)).toBe(false);
    });

    it('returns 0 and false for failed and requested records', () => {
      expect(getDispensedAmountKg({ status: 'failed', requestedAmountKg: '10', actualAmountKg: '10' })).toBe(0);
      expect(isDispensedFeedingRecord({ status: 'failed', requestedAmountKg: '10', actualAmountKg: '10' })).toBe(false);
      expect(getDispensedAmountKg({ status: 'requested', requestedAmountKg: '10', actualAmountKg: null })).toBe(0);
      expect(isDispensedFeedingRecord({ status: 'requested', requestedAmountKg: '10', actualAmountKg: null })).toBe(false);
    });
  });

  describe('isScheduledForDay & summarizeTodayFeeding', () => {
    it('filters yesterday records, counts manual/AI + scheduled records, and filters schedules by enabled + daysOfWeek', () => {
      const refDate = new Date(2026, 11, 4, 14, 30, 0); // Friday (day = 5)
      const yesterday = new Date(2026, 11, 3, 10, 0, 0);

      const schedules = [
        { isEnabled: true, daysOfWeek: [1, 3, 5], feedAmountKg: '10.000' }, // active today (Fri=5)
        { isEnabled: true, daysOfWeek: [0, 6], feedAmountKg: '12.000' }, // weekend only
        { isEnabled: false, daysOfWeek: [5], feedAmountKg: '8.000' }, // disabled
        { isEnabled: true, daysOfWeek: [], feedAmountKg: '5.500' }, // every day
      ];

      expect(isScheduledForDay(schedules[0], 5)).toBe(true);
      expect(isScheduledForDay(schedules[1], 5)).toBe(false);
      expect(isScheduledForDay(schedules[2], 5)).toBe(false);
      expect(isScheduledForDay(schedules[3], 5)).toBe(true);

      const records = [
        // Yesterday completed (must NOT count for today)
        { status: 'completed', requestedAmountKg: '10', actualAmountKg: '10', startedAt: yesterday },
        // Today completed scheduled
        { status: 'completed', requestedAmountKg: '10', actualAmountKg: '9.8', startedAt: refDate },
        // Today manual/AI without scheduleId, partial stopped
        { status: 'stopped', safetyDecision: 'allowed', requestedAmountKg: '5', actualAmountKg: '2.2', startedAt: refDate },
        // Today safety-blocked (must NOT count)
        { status: 'stopped', safetyDecision: 'blocked', requestedAmountKg: '5', actualAmountKg: '0', startedAt: refDate },
        // Today failed (must NOT count)
        { status: 'failed', requestedAmountKg: '5', actualAmountKg: null, startedAt: refDate },
        // Today running with partial progress
        { status: 'running', requestedAmountKg: '6', actualAmountKg: '1.5', startedAt: refDate },
      ];

      const summary = summarizeTodayFeeding(schedules, records, refDate);
      expect(summary.dateKey).toBe(getLocalDateKey(refDate));
      expect(summary.totalFedTodayKg).toBe(13.5); // 9.8 + 2.2 + 1.5
      expect(summary.dispensedSessionsToday).toBe(2); // completed + non-blocked partial stopped
      expect(summary.runningSessionsToday).toBe(1);
      expect(summary.enabledSchedulesTodayCount).toBe(2); // 10.0 + 5.5
      expect(summary.targetTodayKg).toBe(15.5);
      expect(summary.remainingTargetTodayKg).toBe(2);
    });
  });
});
