import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Device } from '../database/entities/device.entity';
import { FeedingRecord } from '../database/entities/feeding-record.entity';
import { AlertSeverity, DeviceStatus, DeviceType } from '../database/entities/enums';
import { AlertsService } from '../modules/alerts/alerts.service';
import { EventsGateway } from '../modules/events/events.gateway';
import { TelemetryService } from '../modules/telemetry/telemetry.service';
import { MqttService, normalizeMqttTelemetryTimestamp } from './mqtt.service';

describe('normalizeMqttTelemetryTimestamp', () => {
  const receivedAt = new Date('2026-11-27T15:36:10.000Z');

  it('uses backend receive time when a live device clock is significantly behind', () => {
    const rawData = { humidityPercent: 40 };
    const result = normalizeMqttTelemetryTimestamp(
      '2026-11-27T22:27:40+07:00',
      rawData,
      receivedAt,
      false,
    );

    expect(result.measuredAt).toBe(receivedAt.toISOString());
    expect(result.adjusted).toBe(true);
    expect(result.clockSkewMs).toBe(510000);
    expect(result.rawData).toEqual({
      humidityPercent: 40,
      timestampDiagnostics: {
        reportedMeasuredAt: '2026-11-27T22:27:40+07:00',
        receivedAt: receivedAt.toISOString(),
        clockSkewMs: 510000,
        adjusted: true,
      },
    });
  });

  it('preserves a live device timestamp when it is within the allowed clock skew', () => {
    const measuredAt = '2026-11-27T15:35:40.000Z';
    const result = normalizeMqttTelemetryTimestamp(
      measuredAt,
      undefined,
      receivedAt,
      false,
    );

    expect(result.measuredAt).toBe(measuredAt);
    expect(result.rawData).toEqual({});
    expect(result.adjusted).toBe(false);
  });

  it('preserves the original timestamp of buffered telemetry', () => {
    const measuredAt = '2026-11-27T22:27:40+07:00';
    const result = normalizeMqttTelemetryTimestamp(
      measuredAt,
      undefined,
      receivedAt,
      true,
    );

    expect(result.measuredAt).toBe(measuredAt);
    expect(result.adjusted).toBe(false);
  });

  it('replaces an invalid live device timestamp with backend receive time', () => {
    const result = normalizeMqttTelemetryTimestamp(
      'not-a-date',
      undefined,
      receivedAt,
      false,
    );

    expect(result.measuredAt).toBe(receivedAt.toISOString());
    expect(result.adjusted).toBe(true);
    expect(result.clockSkewMs).toBeNull();
  });
});

describe('MqttService heartbeat offline LWT handling', () => {
  let service: MqttService;
  let deviceRepository: { findOne: jest.Mock; save: jest.Mock; update: jest.Mock };
  let eventsGateway: { broadcastDeviceStatus: jest.Mock; broadcastTelemetry: jest.Mock };
  let telemetryService: { recordTelemetry: jest.Mock };
  let alertsService: { createAlert: jest.Mock; autoResolveOpenAlerts: jest.Mock };

  beforeEach(async () => {
    deviceRepository = {
      findOne: jest.fn(),
      save: jest.fn(async (dev) => dev),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    eventsGateway = {
      broadcastDeviceStatus: jest.fn(),
      broadcastTelemetry: jest.fn(),
    };
    telemetryService = {
      recordTelemetry: jest.fn().mockResolvedValue({ id: 'reading-1' }),
    };
    alertsService = {
      createAlert: jest.fn().mockResolvedValue({}),
      autoResolveOpenAlerts: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MqttService,
        { provide: ConfigService, useValue: { get: jest.fn() } },
        { provide: TelemetryService, useValue: telemetryService },
        { provide: getRepositoryToken(Device), useValue: deviceRepository },
        { provide: getRepositoryToken(FeedingRecord), useValue: {} },
        { provide: EventsGateway, useValue: eventsGateway },
        { provide: AlertsService, useValue: alertsService },
      ],
    }).compile();

    service = module.get<MqttService>(MqttService);
  });

  it('marks device OFFLINE and raises alert immediately when heartbeat reports offline status', async () => {
    const onlineDevice = {
      id: 'dev-1',
      deviceUid: 'ESP32-01',
      name: 'Trạm cảm biến Ao 1',
      type: DeviceType.SENSOR_NODE,
      status: DeviceStatus.ONLINE,
      pondId: 'pond-1',
      pond: { id: 'pond-1', name: 'Ao 1' },
      lastSeenAt: new Date(),
    };
    deviceRepository.findOne.mockResolvedValueOnce(onlineDevice);

    await (service as any).processHeartbeatMessage('shrimpmate/devices/ESP32-01/heartbeat', {
      status: 'offline',
      timestamp: new Date().toISOString(),
    });

    expect(onlineDevice.status).toBe(DeviceStatus.OFFLINE);
    expect(deviceRepository.save).toHaveBeenCalledWith(onlineDevice);
    expect(eventsGateway.broadcastDeviceStatus).toHaveBeenCalledWith(
      'dev-1',
      expect.objectContaining({ status: DeviceStatus.OFFLINE }),
    );
    expect(alertsService.createAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        pondId: 'pond-1',
        deviceId: 'dev-1',
        type: 'DEVICE_OFFLINE',
        severity: AlertSeverity.WARNING,
      }),
    );
  });

  it('does not create duplicate alert when device is already OFFLINE', async () => {
    const offlineDevice = {
      id: 'dev-1',
      deviceUid: 'ESP32-01',
      name: 'Trạm cảm biến Ao 1',
      type: DeviceType.SENSOR_NODE,
      status: DeviceStatus.OFFLINE,
      pondId: 'pond-1',
      pond: { id: 'pond-1', name: 'Ao 1' },
      lastSeenAt: new Date(),
    };
    deviceRepository.findOne.mockResolvedValueOnce(offlineDevice);

    await (service as any).processHeartbeatMessage('shrimpmate/devices/ESP32-01/heartbeat', {
      deviceUid: 'ESP32-01',
      status: 'offline',
      timestamp: new Date().toISOString(),
    });

    expect(alertsService.createAlert).not.toHaveBeenCalled();
  });

  it('auto-resolves DEVICE_OFFLINE alert when an offline device comes back online', async () => {
    const offlineDevice = {
      id: 'dev-1',
      deviceUid: 'ESP32-01',
      name: 'Trạm cảm biến Ao 1',
      type: DeviceType.SENSOR_NODE,
      status: DeviceStatus.OFFLINE,
      pondId: 'pond-1',
      pond: { id: 'pond-1', name: 'Ao 1' },
      lastSeenAt: new Date(),
    };
    deviceRepository.findOne.mockResolvedValueOnce(offlineDevice);

    await (service as any).processHeartbeatMessage('shrimpmate/devices/ESP32-01/heartbeat', {
      deviceUid: 'ESP32-01',
      status: 'online',
      timestamp: new Date().toISOString(),
    });

    expect(offlineDevice.status).toBe(DeviceStatus.ONLINE);
    expect(alertsService.autoResolveOpenAlerts).toHaveBeenCalledWith('pond-1', ['DEVICE_OFFLINE'], {
      deviceId: 'dev-1',
    });
  });

  it('delegates telemetry recording with deviceUid without emitting a duplicate WebSocket telemetry event', async () => {
    deviceRepository.findOne.mockResolvedValueOnce({
      id: 'dev-1',
      deviceUid: 'ESP32-01',
      pondId: 'pond-1',
      status: DeviceStatus.ONLINE,
      lastSeenAt: new Date(),
    });

    await (service as any).processTelemetryMessage('shrimpmate/telemetry/ESP32-01', {
      temperatureC: 29.5,
      ph: 7.8,
      dissolvedOxygenMgL: 5.5,
    });

    expect(deviceRepository.update).toHaveBeenCalledWith(
      'dev-1',
      expect.objectContaining({ status: DeviceStatus.ONLINE }),
    );
    expect(deviceRepository.save).not.toHaveBeenCalled();
    expect(telemetryService.recordTelemetry).toHaveBeenCalledWith(
      'pond-1',
      expect.objectContaining({ deviceId: 'dev-1', temperatureC: 29.5 }),
      undefined,
      { deviceUid: 'ESP32-01', skipDeviceHeartbeat: true, skipThresholdCheck: false },
    );
    expect(eventsGateway.broadcastTelemetry).not.toHaveBeenCalled();
  });

  it('preserves MAINTENANCE status and skips threshold checks for telemetry from maintenance devices', async () => {
    const maintDevice = {
      id: 'dev-maint-1',
      deviceUid: 'ESP32-MAINT',
      pondId: 'pond-1',
      status: DeviceStatus.MAINTENANCE,
      lastSeenAt: new Date(),
    };
    deviceRepository.findOne.mockResolvedValueOnce(maintDevice);

    await (service as any).processTelemetryMessage('shrimpmate/telemetry/ESP32-MAINT', {
      dissolvedOxygenMgL: 2.1,
    });

    expect(maintDevice.status).toBe(DeviceStatus.MAINTENANCE);
    expect(deviceRepository.update).toHaveBeenCalledWith(
      'dev-maint-1',
      expect.objectContaining({ lastSeenAt: expect.any(Date) }),
    );
    expect(deviceRepository.update).not.toHaveBeenCalledWith(
      'dev-maint-1',
      expect.objectContaining({ status: DeviceStatus.ONLINE }),
    );
    expect(telemetryService.recordTelemetry).toHaveBeenCalledWith(
      'pond-1',
      expect.objectContaining({ deviceId: 'dev-maint-1', dissolvedOxygenMgL: 2.1 }),
      undefined,
      { deviceUid: 'ESP32-MAINT', skipDeviceHeartbeat: true, skipThresholdCheck: true },
    );
  });

  it('publishes application-level telemetry ACK (stored / duplicate) when messageId is present', async () => {
    const publishMock = jest.fn((_topic, _msg, _opts, cb) => cb?.(null));
    (service as any).client = { publish: publishMock };
    (service as any).isConnected = true;

    deviceRepository.findOne.mockResolvedValue({
      id: 'dev-1',
      deviceUid: 'ESP32-01',
      pondId: 'pond-1',
      status: DeviceStatus.ONLINE,
      lastSeenAt: new Date(),
    });
    (telemetryService.recordTelemetry as jest.Mock)
      .mockResolvedValueOnce({ id: 'reading-1', duplicate: false, ingestStatus: 'stored' })
      .mockResolvedValueOnce({ id: 'reading-1', duplicate: true, ingestStatus: 'duplicate' });

    await (service as any).processTelemetryMessage('shrimpmate/telemetry/ESP32-01', {
      messageId: 'msg-101',
      temperatureC: 29.5,
      isBuffered: true,
    });
    await (service as any).processTelemetryMessage('shrimpmate/telemetry/ESP32-01', {
      messageId: 'msg-101',
      temperatureC: 29.5,
      isBuffered: true,
    });

    expect(publishMock).toHaveBeenCalledTimes(2);
    expect(publishMock).toHaveBeenNthCalledWith(
      1,
      'shrimpmate/devices/ESP32-01/telemetry/ack',
      expect.stringContaining('"status":"stored"'),
      { qos: 1 },
      expect.any(Function),
    );
    expect(publishMock).toHaveBeenNthCalledWith(
      2,
      'shrimpmate/devices/ESP32-01/telemetry/ack',
      expect.stringContaining('"status":"duplicate"'),
      { qos: 1 },
      expect.any(Function),
    );
  });
});
