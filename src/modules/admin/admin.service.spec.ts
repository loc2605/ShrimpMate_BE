import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Alert } from '../../database/entities/alert.entity';
import { CropSeason } from '../../database/entities/crop-season.entity';
import { Device } from '../../database/entities/device.entity';
import { Farm } from '../../database/entities/farm.entity';
import { FeedingRecord } from '../../database/entities/feeding-record.entity';
import { Pond } from '../../database/entities/pond.entity';
import { User } from '../../database/entities/user.entity';
import { CropSeasonStatus, FeedingStatus } from '../../database/entities/enums';
import { AdminService } from './admin.service';

function makeAggregateQueryBuilder(result: Record<string, number | string>) {
  return {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    setParameters: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getRawOne: jest.fn().mockResolvedValue(result),
  };
}

describe('AdminService', () => {
  let service: AdminService;
  let userRepo: { createQueryBuilder: jest.Mock };
  let farmRepo: { createQueryBuilder: jest.Mock };
  let pondRepo: { createQueryBuilder: jest.Mock };
  let deviceRepo: { createQueryBuilder: jest.Mock };
  let alertRepo: { createQueryBuilder: jest.Mock; find: jest.Mock };
  let cropSeasonRepo: { find: jest.Mock };
  let feedingRecordRepo: { createQueryBuilder: jest.Mock };

  beforeEach(async () => {
    delete process.env.DEVICE_STALE_TIMEOUT_SECONDS;
    delete process.env.DEVICE_STALE_TIMEOUT_MINUTES;

    userRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(
        makeAggregateQueryBuilder({
          total: 10,
          active: 8,
          locked: 2,
          farmers: 6,
          admins: 1,
        }),
      ),
    };
    farmRepo = {
      createQueryBuilder: jest
        .fn()
        .mockReturnValue(makeAggregateQueryBuilder({ total: 3, active: 2 })),
    };
    pondRepo = {
      createQueryBuilder: jest
        .fn()
        .mockReturnValue(makeAggregateQueryBuilder({ total: 6, active: 4, maintenance: 1 })),
    };
    deviceRepo = {
      createQueryBuilder: jest
        .fn()
        .mockReturnValue(makeAggregateQueryBuilder({ total: 8, online: 6 })),
    };
    alertRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(
        makeAggregateQueryBuilder({
          total: 15,
          open: 4,
          acknowledged: 3,
          resolved: 8,
          critical: 5,
          warning: 7,
          monitoring: 3,
        }),
      ),
      find: jest.fn().mockResolvedValue([]),
    };
    cropSeasonRepo = { find: jest.fn().mockResolvedValue([]) };
    feedingRecordRepo = { createQueryBuilder: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminService,
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: getRepositoryToken(Farm), useValue: farmRepo },
        { provide: getRepositoryToken(Pond), useValue: pondRepo },
        { provide: getRepositoryToken(Device), useValue: deviceRepo },
        { provide: getRepositoryToken(Alert), useValue: alertRepo },
        { provide: getRepositoryToken(CropSeason), useValue: cropSeasonRepo },
        { provide: getRepositoryToken(FeedingRecord), useValue: feedingRecordRepo },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((_k: string, def?: unknown) => def),
          },
        },
      ],
    }).compile();

    service = module.get<AdminService>(AdminService);
  });

  it('computes overview via 5 aggregated SQL queries and aligned default stale timeout', async () => {
    const overview = await service.getOverview();

    expect(userRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(farmRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(pondRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(deviceRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(alertRepo.createQueryBuilder).toHaveBeenCalledTimes(1);

    expect(overview.users).toEqual({
      total: 10,
      active: 8,
      locked: 2,
      farmers: 6,
      admins: 1,
    });
    expect(overview.farms).toEqual({ total: 3, active: 2, inactive: 1 });
    expect(overview.ponds).toEqual({ total: 6, active: 4, maintenance: 1, inactive: 1 });
    expect(overview.devices).toEqual({ total: 8, online: 6, offline: 2, onlineRatePercent: 75 });
    expect(overview.alerts).toEqual({
      total: 15,
      open: 4,
      acknowledged: 3,
      resolved: 8,
      bySeverity: { critical: 5, warning: 7, monitoring: 3 },
    });
  });

  it('batches feeding records query in getFcrReport instead of N+1 queries and filters by season stockingDate', async () => {
    cropSeasonRepo.find.mockResolvedValueOnce([
      {
        id: 'season-1',
        name: 'Vụ 1',
        status: CropSeasonStatus.ACTIVE,
        pondId: 'pond-1',
        stockingDate: '2026-11-10',
        initialCount: 100000,
        initialAverageWeightG: 0.5,
        estimatedSurvivalRate: 85,
        pond: { name: 'Ao 1', farm: { name: 'Trại A' } },
      },
      {
        id: 'season-2',
        name: 'Vụ 2',
        status: CropSeasonStatus.COMPLETED,
        pondId: 'pond-2',
        stockingDate: '2026-11-01',
        initialCount: 100000,
        initialAverageWeightG: 0.5,
        estimatedSurvivalRate: 80,
        pond: { name: 'Ao 2', farm: { name: 'Trại A' } },
      },
    ]);

    const recordQb = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        // Before season-1 stockingDate (2026-11-10), must be ignored for season-1
        {
          id: 'rec-old',
          pondId: 'pond-1',
          status: FeedingStatus.COMPLETED,
          actualAmountKg: 99,
          requestedAmountKg: 99,
          startedAt: new Date('2026-11-05T08:00:00Z'),
        },
        {
          id: 'rec-1',
          pondId: 'pond-1',
          status: FeedingStatus.COMPLETED,
          actualAmountKg: 25,
          requestedAmountKg: 25,
          startedAt: new Date('2026-11-12T08:00:00Z'),
        },
        {
          id: 'rec-2',
          pondId: 'pond-2',
          status: FeedingStatus.COMPLETED,
          actualAmountKg: 40,
          requestedAmountKg: 40,
          startedAt: new Date('2026-11-05T08:00:00Z'),
        },
      ]),
    };
    feedingRecordRepo.createQueryBuilder.mockReturnValueOnce(recordQb);

    const report = await service.getFcrReport();

    expect(feedingRecordRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(report.seasons).toHaveLength(2);
    expect(report.seasons[0].totalFeedConsumedKg).toBe(25);
    expect(report.seasons[1].totalFeedConsumedKg).toBe(40);
    expect(report.summary.totalFeedConsumedSystemKg).toBe(65);
  });
});
