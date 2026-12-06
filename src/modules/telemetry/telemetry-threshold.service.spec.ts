import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Alert } from '../../database/entities/alert.entity';
import { Device } from '../../database/entities/device.entity';
import { TelemetryReading } from '../../database/entities/telemetry-reading.entity';
import { AlertSeverity, AlertStatus } from '../../database/entities/enums';
import { AlertCooldownService } from '../alerts/alert-cooldown.service';
import { AlertsService } from '../alerts/alerts.service';
import { TelemetryThresholdService } from './telemetry-threshold.service';

describe('TelemetryThresholdService QCVN water limits', () => {
  let service: TelemetryThresholdService;
  let dailyPhQuery: {
    select: jest.Mock;
    addSelect: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    getRawOne: jest.Mock;
  };
  let alertCooldownService: {
    acquireAlertLock: jest.Mock;
    releaseAlertLocks: jest.Mock;
  };
  let alertsService: {
    createAlert: jest.Mock;
    autoResolveOpenAlerts: jest.Mock;
  };

  beforeEach(async () => {
    dailyPhQuery = {
      select: jest.fn(),
      addSelect: jest.fn(),
      where: jest.fn(),
      andWhere: jest.fn(),
      getRawOne: jest.fn().mockResolvedValue({ minPh: '7', maxPh: '7' }),
    };
    dailyPhQuery.select.mockReturnValue(dailyPhQuery);
    dailyPhQuery.addSelect.mockReturnValue(dailyPhQuery);
    dailyPhQuery.where.mockReturnValue(dailyPhQuery);
    dailyPhQuery.andWhere.mockReturnValue(dailyPhQuery);
    alertCooldownService = {
      acquireAlertLock: jest.fn().mockResolvedValue(true),
      releaseAlertLocks: jest.fn().mockResolvedValue(undefined),
    };
    alertsService = {
      createAlert: jest.fn().mockResolvedValue({}),
      autoResolveOpenAlerts: jest.fn().mockResolvedValue([]),
    };

    const findOneDevice = jest.fn();
    const updateDevice = jest.fn();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelemetryThresholdService,
        { provide: getRepositoryToken(Alert), useValue: { findOne: jest.fn(), save: jest.fn() } },
        {
          provide: getRepositoryToken(TelemetryReading),
          useValue: { createQueryBuilder: jest.fn().mockReturnValue(dailyPhQuery) },
        },
        {
          provide: getRepositoryToken(Device),
          useValue: { findOne: findOneDevice, update: updateDevice },
        },
        { provide: AlertsService, useValue: alertsService },
        { provide: AlertCooldownService, useValue: alertCooldownService },
      ],
    }).compile();

    service = module.get<TelemetryThresholdService>(TelemetryThresholdService);
    (service as any).__deviceMocks = { findOneDevice, updateDevice };
  });

  it('uses QCVN boundary conditions for DO, temperature, salinity, and NH3', async () => {
    const reading = {
      id: 'reading-1',
      pondId: 'pond-1',
      deviceId: null,
      measuredAt: new Date(),
      ph: 7,
      dissolvedOxygenMgL: 3.49,
      temperatureC: 33.01,
      salinityPpt: 4.99,
      ammoniaMgL: 0.3,
      turbidityNtu: null,
      rawData: {},
      isBuffered: false,
    } as TelemetryReading;

    const violations = await service.checkThresholds(reading);
    const criticalTypes = violations
      .filter((violation) => violation.severity === AlertSeverity.CRITICAL)
      .map((violation) => violation.alertType);

    expect(criticalTypes).toEqual(
      expect.arrayContaining([
        'CRITICAL_DO_LOW',
        'CRITICAL_TEMPERATURE',
        'CRITICAL_SALINITY',
        'CRITICAL_AMMONIA_HIGH',
      ]),
    );
  });

  it('alerts when the daily pH variation exceeds 0.5', async () => {
    dailyPhQuery.getRawOne.mockResolvedValue({ minPh: '7', maxPh: '7.6' });
    const reading = {
      id: 'reading-2',
      pondId: 'pond-1',
      deviceId: null,
      measuredAt: new Date(),
      ph: 7.6,
      dissolvedOxygenMgL: null,
      temperatureC: null,
      salinityPpt: null,
      ammoniaMgL: null,
      turbidityNtu: null,
      rawData: {},
      isBuffered: false,
    } as TelemetryReading;

    const violations = await service.checkThresholds(reading);

    expect(violations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ alertType: 'WARNING_PH_DAILY_VARIATION', currentValue: 0.6 }),
      ]),
    );
  });

  it('skips duplicate device heartbeat update when skipDeviceHeartbeat=true', async () => {
    const reading = {
      id: 'reading-3',
      pondId: 'pond-1',
      deviceId: 'dev-1',
      measuredAt: new Date(),
      ph: null,
      dissolvedOxygenMgL: null,
      temperatureC: 29.5,
      salinityPpt: null,
      ammoniaMgL: null,
      turbidityNtu: null,
      rawData: {},
      isBuffered: false,
    } as TelemetryReading;

    await service.checkThresholds(reading, { skipDeviceHeartbeat: true });

    const { findOneDevice, updateDevice } = (service as any).__deviceMocks;
    expect(findOneDevice).not.toHaveBeenCalled();
    expect(updateDevice).not.toHaveBeenCalled();
  });
});

describe('TelemetryThresholdService recovery & re-alerting flow', () => {
  let service: TelemetryThresholdService;
  let storedAlerts: Array<{
    id: string;
    pondId: string;
    type: string;
    status: AlertStatus;
    message: string;
    metadata: Record<string, unknown>;
  }>;
  let alertRepository: { findOne: jest.Mock; save: jest.Mock };
  let alertsService: { createAlert: jest.Mock; autoResolveOpenAlerts: jest.Mock };
  let cooldownService: AlertCooldownService;

  const makeReading = (overrides: Partial<TelemetryReading>): TelemetryReading =>
    ({
      id: 'reading-1',
      pondId: 'pond-1',
      deviceId: null,
      measuredAt: new Date(),
      ph: null,
      dissolvedOxygenMgL: null,
      temperatureC: null,
      salinityPpt: null,
      ammoniaMgL: null,
      turbidityNtu: null,
      rawData: {},
      isBuffered: false,
      ...overrides,
    }) as TelemetryReading;

  beforeEach(async () => {
    storedAlerts = [];
    alertRepository = {
      findOne: jest.fn(async ({ where }: { where: { pondId: string; type: string } }) => {
        const matches = storedAlerts.filter(
          (a) =>
            a.pondId === where.pondId &&
            a.type === where.type &&
            (a.status === AlertStatus.OPEN || a.status === AlertStatus.ACKNOWLEDGED),
        );
        return matches[matches.length - 1] ?? null;
      }),
      save: jest.fn(async (entity) => entity),
    };
    alertsService = {
      createAlert: jest.fn(async (data) => {
        const created = {
          id: `alert-${storedAlerts.length + 1}`,
          pondId: data.pondId,
          type: data.type,
          status: AlertStatus.OPEN,
          message: data.message,
          metadata: { ...data.metadata, repeatCount: 1 },
          aiRecommendationId: null,
        };
        storedAlerts.push(created);
        return created;
      }),
      autoResolveOpenAlerts: jest.fn(async (pondId: string, alertTypes: string[]) => {
        const resolved = [];
        for (const alert of storedAlerts) {
          if (
            alert.pondId === pondId &&
            alertTypes.includes(alert.type) &&
            (alert.status === AlertStatus.OPEN || alert.status === AlertStatus.ACKNOWLEDGED)
          ) {
            alert.status = AlertStatus.RESOLVED;
            resolved.push(alert);
          }
        }
        return resolved;
      }),
    };
    cooldownService = new AlertCooldownService({
      get: jest.fn((_k: string, def?: unknown) => def),
    } as unknown as ConfigService);

    const dailyPhQuery = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue({ minPh: '7.8', maxPh: '7.8' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelemetryThresholdService,
        { provide: getRepositoryToken(Alert), useValue: alertRepository },
        {
          provide: getRepositoryToken(TelemetryReading),
          useValue: { createQueryBuilder: jest.fn().mockReturnValue(dailyPhQuery) },
        },
        { provide: getRepositoryToken(Device), useValue: {} },
        { provide: AlertsService, useValue: alertsService },
        { provide: AlertCooldownService, useValue: cooldownService },
      ],
    }).compile();

    service = module.get<TelemetryThresholdService>(TelemetryThresholdService);
  });

  it('re-alerts when temperature drops to critical, returns to normal, and drops to critical again', async () => {
    // 1. Lần 1 tụt xuống mức nguy hiểm -> tạo cảnh báo
    await service.checkThresholds(makeReading({ id: 'r1', temperatureC: 17.0 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);
    expect(alertsService.createAlert).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'CRITICAL_TEMPERATURE' }),
    );

    // 2. Vẫn tiếp tục nguy hiểm -> bị debounce, không tạo thêm cảnh báo mới
    await service.checkThresholds(makeReading({ id: 'r2', temperatureC: 16.5 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);
    expect(alertRepository.save).toHaveBeenCalledTimes(1);

    // 3. Nhiệt độ quay về bình thường (29°C) -> giải phóng cooldown + auto-resolve OPEN alerts
    await service.checkThresholds(makeReading({ id: 'r3', temperatureC: 29.0 }));
    expect(alertsService.autoResolveOpenAlerts).toHaveBeenCalledWith(
      'pond-1',
      ['CRITICAL_TEMPERATURE', 'WARNING_TEMPERATURE'],
      expect.objectContaining({ readingId: 'r3', values: { temperatureC: 29.0 } }),
    );

    // 4. Nhiệt độ giảm lại xuống mức nguy hiểm -> phải tạo cảnh báo mới ngay lập tức
    await service.checkThresholds(makeReading({ id: 'r4', temperatureC: 17.2 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(2);
    expect(alertsService.createAlert).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'CRITICAL_TEMPERATURE' }),
    );
  });

  it('never repeats alerts or emails for an ongoing OPEN/ACKNOWLEDGED incident even after cooldown expires or server restarts', async () => {
    // 1. Nhiệt độ tụt xuống 17°C -> tạo 1 alert OPEN
    await service.checkThresholds(makeReading({ id: 'r1', temperatureC: 17.0 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);

    // 2. Giả lập hết 15 phút cooldown hoặc server restart mất in-memory cooldown
    await cooldownService.releaseAlertLock('pond-1', 'CRITICAL_TEMPERATURE');

    // Nhiệt độ vẫn là 16.8°C và alert cũ vẫn đang OPEN -> không tạo alert mới / không gửi lại email
    await service.checkThresholds(makeReading({ id: 'r2', temperatureC: 16.8 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);
    expect(storedAlerts[0].metadata.repeatCount).toBe(2);

    // 3. Người dùng bấm Acknowledge nhưng nhiệt độ vẫn 16.7°C -> vẫn không gửi lại email
    storedAlerts[0].status = AlertStatus.ACKNOWLEDGED;
    await cooldownService.releaseAlertLock('pond-1', 'CRITICAL_TEMPERATURE');
    await service.checkThresholds(makeReading({ id: 'r3', temperatureC: 16.7 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);

    // 4. Khi nhiệt độ thực sự hồi phục về 29°C rồi tụt lại 17°C -> báo realtime ngay
    await service.checkThresholds(makeReading({ id: 'r4', temperatureC: 29.0 }));
    expect(storedAlerts[0].status).toBe(AlertStatus.RESOLVED);
    await service.checkThresholds(makeReading({ id: 'r5', temperatureC: 17.0 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(2);
  });

  it('resets CRITICAL_TEMPERATURE when temperature recovers past deadband (e.g. 25°C) and re-alerts on next critical drop', async () => {
    await service.checkThresholds(makeReading({ id: 'r1', temperatureC: 17.0 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);

    // 25°C vượt khỏi deadband critical (18.0 + 0.5 = 18.5°C) nhưng vẫn ở vùng WARNING (< 28°C)
    await service.checkThresholds(makeReading({ id: 'r2', temperatureC: 25.0 }));
    expect(alertsService.autoResolveOpenAlerts).toHaveBeenCalledWith(
      'pond-1',
      ['CRITICAL_TEMPERATURE'],
      expect.objectContaining({ readingId: 'r2', values: { temperatureC: 25.0 } }),
    );
    expect(alertsService.createAlert).toHaveBeenCalledTimes(2);
    expect(alertsService.createAlert).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'WARNING_TEMPERATURE' }),
    );

    // Tụt lại xuống 17°C -> báo CRITICAL_TEMPERATURE mới ngay lập tức
    await service.checkThresholds(makeReading({ id: 'r3', temperatureC: 17.0 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(3);
    expect(alertsService.createAlert).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'CRITICAL_TEMPERATURE' }),
    );
  });

  it('does not reset CRITICAL_TEMPERATURE on tiny boundary jitter (17.9°C -> 18.1°C -> 17.9°C)', async () => {
    await service.checkThresholds(makeReading({ id: 'r1', temperatureC: 17.9 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);

    // 18.1°C vẫn nằm trong vùng deadband (< 18.5°C) -> không reset CRITICAL_TEMPERATURE
    await service.checkThresholds(makeReading({ id: 'r2', temperatureC: 18.1 }));
    expect(alertsService.autoResolveOpenAlerts).not.toHaveBeenCalled();

    // Dao động lại về 17.9°C -> vẫn nằm trong cooldown, không tạo thêm CRITICAL_TEMPERATURE mới
    await service.checkThresholds(makeReading({ id: 'r3', temperatureC: 17.9 }));
    const criticalCalls = alertsService.createAlert.mock.calls.filter(
      ([payload]) => payload.type === 'CRITICAL_TEMPERATURE',
    );
    expect(criticalCalls).toHaveLength(1);
  });

  it('does not reset WARNING_TEMPERATURE on tiny warning boundary jitter (27.9°C -> 28.1°C -> 27.9°C) but re-alerts after clear recovery (29°C)', async () => {
    await service.checkThresholds(makeReading({ id: 'r1', temperatureC: 27.9 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);
    expect(alertsService.createAlert).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'WARNING_TEMPERATURE' }),
    );

    // 28.1°C chưa vượt warning deadband (28.0 + 0.3 = 28.3°C) -> không đóng WARNING_TEMPERATURE
    await service.checkThresholds(makeReading({ id: 'r2', temperatureC: 28.1 }));
    expect(storedAlerts[0].status).toBe(AlertStatus.OPEN);

    // Dao động lại về 27.9°C -> không tạo thêm WARNING_TEMPERATURE mới
    await service.checkThresholds(makeReading({ id: 'r3', temperatureC: 27.9 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);

    // Hồi phục rõ ràng lên 29.0°C -> auto-resolve WARNING_TEMPERATURE, tụt lại 27.5°C sẽ báo lại
    await service.checkThresholds(makeReading({ id: 'r4', temperatureC: 29.0 }));
    expect(storedAlerts[0].status).toBe(AlertStatus.RESOLVED);
    await service.checkThresholds(makeReading({ id: 'r5', temperatureC: 27.5 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(2);
  });

  it('does not clear temperature cooldown when an unrelated telemetry packet omits temperatureC', async () => {
    await service.checkThresholds(makeReading({ id: 'r1', temperatureC: 17.0 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);

    // Gói tin chỉ gửi pH bình thường, không có temperatureC
    await service.checkThresholds(makeReading({ id: 'r2', ph: 7.8, temperatureC: null }));
    expect(alertsService.autoResolveOpenAlerts).toHaveBeenCalledWith(
      'pond-1',
      ['CRITICAL_PH_OUT_OF_RANGE', 'WARNING_PH_ABNORMAL', 'WARNING_PH_DAILY_VARIATION'],
      expect.objectContaining({ readingId: 'r2' }),
    );

    // Nhiệt độ vẫn đang 17°C -> vẫn giữ cooldown, không bị reset nhầm bởi gói tin chỉ có pH
    await service.checkThresholds(makeReading({ id: 'r3', temperatureC: 17.0 }));
    expect(alertsService.createAlert).toHaveBeenCalledTimes(1);
  });
});
