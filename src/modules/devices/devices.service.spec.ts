import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Device } from '../../database/entities/device.entity';
import { FeedingRecord } from '../../database/entities/feeding-record.entity';
import { Pond } from '../../database/entities/pond.entity';
import {
  AlertSeverity,
  DeviceMode,
  DeviceStatus,
  DeviceType,
  FeedingStatus,
} from '../../database/entities/enums';
import { PondAccessService } from '../../common/guards/pond-access.service';
import { MqttService } from '../../mqtt/mqtt.service';
import { AlertsService } from '../alerts/alerts.service';
import { EventsGateway } from '../events/events.gateway';
import { DevicesService } from './devices.service';

describe('DevicesService', () => {
  let service: DevicesService;
  let deviceRepository: any;
  let pondRepository: any;
  let pondAccessService: any;
  let mqttService: any;
  let feedingRecordRepository: any;
  let eventsGateway: any;
  let alertsService: any;

  beforeEach(async () => {
    deviceRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn(),
      save: jest.fn((entity) => Promise.resolve(entity)),
      remove: jest.fn(),
    };

    pondRepository = {
      findOne: jest.fn(),
    };

    pondAccessService = {
      ensureCanAccess: jest.fn(),
      findAssignedPondIds: jest.fn(),
    };

    mqttService = {
      getIsConnected: jest.fn().mockReturnValue(true),
      publishFeederCommand: jest.fn().mockResolvedValue(true),
    };

    feedingRecordRepository = {
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn((entity: any) => Promise.resolve(entity)),
    };

    eventsGateway = {
      broadcastFeederStatus: jest.fn(),
      broadcastDeviceStatus: jest.fn(),
    };

    alertsService = {
      createAlert: jest.fn().mockResolvedValue({}),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DevicesService,
        {
          provide: getRepositoryToken(Device),
          useValue: deviceRepository,
        },
        {
          provide: getRepositoryToken(Pond),
          useValue: pondRepository,
        },
        {
          provide: PondAccessService,
          useValue: pondAccessService,
        },
        {
          provide: MqttService,
          useValue: mqttService,
        },
        {
          provide: getRepositoryToken(FeedingRecord),
          useValue: feedingRecordRepository,
        },
        {
          provide: EventsGateway,
          useValue: eventsGateway,
        },
        {
          provide: AlertsService,
          useValue: alertsService,
        },
      ],
    }).compile();

    service = module.get<DevicesService>(DevicesService);
  });

  it('should reject duplicate device_uid when creating a device', async () => {
    deviceRepository.findOne.mockResolvedValue({ id: 'existing-device-id' });

    await expect(
      service.createDevice({
        deviceUid: 'DEVICE-001',
        name: 'Feeder A',
        type: DeviceType.FEEDER,
        status: DeviceStatus.OFFLINE,
        mode: DeviceMode.MANUAL,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should check pond access when creating a device with pondId', async () => {
    deviceRepository.findOne.mockResolvedValue(null);
    pondRepository.findOne.mockResolvedValue({ id: 'pond-1' });
    deviceRepository.create.mockImplementation((dto: any) => dto);
    deviceRepository.save.mockImplementation((dto: any) => Promise.resolve({ id: 'new-dev', ...dto }));

    const mockUser = { id: 'mgr-1' } as any;
    const result = await service.createDevice(
      {
        deviceUid: 'DEV-NEW-01',
        name: 'Feeder New',
        type: DeviceType.FEEDER,
        pondId: 'pond-1',
      },
      mockUser,
    );

    expect(pondAccessService.ensureCanAccess).toHaveBeenCalledWith(mockUser, 'pond-1');
    expect(result).toHaveProperty('pondId', 'pond-1');
  });

  it('should throw NotFoundException when device does not exist', async () => {
    deviceRepository.findOne.mockResolvedValue(null);

    await expect(service.findDeviceById('missing-id')).rejects.toThrow(NotFoundException);
  });

  it('should trigger emergencyStop, stop running feeding records, raise EMERGENCY_STOP alert, and publish STOP via MQTT', async () => {
    const mockFeeder = {
      id: 'dev-1',
      deviceUid: 'FEEDER-01',
      name: 'Feeder 1',
      type: DeviceType.FEEDER,
      status: DeviceStatus.ONLINE,
      mode: DeviceMode.AUTOMATIC,
      pondId: 'pond-1',
      pond: { id: 'pond-1', name: 'Ao 1' },
    };
    const runningRecord = {
      id: 'rec-running-1',
      pondId: 'pond-1',
      deviceId: 'dev-1',
      status: FeedingStatus.RUNNING,
      actualAmountKg: 1.2,
      finishedAt: null,
      stoppedReason: null,
    };
    deviceRepository.findOne.mockResolvedValue(mockFeeder);
    feedingRecordRepository.find.mockResolvedValueOnce([runningRecord]);

    const result = await service.emergencyStop('dev-1', { id: 'user-1' } as any);

    expect(result.mode).toBe(DeviceMode.EMERGENCY_STOP);
    expect(runningRecord.status).toBe(FeedingStatus.STOPPED);
    expect(runningRecord.finishedAt).toBeInstanceOf(Date);
    expect(feedingRecordRepository.save).toHaveBeenCalledWith(runningRecord);
    expect(eventsGateway.broadcastFeederStatus).toHaveBeenCalledWith(
      'pond-1',
      expect.objectContaining({ recordId: 'rec-running-1', status: FeedingStatus.STOPPED }),
    );
    expect(alertsService.createAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        pondId: 'pond-1',
        deviceId: 'dev-1',
        type: 'EMERGENCY_STOP',
        severity: AlertSeverity.CRITICAL,
      }),
    );
    expect(mqttService.publishFeederCommand).toHaveBeenCalledWith(
      'FEEDER-01',
      expect.objectContaining({ command: 'STOP' }),
    );
  });

  it('should throw ServiceUnavailableException on emergencyStop when MQTT is disconnected', async () => {
    const mockFeeder = {
      id: 'dev-1',
      deviceUid: 'FEEDER-01',
      type: DeviceType.FEEDER,
      mode: DeviceMode.AUTOMATIC,
    };
    deviceRepository.findOne.mockResolvedValue(mockFeeder);
    mqttService.getIsConnected.mockReturnValue(false);

    await expect(service.emergencyStop('dev-1')).rejects.toThrow(ServiceUnavailableException);
  });
});
