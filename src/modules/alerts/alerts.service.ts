import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, Repository } from 'typeorm';
import { Alert } from '../../database/entities/alert.entity';
import { Pond } from '../../database/entities/pond.entity';
import { AiRecommendation } from '../../database/entities/ai-recommendation.entity';
import {
  AiRecommendationStatus,
  AlertSeverity,
  AlertStatus,
  SafetyDecision,
  UserRole,
} from '../../database/entities/enums';
import { PondAccessService } from '../../common/guards/pond-access.service';
import { User } from '../../database/entities/user.entity';
import { QueryAlertDto } from './dto/query-alert.dto';
import { AlertCooldownService } from './alert-cooldown.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EventsGateway } from '../events/events.gateway';

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    @InjectRepository(Alert)
    private readonly alertRepository: Repository<Alert>,
    @InjectRepository(Pond)
    private readonly pondRepository: Repository<Pond>,
    @InjectRepository(AiRecommendation)
    private readonly aiRecommendationRepository: Repository<AiRecommendation>,
    private readonly alertCooldownService: AlertCooldownService,
    private readonly pondAccessService: PondAccessService,
    private readonly notificationsService: NotificationsService,
    private readonly eventsGateway: EventsGateway,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  async getAllAlerts(user: User, queryDto?: QueryAlertDto) {
    const limit = queryDto?.limit ? Math.min(200, Math.max(1, queryDto.limit)) : 50;
    const page = queryDto?.page ? Math.max(1, queryDto.page) : 1;
    const skip = (page - 1) * limit;

    const where: FindOptionsWhere<Alert> = {};

    if (user.role !== UserRole.ADMIN) {
      const pondIds = await this.pondAccessService.findAssignedPondIds(user);
      if (!pondIds || pondIds.length === 0) {
        return { data: [], total: 0, page, limit, totalPages: 0 };
      }
      where.pondId = In(pondIds);
    }

    if (queryDto?.pondId) {
      // Nếu không phải admin, kiểm tra quyền truy cập pondId được truyền vào
      if (user.role !== UserRole.ADMIN) {
        await this.pondAccessService.ensureCanAccess(user, queryDto.pondId);
      }
      where.pondId = queryDto.pondId;
    }

    if (queryDto?.deviceId) {
      where.deviceId = queryDto.deviceId;
    }

    if (queryDto?.status) {
      where.status = queryDto.status;
    }

    if (queryDto?.severity) {
      where.severity = queryDto.severity;
    }

    if (queryDto?.type) {
      where.type = queryDto.type;
    }

    const [items, total] = await this.alertRepository.findAndCount({
      where,
      order: { triggeredAt: 'DESC' },
      take: limit,
      skip,
      relations: { pond: true, device: true, aiRecommendation: true },
    });

    return {
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  // Giữ lại alias getAllAlertsForFarmer cho tương thích ngược
  async getAllAlertsForFarmer(user: User, queryDto?: QueryAlertDto) {
    return this.getAllAlerts(user, queryDto);
  }

  async getAlertsByPond(pondId: string, user: User, queryDto?: QueryAlertDto) {
    await this.ensurePondExists(pondId);
    await this.pondAccessService.ensureCanAccess(user, pondId);

    const limit = queryDto?.limit ? Math.min(200, Math.max(1, queryDto.limit)) : 50;
    const page = queryDto?.page ? Math.max(1, queryDto.page) : 1;
    const skip = (page - 1) * limit;

    const where: FindOptionsWhere<Alert> = { pondId };

    if (queryDto?.deviceId) {
      where.deviceId = queryDto.deviceId;
    }

    if (queryDto?.status) {
      where.status = queryDto.status;
    }

    if (queryDto?.severity) {
      where.severity = queryDto.severity;
    }

    if (queryDto?.type) {
      where.type = queryDto.type;
    }

    const [items, total] = await this.alertRepository.findAndCount({
      where,
      order: { triggeredAt: 'DESC' },
      take: limit,
      skip,
      relations: { pond: true, device: true, aiRecommendation: true },
    });

    return {
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getAlertsSummary(user: User, pondId?: string) {
    let allowedPondIds: string[] | null = null;

    if (user.role !== UserRole.ADMIN) {
      allowedPondIds = await this.pondAccessService.findAssignedPondIds(user);
      if (!allowedPondIds || allowedPondIds.length === 0) {
        return {
          total: 0,
          open: 0,
          acknowledged: 0,
          resolved: 0,
          bySeverity: {
            critical: 0,
            warning: 0,
            monitoring: 0,
          },
        };
      }
    }

    if (pondId) {
      if (user.role !== UserRole.ADMIN) {
        await this.pondAccessService.ensureCanAccess(user, pondId);
      }
      allowedPondIds = [pondId];
    }

    const qb = this.alertRepository
      .createQueryBuilder('alert')
      .select('COUNT(*)::int', 'total')
      .addSelect('COUNT(*) FILTER (WHERE alert.status = :openStatus)::int', 'open')
      .addSelect('COUNT(*) FILTER (WHERE alert.status = :ackStatus)::int', 'acknowledged')
      .addSelect('COUNT(*) FILTER (WHERE alert.status = :resolvedStatus)::int', 'resolved')
      .addSelect('COUNT(*) FILTER (WHERE alert.severity = :criticalSeverity)::int', 'critical')
      .addSelect('COUNT(*) FILTER (WHERE alert.severity = :warningSeverity)::int', 'warning')
      .addSelect('COUNT(*) FILTER (WHERE alert.severity = :monitoringSeverity)::int', 'monitoring')
      .setParameters({
        openStatus: AlertStatus.OPEN,
        ackStatus: AlertStatus.ACKNOWLEDGED,
        resolvedStatus: AlertStatus.RESOLVED,
        criticalSeverity: AlertSeverity.CRITICAL,
        warningSeverity: AlertSeverity.WARNING,
        monitoringSeverity: AlertSeverity.MONITORING,
      });

    if (allowedPondIds && allowedPondIds.length > 0) {
      qb.where('alert.pond_id IN (:...allowedPondIds)', { allowedPondIds });
    }

    const raw = await qb.getRawOne<{
      total?: string | number | null;
      open?: string | number | null;
      acknowledged?: string | number | null;
      resolved?: string | number | null;
      critical?: string | number | null;
      warning?: string | number | null;
      monitoring?: string | number | null;
    }>();

    return {
      total: Number(raw?.total ?? 0),
      open: Number(raw?.open ?? 0),
      acknowledged: Number(raw?.acknowledged ?? 0),
      resolved: Number(raw?.resolved ?? 0),
      bySeverity: {
        critical: Number(raw?.critical ?? 0),
        warning: Number(raw?.warning ?? 0),
        monitoring: Number(raw?.monitoring ?? 0),
      },
    };
  }

  async createAlert(data: {
    pondId: string;
    deviceId?: string;
    type: string;
    severity: AlertSeverity;
    message: string;
    metadata?: Record<string, unknown>;
  }) {
    await this.ensurePondExists(data.pondId);

    // 1. Tự động sinh Khuyến nghị can thiệp thủy sản thông minh (Domain Recommendation)
    const metricParam = data.metadata?.parameter as string | undefined;
    const metricVal = data.metadata?.currentValue as number | undefined;
    const recommendedAction = this.alertCooldownService.getAquacultureRecommendation(
      data.type,
      metricParam,
      metricVal,
    );

    // 2. Tạo bản ghi AiRecommendation gắn với sự cố
    let aiRecId: string | null = null;
    try {
      const aiRec = this.aiRecommendationRepository.create({
        pondId: data.pondId,
        modelName: 'shrimpmate-safety-expert',
        modelVersion: '1.2.0',
        explanation: recommendedAction,
        safetyDecision:
          data.severity === AlertSeverity.CRITICAL
            ? SafetyDecision.BLOCKED
            : SafetyDecision.ADJUSTED,
        safetyReason: data.message,
        status: AiRecommendationStatus.PENDING,
        inputSnapshot: {
          type: data.type,
          severity: data.severity,
          message: data.message,
          ...data.metadata,
        },
      });
      const savedAiRec = await this.aiRecommendationRepository.save(aiRec);
      aiRecId = savedAiRec.id;
    } catch (err: any) {
      this.logger.warn(`Không thể tạo AiRecommendation cho alert: ${err.message}`);
    }

    const metadata = {
      ...(data.metadata ?? {}),
      actionRecommendation: recommendedAction,
      aiRecommendationId: aiRecId,
    };

    const alert = this.alertRepository.create({
      pondId: data.pondId,
      deviceId: data.deviceId ?? null,
      type: data.type,
      severity: data.severity,
      status: AlertStatus.OPEN,
      message: data.message,
      aiRecommendationId: aiRecId,
      triggeredAt: new Date(),
      metadata,
    });

    const savedAlert = await this.alertRepository.save(alert);

    // 3. Nạp đầy đủ quan hệ để broadcast và gửi thông báo
    const populatedAlert = await this.alertRepository.findOne({
      where: { id: savedAlert.id },
      relations: { pond: true, device: true, aiRecommendation: true },
    });

    const targetAlert = populatedAlert || savedAlert;

    // 4. Phát sự kiện WebSocket tức thì tới màn hình SCADA
    this.eventsGateway.broadcastAlert(targetAlert as any);

    // 5. Gửi Email thông báo realtime kèm khóa chống spam burst riêng cho kênh Email/SMS
    const notificationScope =
      data.type === 'DEVICE_OFFLINE' && data.deviceId
        ? `${data.type}:${data.deviceId}`
        : data.type;
    const emailCooldownSeconds = this.resolveNotificationCooldownSeconds(data.severity);
    const shouldNotifyExternal = await this.alertCooldownService.acquireNotificationLock(
      data.pondId,
      notificationScope,
      emailCooldownSeconds,
    );

    if (shouldNotifyExternal) {
      this.notificationsService.notifyAlert(targetAlert, { broadcast: false }).catch((err) => {
        this.logger.error('Lỗi khi gửi thông báo cho alert:', err);
      });
    } else {
      this.logger.log(
        `[AlertEmailThrottle] Bỏ qua gửi lặp email/SMS cho ao ${data.pondId} [${notificationScope}] trong thời gian chống spam (${emailCooldownSeconds}s). Cảnh báo vẫn đã phát realtime qua WebSocket.`,
      );
    }

    return targetAlert;
  }

  async acknowledgeAlert(id: string, user: User) {
    const alert = await this.alertRepository.findOne({
      where: { id },
      relations: { pond: true, device: true, aiRecommendation: true },
    });
    if (!alert) {
      throw new NotFoundException(`Không tìm thấy cảnh báo với id ${id}`);
    }

    await this.pondAccessService.ensureCanAccess(user, alert.pondId);

    alert.status = AlertStatus.ACKNOWLEDGED;
    alert.acknowledgedAt = new Date();
    const updated = await this.alertRepository.save(alert);
    this.eventsGateway.broadcastAlert(updated as any);
    return updated;
  }

  async resolveAlert(id: string, user: User) {
    const alert = await this.alertRepository.findOne({
      where: { id },
      relations: { pond: true, device: true, aiRecommendation: true },
    });
    if (!alert) {
      throw new NotFoundException(`Không tìm thấy cảnh báo với id ${id}`);
    }

    await this.pondAccessService.ensureCanAccess(user, alert.pondId);

    alert.status = AlertStatus.RESOLVED;
    alert.resolvedAt = new Date();
    const updated = await this.alertRepository.save(alert);
    await this.alertCooldownService.releaseAlertLock(alert.pondId, alert.type);
    this.eventsGateway.broadcastAlert(updated as any);
    return updated;
  }

  async autoResolveOpenAlerts(
    pondId: string,
    alertTypes: string[],
    recoveryMetadata?: {
      readingId?: string;
      deviceId?: string;
      recoveredAt?: Date;
      values?: Record<string, number>;
    },
  ): Promise<Alert[]> {
    const uniqueTypes = Array.from(new Set(alertTypes)).filter(Boolean);
    if (uniqueTypes.length === 0) {
      return [];
    }

    const where: FindOptionsWhere<Alert> = {
      pondId,
      type: In(uniqueTypes),
      status: In([AlertStatus.OPEN, AlertStatus.ACKNOWLEDGED]),
    };
    if (recoveryMetadata?.deviceId) {
      where.deviceId = recoveryMetadata.deviceId;
    }

    const openAlerts = await this.alertRepository.find({ where });

    if (openAlerts.length === 0) {
      return [];
    }

    const resolvedAt = recoveryMetadata?.recoveredAt ?? new Date();
    const resolvedAlerts: Alert[] = [];

    for (const alert of openAlerts) {
      alert.status = AlertStatus.RESOLVED;
      alert.resolvedAt = resolvedAt;
      alert.metadata = {
        ...alert.metadata,
        autoResolved: true,
        autoResolvedAt: resolvedAt.toISOString(),
        ...(recoveryMetadata?.readingId
          ? { recoveryReadingId: recoveryMetadata.readingId }
          : {}),
        ...(recoveryMetadata?.values
          ? { recoveryValues: recoveryMetadata.values }
          : {}),
      };

      const saved = await this.alertRepository.save(alert);
      const populated = await this.alertRepository.findOne({
        where: { id: saved.id },
        relations: { pond: true, device: true, aiRecommendation: true },
      });
      const targetAlert = populated || saved;
      this.eventsGateway.broadcastAlert(targetAlert as any);
      resolvedAlerts.push(targetAlert);
    }

    this.logger.log(
      `[AlertAutoResolved] Tự động đóng ${resolvedAlerts.length} cảnh báo đang mở cho ao ${pondId} (${uniqueTypes.join(', ')}) do thông số/thiết bị đã hồi phục.`,
    );

    return resolvedAlerts;
  }

  private resolveNotificationCooldownSeconds(severity: AlertSeverity): number {
    const isCritical = severity === AlertSeverity.CRITICAL;
    const envValue = isCritical
      ? process.env.ALERT_EMAIL_COOLDOWN_CRITICAL_SECONDS
      : process.env.ALERT_EMAIL_COOLDOWN_WARNING_SECONDS;
    if (envValue !== undefined) {
      const parsed = Number.parseInt(envValue, 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        return parsed;
      }
    }

    const defaultSeconds = isCritical ? 60 : 600;
    const configured = this.configService?.get<number>(
      isCritical ? 'alerts.criticalEmailCooldownSeconds' : 'alerts.warningEmailCooldownSeconds',
      defaultSeconds,
    );
    return configured !== undefined && Number.isFinite(configured) && configured >= 0
      ? configured
      : defaultSeconds;
  }

  private async ensurePondExists(pondId: string) {
    const pond = await this.pondRepository.findOne({ where: { id: pondId } });
    if (!pond) {
      throw new NotFoundException(`Không tìm thấy ao nuôi với id ${pondId}`);
    }
    return pond;
  }
}
