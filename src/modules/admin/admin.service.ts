import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../database/entities/user.entity';
import { Farm } from '../../database/entities/farm.entity';
import { Pond } from '../../database/entities/pond.entity';
import { Device } from '../../database/entities/device.entity';
import { Alert } from '../../database/entities/alert.entity';
import { CropSeason } from '../../database/entities/crop-season.entity';
import { FeedingRecord } from '../../database/entities/feeding-record.entity';
import {
  AlertSeverity,
  AlertStatus,
  CropSeasonStatus,
  DeviceStatus,
  FarmStatus,
  PondStatus,
  UserRole,
} from '../../database/entities/enums';
import { resolveDeviceStaleTimeoutSeconds } from '../../common/utils/device-timeout.util';
import { getDispensedAmountKg } from '../feeding/feeding-metrics.util';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Farm)
    private readonly farmRepository: Repository<Farm>,
    @InjectRepository(Pond)
    private readonly pondRepository: Repository<Pond>,
    @InjectRepository(Device)
    private readonly deviceRepository: Repository<Device>,
    @InjectRepository(Alert)
    private readonly alertRepository: Repository<Alert>,
    @InjectRepository(CropSeason)
    private readonly cropSeasonRepository: Repository<CropSeason>,
    @InjectRepository(FeedingRecord)
    private readonly feedingRecordRepository: Repository<FeedingRecord>,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private resolveStaleTimeoutSeconds(): number {
    return resolveDeviceStaleTimeoutSeconds(this.configService);
  }

  async getOverview() {
    const staleThreshold = new Date(Date.now() - this.resolveStaleTimeoutSeconds() * 1000);

    const [userRaw, farmRaw, pondRaw, deviceRaw, alertRaw] = await Promise.all([
      this.userRepository
        .createQueryBuilder('u')
        .select('COUNT(*)::int', 'total')
        .addSelect('COUNT(*) FILTER (WHERE u.is_active = true)::int', 'active')
        .addSelect('COUNT(*) FILTER (WHERE u.is_active = false)::int', 'locked')
        .addSelect('COUNT(*) FILTER (WHERE u.role = :farmerRole)::int', 'farmers')
        .addSelect('COUNT(*) FILTER (WHERE u.role = :adminRole)::int', 'admins')
        .setParameters({ farmerRole: UserRole.FARMER, adminRole: UserRole.ADMIN })
        .getRawOne<Record<string, string | number | null>>(),

      this.farmRepository
        .createQueryBuilder('f')
        .select('COUNT(*)::int', 'total')
        .addSelect('COUNT(*) FILTER (WHERE f.status = :activeStatus)::int', 'active')
        .setParameters({ activeStatus: FarmStatus.ACTIVE })
        .getRawOne<Record<string, string | number | null>>(),

      this.pondRepository
        .createQueryBuilder('p')
        .select('COUNT(*)::int', 'total')
        .addSelect('COUNT(*) FILTER (WHERE p.status = :activeStatus)::int', 'active')
        .addSelect('COUNT(*) FILTER (WHERE p.status = :maintenanceStatus)::int', 'maintenance')
        .setParameters({
          activeStatus: PondStatus.ACTIVE,
          maintenanceStatus: PondStatus.MAINTENANCE,
        })
        .getRawOne<Record<string, string | number | null>>(),

      this.deviceRepository
        .createQueryBuilder('d')
        .select('COUNT(*)::int', 'total')
        .addSelect(
          'COUNT(*) FILTER (WHERE d.status = :onlineStatus OR d.last_seen_at >= :threshold)::int',
          'online',
        )
        .setParameters({
          onlineStatus: DeviceStatus.ONLINE,
          threshold: staleThreshold,
        })
        .getRawOne<Record<string, string | number | null>>(),

      this.alertRepository
        .createQueryBuilder('a')
        .select('COUNT(*)::int', 'total')
        .addSelect('COUNT(*) FILTER (WHERE a.status = :openStatus)::int', 'open')
        .addSelect('COUNT(*) FILTER (WHERE a.status = :ackStatus)::int', 'acknowledged')
        .addSelect('COUNT(*) FILTER (WHERE a.status = :resolvedStatus)::int', 'resolved')
        .addSelect('COUNT(*) FILTER (WHERE a.severity = :criticalSeverity)::int', 'critical')
        .addSelect('COUNT(*) FILTER (WHERE a.severity = :warningSeverity)::int', 'warning')
        .addSelect('COUNT(*) FILTER (WHERE a.severity = :monitoringSeverity)::int', 'monitoring')
        .setParameters({
          openStatus: AlertStatus.OPEN,
          ackStatus: AlertStatus.ACKNOWLEDGED,
          resolvedStatus: AlertStatus.RESOLVED,
          criticalSeverity: AlertSeverity.CRITICAL,
          warningSeverity: AlertSeverity.WARNING,
          monitoringSeverity: AlertSeverity.MONITORING,
        })
        .getRawOne<Record<string, string | number | null>>(),
    ]);

    const totalUsers = Number(userRaw?.total ?? 0);
    const activeUsers = Number(userRaw?.active ?? 0);
    const lockedUsers = Number(userRaw?.locked ?? 0);
    const farmerUsers = Number(userRaw?.farmers ?? 0);
    const adminUsers = Number(userRaw?.admins ?? 0);

    const totalFarms = Number(farmRaw?.total ?? 0);
    const activeFarms = Number(farmRaw?.active ?? 0);

    const totalPonds = Number(pondRaw?.total ?? 0);
    const activePonds = Number(pondRaw?.active ?? 0);
    const maintenancePonds = Number(pondRaw?.maintenance ?? 0);

    const totalDevices = Number(deviceRaw?.total ?? 0);
    const onlineDevices = Number(deviceRaw?.online ?? 0);
    const offlineDevices = Math.max(0, totalDevices - onlineDevices);
    const onlineRatePercent =
      totalDevices > 0 ? Number(((onlineDevices / totalDevices) * 100).toFixed(1)) : 0;

    return {
      serverTime: new Date().toISOString(),
      users: {
        total: totalUsers,
        active: activeUsers,
        locked: lockedUsers,
        farmers: farmerUsers,
        admins: adminUsers,
      },
      farms: {
        total: totalFarms,
        active: activeFarms,
        inactive: Math.max(0, totalFarms - activeFarms),
      },
      ponds: {
        total: totalPonds,
        active: activePonds,
        maintenance: maintenancePonds,
        inactive: Math.max(0, totalPonds - activePonds - maintenancePonds),
      },
      devices: {
        total: totalDevices,
        online: onlineDevices,
        offline: offlineDevices,
        onlineRatePercent,
      },
      alerts: {
        total: Number(alertRaw?.total ?? 0),
        open: Number(alertRaw?.open ?? 0),
        acknowledged: Number(alertRaw?.acknowledged ?? 0),
        resolved: Number(alertRaw?.resolved ?? 0),
        bySeverity: {
          critical: Number(alertRaw?.critical ?? 0),
          warning: Number(alertRaw?.warning ?? 0),
          monitoring: Number(alertRaw?.monitoring ?? 0),
        },
      },
    };
  }

  async getOperationalReport() {
    const staleThreshold = new Date(Date.now() - this.resolveStaleTimeoutSeconds() * 1000);

    const [overview, recentAlerts, offlineDevicesList] = await Promise.all([
      this.getOverview(),
      this.alertRepository.find({
        order: { triggeredAt: 'DESC' },
        take: 10,
        relations: { pond: true, device: true },
      }),
      this.deviceRepository
        .createQueryBuilder('device')
        .where(
          'device.status != :onlineStatus AND (device.last_seen_at IS NULL OR device.last_seen_at < :threshold)',
          {
            onlineStatus: DeviceStatus.ONLINE,
            threshold: staleThreshold,
          },
        )
        .orderBy('device.last_seen_at', 'ASC')
        .take(20)
        .getMany(),
    ]);

    return {
      generatedAt: new Date().toISOString(),
      overview,
      recentAlerts: recentAlerts.map((a) => ({
        id: a.id,
        type: a.type,
        severity: a.severity,
        status: a.status,
        message: a.message,
        pondName: a.pond?.name ?? null,
        deviceUid: a.device?.deviceUid ?? null,
        triggeredAt: a.triggeredAt,
      })),
      offlineDevices: offlineDevicesList.map((d) => ({
        id: d.id,
        deviceUid: d.deviceUid,
        name: d.name,
        type: d.type,
        firmwareVersion: d.firmwareVersion,
        lastSeenAt: d.lastSeenAt,
      })),
    };
  }

  async getFcrReport() {
    const seasons = await this.cropSeasonRepository.find({
      where: [
        { status: CropSeasonStatus.ACTIVE },
        { status: CropSeasonStatus.COMPLETED },
      ],
      relations: { pond: { farm: true } },
      order: { createdAt: 'DESC' },
    });

    const recordsByPond = new Map<string, FeedingRecord[]>();
    if (seasons.length > 0) {
      const pondIds = Array.from(new Set(seasons.map((s) => s.pondId)));
      const minStockingTimeMs = Math.min(
        ...seasons.map((s) => new Date(`${s.stockingDate}T00:00:00Z`).getTime()),
      );
      const minStockingDate = new Date(minStockingTimeMs);

      const allRecords = await this.feedingRecordRepository
        .createQueryBuilder('record')
        .select([
          'record.id',
          'record.pondId',
          'record.status',
          'record.safetyDecision',
          'record.requestedAmountKg',
          'record.actualAmountKg',
          'record.startedAt',
        ])
        .where('record.pond_id IN (:...pondIds)', { pondIds })
        .andWhere('record.started_at >= :minStockingDate', { minStockingDate })
        .getMany();

      for (const record of allRecords) {
        const list = recordsByPond.get(record.pondId);
        if (list) {
          list.push(record);
        } else {
          recordsByPond.set(record.pondId, [record]);
        }
      }
    }

    const seasonFcrList = [];
    let totalFeedSystemKg = 0;
    let totalBiomassGainSystemKg = 0;

    for (const season of seasons) {
      const stockingDateTime = new Date(`${season.stockingDate}T00:00:00Z`);
      const stockingTimeMs = stockingDateTime.getTime();
      const pondRecords = recordsByPond.get(season.pondId) ?? [];
      const totalFeedKg = pondRecords.reduce((sum, r) => {
        if (new Date(r.startedAt).getTime() < stockingTimeMs) {
          return sum;
        }
        return sum + getDispensedAmountKg(r);
      }, 0);

      const stockingDate = new Date(season.stockingDate);
      const now = new Date();
      const doc = Math.max(1, Math.ceil((now.getTime() - stockingDate.getTime()) / (1000 * 60 * 60 * 24)));

      const initialCount = Number(season.initialCount) || 100000;
      const initialAvgWeightG = Number(season.initialAverageWeightG) || 0.02;
      const survivalRate = Number(season.estimatedSurvivalRate) || 80;
      const survivingCount = Math.round((initialCount * survivalRate) / 100);

      const currentAvgWeightG = Math.min(30, initialAvgWeightG + doc * 0.25);

      const initialBiomassKg = (initialCount * initialAvgWeightG) / 1000;
      const currentBiomassKg = (survivingCount * currentAvgWeightG) / 1000;
      const biomassGainKg = Math.max(1, currentBiomassKg - initialBiomassKg);

      const fcr = totalFeedKg > 0 ? Number((totalFeedKg / biomassGainKg).toFixed(2)) : null;

      let quality = 'Chưa xác định';
      if (fcr !== null) {
        if (fcr < 1.3) quality = 'Xuất sắc (< 1.3)';
        else if (fcr <= 1.5) quality = 'Tốt (1.3 - 1.5)';
        else quality = 'Cần tối ưu (> 1.5)';
      }

      totalFeedSystemKg += totalFeedKg;
      totalBiomassGainSystemKg += biomassGainKg;

      seasonFcrList.push({
        cropSeasonId: season.id,
        seasonName: season.name,
        status: season.status,
        farmName: season.pond?.farm?.name ?? 'Chưa gán Farm',
        pondName: season.pond?.name ?? 'Ao nuôi',
        daysOfCulture: doc,
        totalFeedConsumedKg: Number(totalFeedKg.toFixed(2)),
        estimatedCurrentBiomassKg: Number(currentBiomassKg.toFixed(2)),
        biomassGainKg: Number(biomassGainKg.toFixed(2)),
        fcr,
        qualityRating: quality,
      });
    }

    const systemFcr = totalBiomassGainSystemKg > 0 && totalFeedSystemKg > 0
      ? Number((totalFeedSystemKg / totalBiomassGainSystemKg).toFixed(2))
      : null;

    return {
      generatedAt: new Date().toISOString(),
      summary: {
        totalSeasonsEvaluated: seasonFcrList.length,
        totalFeedConsumedSystemKg: Number(totalFeedSystemKg.toFixed(2)),
        totalBiomassGainSystemKg: Number(totalBiomassGainSystemKg.toFixed(2)),
        averageSystemFcr: systemFcr,
        systemQualityRating: systemFcr
          ? (systemFcr < 1.3 ? 'Xuất sắc' : (systemFcr <= 1.5 ? 'Tốt' : 'Cần tối ưu'))
          : 'Chưa đủ dữ liệu',
      },
      seasons: seasonFcrList,
    };
  }
}
