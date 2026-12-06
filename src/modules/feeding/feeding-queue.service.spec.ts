import { ConfigService } from '@nestjs/config';
import { FeedingQueueService } from './feeding-queue.service';
import type { FeedingWorkerService } from './feeding-worker.service';

describe('FeedingQueueService', () => {
  let service: FeedingQueueService;
  let workerService: { processFeedingJob: jest.Mock; handleJobFailure: jest.Mock };

  beforeEach(() => {
    workerService = {
      processFeedingJob: jest.fn().mockResolvedValue({ success: true, status: 'RUNNING', message: 'ok' }),
      handleJobFailure: jest.fn().mockResolvedValue(undefined),
    };
    const configService = {
      get: jest.fn((_k: string, def?: unknown) => def),
    } as unknown as ConfigService;

    service = new FeedingQueueService(configService, workerService as unknown as FeedingWorkerService);
  });

  afterEach(async () => {
    await service.onModuleDestroy();
  });

  it('enforces idempotency in-memory and prunes expired executedJobIds entries', async () => {
    const jobData = {
      scheduleId: 'sched-1',
      pondId: 'pond-1',
      scheduleName: 'Cữ sáng',
      scheduledTime: '07:30',
      dateKey: '2026-12-07',
    };

    expect(await service.enqueueFeedingJob(jobData)).toBe(true);
    expect(await service.enqueueFeedingJob(jobData)).toBe(false);

    // Simulate TTL expiry (> 48h)
    const jobId = service.generateJobId('pond-1', 'sched-1', '2026-12-07', '07:30');
    const map = (service as unknown as { executedJobIds: Map<string, number> }).executedJobIds;
    map.set(jobId, Date.now() - 1000);

    expect(await service.enqueueFeedingJob(jobData)).toBe(true);
  });

  it('disconnects both queue and worker Redis clients and clears retry timers on destroy', async () => {
    const workerClose = jest.fn().mockResolvedValue(undefined);
    const queueClose = jest.fn().mockResolvedValue(undefined);
    const workerRedisDisconnect = jest.fn();
    const queueRedisDisconnect = jest.fn();

    const internal = service as unknown as {
      feedingWorker: { close: jest.Mock } | null;
      feedingQueue: { close: jest.Mock } | null;
      workerRedisClient: { disconnect: jest.Mock } | null;
      redisClient: { disconnect: jest.Mock } | null;
      pendingRetryTimers: Set<ReturnType<typeof setTimeout>>;
    };
    internal.feedingWorker = { close: workerClose };
    internal.feedingQueue = { close: queueClose };
    internal.workerRedisClient = { disconnect: workerRedisDisconnect };
    internal.redisClient = { disconnect: queueRedisDisconnect };
    const timer = setTimeout(() => undefined, 60_000);
    internal.pendingRetryTimers.add(timer);

    await service.onModuleDestroy();

    expect(workerClose).toHaveBeenCalledTimes(1);
    expect(queueClose).toHaveBeenCalledTimes(1);
    expect(workerRedisDisconnect).toHaveBeenCalledTimes(1);
    expect(queueRedisDisconnect).toHaveBeenCalledTimes(1);
    expect(internal.pendingRetryTimers.size).toBe(0);
  });
});
