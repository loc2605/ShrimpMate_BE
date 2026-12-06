import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CropSeason } from '../../database/entities/crop-season.entity';
import { Device } from '../../database/entities/device.entity';
import { FeedingRecord } from '../../database/entities/feeding-record.entity';
import { FeedingSchedule } from '../../database/entities/feeding-schedule.entity';
import { Pond } from '../../database/entities/pond.entity';
import { FeedingStatus } from '../../database/entities/enums';
import { PondAccessService } from '../../common/guards/pond-access.service';
import { MqttService } from '../../mqtt/mqtt.service';
import { AiIntegrationService } from '../ai-integration/ai-integration.service';
import { AlertsService } from '../alerts/alerts.service';
import { EventsGateway } from '../events/events.gateway';
import { SafetyRuleEngineService } from '../safety-rule/safety-rule-engine.service';
import { FeedingService } from './feeding.service';

describe('FeedingService', () => {
  let service: FeedingService;
  let recordRepository: { find: jest.Mock; findOne: jest.Mock };
  let deviceRepository: { findOne: jest.Mock };

  beforeEach(async () => {
    recordRepository = {
      find: jest.fn(),
      findOne: jest.fn().mockResolvedValue(null),
    };
    deviceRepository = {
      findOne: jest.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FeedingService,
        { provide: getRepositoryToken(FeedingSchedule), useValue: { find: jest.fn().mockResolvedValue([]) } },
        { provide: getRepositoryToken(FeedingRecord), useValue: recordRepository },
        { provide: getRepositoryToken(Pond), useValue: { findOne: jest.fn().mockResolvedValue({ id: 'pond-1' }) } },
        { provide: getRepositoryToken(Device), useValue: deviceRepository },
        {
          provide: getRepositoryToken(CropSeason),
          useValue: {
            findOne: jest.fn().mockResolvedValue({
              id: 'season-1',
              pondId: 'pond-1',
              stockingDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
              initialAverageWeightG: 1,
              initialCount: 100000,
              estimatedSurvivalRate: 85,
            }),
          },
        },
        { provide: PondAccessService, useValue: { ensureCanAccess: jest.fn() } },
        { provide: SafetyRuleEngineService, useValue: {} },
        { provide: MqttService, useValue: {} },
        { provide: AlertsService, useValue: {} },
        { provide: AiIntegrationService, useValue: {} },
        { provide: EventsGateway, useValue: {} },
      ],
    }).compile();

    service = module.get<FeedingService>(FeedingService);
  });

  it('includes partially dispensed STOPPED records in totalFedTodayKg', async () => {
    const now = new Date();
    recordRepository.find.mockResolvedValueOnce([
      { status: FeedingStatus.COMPLETED, actualAmountKg: 2.0, startedAt: now },
      { status: FeedingStatus.STOPPED, actualAmountKg: 0.3, startedAt: now },
      { status: FeedingStatus.STOPPED, actualAmountKg: 0, startedAt: now },
      { status: FeedingStatus.FAILED, actualAmountKg: null, startedAt: now },
    ]);

    const result = await service.getFeedingRecommendation('pond-1');

    expect(result.feedLimits.totalFedTodayKg).toBe(2.3);
  });

  it('rejects creating a new feeding record while another session is already RUNNING', async () => {
    deviceRepository.findOne.mockResolvedValueOnce({
      id: 'feeder-1',
      pondId: 'pond-1',
      deviceUid: 'FEEDER-01',
    });
    recordRepository.findOne.mockResolvedValueOnce({
      id: 'rec-running-1',
      pondId: 'pond-1',
      deviceId: 'feeder-1',
      status: FeedingStatus.RUNNING,
    });

    await expect(
      service.createRecord('pond-1', {
        requestedAmountKg: 5,
      } as any),
    ).rejects.toThrow(ConflictException);
  });

  it('bounds findRecordsByPond with default take=200 and clamps max limit to 500', async () => {
    recordRepository.find.mockResolvedValue([]);

    await service.findRecordsByPond('pond-1');
    expect(recordRepository.find).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { pondId: 'pond-1' }, take: 200, skip: 0 }),
    );

    await service.findRecordsByPond('pond-1', undefined, { limit: 9999, offset: 25 });
    expect(recordRepository.find).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { pondId: 'pond-1' }, take: 500, skip: 25 }),
    );
  });
});
