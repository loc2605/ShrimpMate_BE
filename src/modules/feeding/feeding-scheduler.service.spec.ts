import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FeedingRecord } from '../../database/entities/feeding-record.entity';
import { FeedingSchedule } from '../../database/entities/feeding-schedule.entity';
import { AlertSeverity, FeedingStatus } from '../../database/entities/enums';
import { AlertsService } from '../alerts/alerts.service';
import { EventsGateway } from '../events/events.gateway';
import { FeedingQueueService } from './feeding-queue.service';
import { FeedingSchedulerService } from './feeding-scheduler.service';

describe('FeedingSchedulerService', () => {
  let service: FeedingSchedulerService;
  let scheduleRepository: { find: jest.Mock; findOne: jest.Mock };
  let recordRepository: { find: jest.Mock; save: jest.Mock };
  let queueService: { enqueueFeedingJob: jest.Mock };
  let eventsGateway: { broadcastFeederStatus: jest.Mock };
  let alertsService: { createAlert: jest.Mock };

  beforeEach(async () => {
    delete process.env.FEEDING_RUNNING_TIMEOUT_MINUTES;

    scheduleRepository = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
    };
    recordRepository = {
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn(async (entity) => entity),
    };
    queueService = { enqueueFeedingJob: jest.fn().mockResolvedValue(true) };
    eventsGateway = { broadcastFeederStatus: jest.fn() };
    alertsService = { createAlert: jest.fn().mockResolvedValue({}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FeedingSchedulerService,
        { provide: getRepositoryToken(FeedingSchedule), useValue: scheduleRepository },
        { provide: getRepositoryToken(FeedingRecord), useValue: recordRepository },
        { provide: FeedingQueueService, useValue: queueService },
        { provide: EventsGateway, useValue: eventsGateway },
        { provide: AlertsService, useValue: alertsService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
          },
        },
      ],
    }).compile();

    service = module.get<FeedingSchedulerService>(FeedingSchedulerService);
  });

  it('auto-fails stale RUNNING feeding records older than timeout, broadcasts status, and raises CRITICAL alert', async () => {
    const staleRecord = {
      id: 'rec-stale-1',
      pondId: 'pond-1',
      deviceId: 'dev-1',
      status: FeedingStatus.RUNNING,
      actualAmountKg: null,
      startedAt: new Date(Date.now() - 45 * 60 * 1000),
      finishedAt: null,
      stoppedReason: null,
      pond: { id: 'pond-1', name: 'Ao 1' },
      device: { id: 'dev-1', name: 'Feeder 1', deviceUid: 'FEEDER-01' },
    };
    recordRepository.find.mockResolvedValueOnce([staleRecord]);

    const closedCount = await service.handleStaleRunningFeedings();

    expect(closedCount).toBe(1);
    expect(staleRecord.status).toBe(FeedingStatus.FAILED);
    expect(staleRecord.finishedAt).toBeInstanceOf(Date);
    expect(staleRecord.stoppedReason).toContain('30 phút');
    expect(recordRepository.save).toHaveBeenCalledWith(staleRecord);
    expect(eventsGateway.broadcastFeederStatus).toHaveBeenCalledWith(
      'pond-1',
      expect.objectContaining({ recordId: 'rec-stale-1', status: FeedingStatus.FAILED }),
    );
    expect(alertsService.createAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        pondId: 'pond-1',
        deviceId: 'dev-1',
        type: 'DEVICE_ERROR',
        severity: AlertSeverity.CRITICAL,
      }),
    );
  });

  it('matches feeding schedules using Vietnam time (UTC+7)', async () => {
    // 2026-12-07T00:30:00.000Z === 2026-12-07 07:30+07:00 (Monday = 1)
    jest.useFakeTimers().setSystemTime(new Date('2026-12-07T00:30:00.000Z'));

    scheduleRepository.find.mockResolvedValueOnce([
      {
        id: 'sched-1',
        pondId: 'pond-1',
        name: 'Ao 1 - Cữ sáng (07:30)',
        timeOfDay: '07:30:00',
        daysOfWeek: [1, 2, 3, 4, 5],
        feedAmountKg: '5.0',
        spreadRateKgPerMinute: '1.5',
        isEnabled: true,
      },
    ]);

    try {
      await service.handleScheduledFeeding();
    } finally {
      jest.useRealTimers();
    }

    expect(queueService.enqueueFeedingJob).toHaveBeenCalledWith(
      expect.objectContaining({
        scheduleId: 'sched-1',
        pondId: 'pond-1',
        scheduledTime: '07:30',
        dateKey: '2026-12-07',
      }),
    );
  });
});
