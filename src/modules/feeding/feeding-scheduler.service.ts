import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { FeedingRecord } from '../../database/entities/feeding-record.entity';
import { FeedingSchedule } from '../../database/entities/feeding-schedule.entity';
import { AlertSeverity, FeedingStatus } from '../../database/entities/enums';
import { getVietnamDateParts } from '../../common/utils/vietnam-time.util';
import { AlertsService } from '../alerts/alerts.service';
import { EventsGateway } from '../events/events.gateway';
import { FeedingQueueService } from './feeding-queue.service';

@Injectable()
export class FeedingSchedulerService {
  private readonly logger = new Logger(FeedingSchedulerService.name);

  constructor(
    @InjectRepository(FeedingSchedule)
    private readonly scheduleRepository: Repository<FeedingSchedule>,
    private readonly queueService: FeedingQueueService,
    @Optional()
    @InjectRepository(FeedingRecord)
    private readonly recordRepository?: Repository<FeedingRecord>,
    @Optional()
    private readonly eventsGateway?: EventsGateway,
    @Optional()
    private readonly alertsService?: AlertsService,
    @Optional()
    private readonly configService?: ConfigService,
  ) {}

  /**
   * Tiến trình chạy mỗi phút: Quét lịch cho ăn theo giờ Việt Nam (UTC+7) và đẩy vào hàng đợi BullMQ
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async handleScheduledFeeding() {
    const { timeHHmm: currentTimeHHmm, dayOfWeek: currentDayOfWeek, dateKey } = getVietnamDateParts();

    // 1. Tìm toàn bộ lịch cho ăn đang được kích hoạt (isEnabled = true)
    const schedules = await this.scheduleRepository.find({
      where: { isEnabled: true },
      relations: { pond: true },
    });

    if (schedules.length === 0) return;

    // 2. Lọc các lịch trùng khớp với giờ hiện tại (HH:mm) và ngày trong tuần
    const dueSchedules = schedules.filter((s) => {
      const timeMatch = s.timeOfDay.startsWith(currentTimeHHmm);
      const dayMatch = Array.isArray(s.daysOfWeek) && s.daysOfWeek.includes(currentDayOfWeek);
      return timeMatch && dayMatch;
    });

    if (dueSchedules.length === 0) return;

    this.logger.log(
      `[FeedingScheduler] Phát hiện ${dueSchedules.length} cữ ăn tự động khớp thời gian (${currentTimeHHmm}, Thứ: ${currentDayOfWeek}). Đang đẩy vào hàng đợi...`,
    );

    // 3. Đẩy từng cữ ăn vào BullMQ Queue với Idempotent Key
    for (const schedule of dueSchedules) {
      await this.queueService.enqueueFeedingJob({
        scheduleId: schedule.id,
        pondId: schedule.pondId,
        scheduleName: schedule.name,
        scheduledTime: currentTimeHHmm,
        dateKey,
        feedAmountKg: schedule.feedAmountKg ? Number(schedule.feedAmountKg) : undefined,
        spreadRateKgPerMinute: schedule.spreadRateKgPerMinute ? Number(schedule.spreadRateKgPerMinute) : undefined,
      });
    }
  }

  /**
   * Watchdog chạy mỗi phút: Tự động đóng các cữ ăn bị treo ở trạng thái RUNNING quá thời gian cho phép
   * (do thiết bị mất điện/mất mạng giữa chừng không gửi được trạng thái completed/stopped).
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async handleStaleRunningFeedings(): Promise<number> {
    if (!this.recordRepository) {
      return 0;
    }

    const timeoutMinutes = this.resolveRunningTimeoutMinutes();
    const cutoff = new Date(Date.now() - timeoutMinutes * 60 * 1000);

    const staleRecords = await this.recordRepository.find({
      where: {
        status: FeedingStatus.RUNNING,
        startedAt: LessThan(cutoff),
      },
      relations: { device: true, pond: true },
    });

    if (staleRecords.length === 0) {
      return 0;
    }

    const now = new Date();
    for (const record of staleRecords) {
      const reason = `Cữ ăn bị treo quá ${timeoutMinutes} phút không nhận được phản hồi hoàn tất từ thiết bị (tự động đóng để chống kẹt máy).`;
      record.status = FeedingStatus.FAILED;
      record.finishedAt = now;
      record.stoppedReason = reason;
      await this.recordRepository.save(record);

      this.eventsGateway?.broadcastFeederStatus(record.pondId, {
        recordId: record.id,
        status: record.status,
        actualAmountKg: record.actualAmountKg,
        stoppedReason: record.stoppedReason,
        finishedAt: record.finishedAt,
      });

      if (this.alertsService) {
        const pondLabel = record.pond?.name || record.pondId;
        const deviceLabel = record.device
          ? `[${record.device.name}] (${record.device.deviceUid})`
          : 'máy cho ăn';
        await this.alertsService.createAlert({
          pondId: record.pondId,
          deviceId: record.deviceId ?? undefined,
          type: 'DEVICE_ERROR',
          severity: AlertSeverity.CRITICAL,
          message: `Cữ ăn tại ao "${pondLabel}" với ${deviceLabel} bị treo quá ${timeoutMinutes} phút không có phản hồi hoàn tất và đã được tự động ngắt (FAILED).`,
          metadata: {
            feedingRecordId: record.id,
            startedAt: record.startedAt,
            timeoutMinutes,
            source: 'feeding_watchdog',
          },
        });
      }

      this.logger.warn(
        `[FeedingWatchdog] Tự động chuyển cữ ăn treo ${record.id} (ao ${record.pondId}) sang FAILED sau ${timeoutMinutes} phút.`,
      );
    }

    return staleRecords.length;
  }

  /**
   * Kích hoạt thủ công một lịch cho ăn (phục vụ test hoặc người nuôi bấm kích hoạt ngay)
   */
  async triggerScheduleImmediately(scheduleId: string): Promise<boolean> {
    const schedule = await this.scheduleRepository.findOne({
      where: { id: scheduleId },
      relations: { pond: true },
    });

    if (!schedule) return false;

    const { dateKey, timeHHmm: currentTimeHHmm } = getVietnamDateParts();

    return await this.queueService.enqueueFeedingJob({
      scheduleId: schedule.id,
      pondId: schedule.pondId,
      scheduleName: `${schedule.name} (Manual Trigger)`,
      scheduledTime: currentTimeHHmm,
      dateKey,
      feedAmountKg: schedule.feedAmountKg ? Number(schedule.feedAmountKg) : undefined,
      spreadRateKgPerMinute: schedule.spreadRateKgPerMinute ? Number(schedule.spreadRateKgPerMinute) : undefined,
    });
  }

  private resolveRunningTimeoutMinutes(): number {
    const envVal = process.env.FEEDING_RUNNING_TIMEOUT_MINUTES;
    if (envVal !== undefined) {
      const parsed = Number.parseInt(envVal, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }

    const configured = this.configService?.get<number>('feeding.runningTimeoutMinutes', 30);
    return configured && Number.isFinite(configured) && configured > 0 ? configured : 30;
  }
}
