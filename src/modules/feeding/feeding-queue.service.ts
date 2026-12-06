import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker, Job } from 'bullmq';
import Redis from 'ioredis';
import type { FeedingJobData } from './feeding-queue.types';
import { FeedingWorkerService } from './feeding-worker.service';

const FEEDING_QUEUE_NAME = 'feeding-queue';
const DISPATCH_SCHEDULED_FEEDING = 'DISPATCH_SCHEDULED_FEEDING';
const EXECUTED_JOB_TTL_MS = 48 * 60 * 60 * 1000;
const EXECUTED_JOB_MAX_ENTRIES = 5000;

@Injectable()
export class FeedingQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FeedingQueueService.name);

  private redisClient: Redis | null = null;
  private workerRedisClient: Redis | null = null;
  private feedingQueue: Queue | null = null;
  private feedingWorker: Worker | null = null;
  private isRedisAvailable = false;

  // Bộ nhớ đệm chống chạy trùng lặp có TTL (tự dọn các job ngày cũ tránh rò rỉ RAM)
  private readonly executedJobIds = new Map<string, number>();
  private readonly pendingRetryTimers = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    private readonly configService: ConfigService,
    private readonly workerService: FeedingWorkerService,
  ) {}

  async onModuleInit() {
    await this.initializeRedisAndBullMQ();
  }

  async onModuleDestroy() {
    for (const timer of this.pendingRetryTimers) {
      clearTimeout(timer);
    }
    this.pendingRetryTimers.clear();

    if (this.feedingWorker) {
      await this.feedingWorker.close();
      this.feedingWorker = null;
    }
    if (this.feedingQueue) {
      await this.feedingQueue.close();
      this.feedingQueue = null;
    }
    if (this.workerRedisClient) {
      this.workerRedisClient.disconnect();
      this.workerRedisClient = null;
    }
    if (this.redisClient) {
      this.redisClient.disconnect();
      this.redisClient = null;
    }
  }

  /**
   * Khởi tạo kết nối Redis và thiết lập BullMQ Queue + Worker (có cơ chế chịu lỗi nếu Redis offline)
   */
  private async initializeRedisAndBullMQ() {
    const host = this.configService.get<string>('redis.host', 'localhost');
    const port = this.configService.get<number>('redis.port', 6379);

    try {
      this.redisClient = new Redis({
        host,
        port,
        maxRetriesPerRequest: null,
        enableOfflineQueue: false,
        lazyConnect: true,
        connectTimeout: 3000,
      });

      this.redisClient.on('error', (err) => {
        if (this.isRedisAvailable) {
          this.logger.warn(`[BullMQ] Mất kết nối Redis Queue: ${err.message}`);
        }
        this.isRedisAvailable = false;
      });
      this.redisClient.on('ready', () => {
        this.isRedisAvailable = true;
      });

      await this.redisClient.connect();
      this.isRedisAvailable = true;
      this.logger.log(`[BullMQ] Kết nối Redis thành công tại ${host}:${port}. Đang khởi tạo hàng đợi '${FEEDING_QUEUE_NAME}'...`);

      // 1. Tạo hàng đợi BullMQ
      this.feedingQueue = new Queue(FEEDING_QUEUE_NAME, {
        connection: this.redisClient,
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 15000, // Thử lại sau 15s, 30s
          },
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 500 },
        },
      });

      // 2. Tạo kết nối Redis riêng cho Worker (có quản lý vòng đời & bắt lỗi để tránh leak/crash)
      this.workerRedisClient = new Redis({
        host,
        port,
        maxRetriesPerRequest: null,
        enableOfflineQueue: false,
        lazyConnect: false,
      });
      this.workerRedisClient.on('error', (err) => {
        this.logger.warn(`[BullMQ] Lỗi kết nối Redis Worker: ${err.message}`);
      });

      // 3. Tạo Worker xử lý Job
      this.feedingWorker = new Worker(
        FEEDING_QUEUE_NAME,
        async (job: Job<FeedingJobData>) => {
          return await this.workerService.processFeedingJob(
            { ...job.data, retryAttempt: job.attemptsMade + 1 },
            job.id || job.name,
          );
        },
        {
          connection: this.workerRedisClient,
          concurrency: 5,
        },
      );

      this.feedingWorker.on('failed', async (job, err) => {
        if (job) {
          const maxAttempts = job.opts.attempts || 3;
          if (job.attemptsMade >= maxAttempts) {
            await this.workerService.handleJobFailure(job.data, err);
          }
        }
      });

      this.logger.log(`[BullMQ] Hàng đợi '${FEEDING_QUEUE_NAME}' và Worker đã sẵn sàng hoạt động!`);
    } catch (err: any) {
      this.isRedisAvailable = false;
      this.logger.warn(
        `[BullMQ] Không thể kết nối Redis (${host}:${port}): ${err.message}. Tự động kích hoạt cơ chế In-Memory Idempotent Job Dispatcher (chống crash).`,
      );
      if (this.workerRedisClient) {
        this.workerRedisClient.disconnect();
        this.workerRedisClient = null;
      }
      if (this.redisClient) {
        this.redisClient.disconnect();
        this.redisClient = null;
      }
    }
  }

  /**
   * Tạo Idempotent Job ID chuẩn: feed-{pondId}-{scheduleId}-{YYYYMMDD-HHmm}
   */
  generateJobId(pondId: string, scheduleId: string, dateKey: string, timeKey: string): string {
    const cleanTime = timeKey.replace(':', '');
    return `feed-${pondId}-${scheduleId}-${dateKey}-${cleanTime}`;
  }

  /**
   * Đẩy cữ ăn vào hàng đợi (Queue) đảm bảo tính Idempotency và Retry
   */
  async enqueueFeedingJob(jobData: FeedingJobData): Promise<boolean> {
    const { pondId, scheduleId, dateKey, scheduledTime } = jobData;
    const jobId = this.generateJobId(pondId, scheduleId, dateKey, scheduledTime);
    const now = Date.now();
    this.pruneExpiredExecutedJobs(now);

    // 1. Kiểm tra tính Idempotency: Không bao giờ thực thi lặp 2 lần cho cùng một cữ ăn
    const existingExpiry = this.executedJobIds.get(jobId);
    if (existingExpiry && existingExpiry > now) {
      this.logger.debug(`[FeedingQueue] Bỏ qua Job [${jobId}] vì đã được kích hoạt hôm nay (Idempotent).`);
      return false;
    }

    // NẾU CÓ REDIS: DÙNG BULLMQ
    if (this.isRedisAvailable && this.feedingQueue) {
      try {
        const existingJob = await this.feedingQueue.getJob(jobId);
        if (existingJob) {
          this.logger.debug(`[BullMQ] Job [${jobId}] đã tồn tại trong hàng đợi Redis, bỏ qua.`);
          return false;
        }

        await this.feedingQueue.add(DISPATCH_SCHEDULED_FEEDING, jobData, {
          jobId,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 15000,
          },
        });

        this.rememberExecutedJob(jobId, now);
        this.logger.log(`[BullMQ] Đã đẩy Job [${jobId}] vào hàng đợi feeding-queue thành công.`);
        return true;
      } catch (err: any) {
        this.logger.warn(`[BullMQ] Lỗi khi đẩy vào Redis: ${err.message}. Chuyển sang In-Memory Dispatcher.`);
      }
    }

    // NẾU KHÔNG CÓ REDIS (HOẶC GẶP SỰ CỐ): DÙNG IN-MEMORY IDEMPOTENT RUNNER CÓ RETRY POLICY
    this.rememberExecutedJob(jobId, now);
    this.executeInMemoryWithRetry(jobData, jobId);
    return true;
  }

  private rememberExecutedJob(jobId: string, now: number) {
    this.executedJobIds.set(jobId, now + EXECUTED_JOB_TTL_MS);
    if (this.executedJobIds.size > EXECUTED_JOB_MAX_ENTRIES) {
      const oldestKey = this.executedJobIds.keys().next().value;
      if (oldestKey) {
        this.executedJobIds.delete(oldestKey);
      }
    }
  }

  private pruneExpiredExecutedJobs(now: number) {
    for (const [id, expiresAt] of this.executedJobIds.entries()) {
      if (expiresAt <= now) {
        this.executedJobIds.delete(id);
      }
    }
  }

  /**
   * Thực thi In-Memory với Retry Policy 3 lần (Backoff 15s, 30s) khi Redis offline
   */
  private executeInMemoryWithRetry(jobData: FeedingJobData, jobId: string) {
    const maxAttempts = 3;
    const executeAttempt = async (attempt: number) => {
      try {
        await this.workerService.processFeedingJob({ ...jobData, retryAttempt: attempt }, jobId);
      } catch (err: any) {
        if (attempt < maxAttempts) {
          const delayMs = attempt * 15000;
          this.logger.warn(
            `[FeedingQueue-InMemory] Thử lại Job [${jobId}] lần ${attempt + 1}/${maxAttempts} sau ${delayMs / 1000}s...`,
          );
          const timer = setTimeout(() => {
            this.pendingRetryTimers.delete(timer);
            void executeAttempt(attempt + 1);
          }, delayMs);
          this.pendingRetryTimers.add(timer);
        } else {
          await this.workerService.handleJobFailure(jobData, err);
        }
      }
    };

    // Bắt đầu thực thi lần 1
    void executeAttempt(1);
  }
}

