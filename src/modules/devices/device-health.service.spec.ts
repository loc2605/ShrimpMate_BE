import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Device } from '../../database/entities/device.entity';
import { AlertSeverity, DeviceStatus, DeviceType } from '../../database/entities/enums';
import { AlertsService } from '../alerts/alerts.service';
import { EventsGateway } from '../events/events.gateway';
import { DeviceHealthService } from './device-health.service';

describe('DeviceHealthService', () => {
  let service: DeviceHealthService;
  let deviceRepository: { createQueryBuilder: jest.Mock; save: jest.Mock };
  let queryBuilder: {
    leftJoinAndSelect: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    getMany: jest.Mock;
  };
  let eventsGateway: { broadcastDeviceStatus: jest.Mock };
  let alertsService: { createAlert: jest.Mock };

  beforeEach(async () => {
    delete process.env.DEVICE_STALE_TIMEOUT_SECONDS;
    delete process.env.DEVICE_STALE_TIMEOUT_MINUTES;

    queryBuilder = {
      leftJoinAndSelect: jest.fn(),
      where: jest.fn(),
      andWhere: jest.fn(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    queryBuilder.leftJoinAndSelect.mockReturnValue(queryBuilder);
    queryBuilder.where.mockReturnValue(queryBuilder);
    queryBuilder.andWhere.mockReturnValue(queryBuilder);

    deviceRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      save: jest.fn(async (dev) => dev),
    };
    eventsGateway = { broadcastDeviceStatus: jest.fn() };
    alertsService = { createAlert: jest.fn().mockResolvedValue({}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeviceHealthService,
        { provide: getRepositoryToken(Device), useValue: deviceRepository },
        { provide: EventsGateway, useValue: eventsGateway },
        { provide: AlertsService, useValue: alertsService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: unknown) =>
              key === 'device.staleTimeoutSeconds' ? 30 : defaultValue,
            ),
          },
        },
      ],
    }).compile();

    service = module.get<DeviceHealthService>(DeviceHealthService);
  });

  it('marks stale devices offline after 30s default and creates DEVICE_OFFLINE alert', async () => {
    const staleDevice = {
      id: 'dev-1',
      deviceUid: 'ESP32-01',
      name: 'Cảm biến Ao 1',
      type: DeviceType.SENSOR_NODE,
      status: DeviceStatus.ONLINE,
      pondId: 'pond-1',
      pond: { id: 'pond-1', name: 'Ao 1' },
      lastSeenAt: new Date(Date.now() - 35_000),
    };
    queryBuilder.getMany.mockResolvedValueOnce([staleDevice]);

    await service.handleDeviceHeartbeatCheck();

    expect(staleDevice.status).toBe(DeviceStatus.OFFLINE);
    expect(deviceRepository.save).toHaveBeenCalledWith(staleDevice);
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
});
