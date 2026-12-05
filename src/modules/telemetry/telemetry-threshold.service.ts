import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TelemetryReading } from '../../database/entities/telemetry-reading.entity';
import { Alert } from '../../database/entities/alert.entity';
import { Device } from '../../database/entities/device.entity';
import { AlertSeverity, AlertStatus, DeviceStatus } from '../../database/entities/enums';
import { AlertsService } from '../alerts/alerts.service';
import { AlertCooldownService } from '../alerts/alert-cooldown.service';
import { QCVN_02_19_REFERENCE, QCVN_02_19_WATER_LIMITS } from '../../common/constants/qcvn-02-19.constants';
import {
  ThresholdViolation,
  WATER_QUALITY_THRESHOLDS,
} from './constants/water-threshold.constants';

@Injectable()
export class TelemetryThresholdService {
  private readonly logger = new Logger(TelemetryThresholdService.name);

  constructor(
    @InjectRepository(Alert)
    private readonly alertRepository: Repository<Alert>,
    @InjectRepository(TelemetryReading)
    private readonly readingRepository: Repository<TelemetryReading>,
    @InjectRepository(Device)
    private readonly deviceRepository: Repository<Device>,
    private readonly alertsService: AlertsService,
    private readonly alertCooldownService: AlertCooldownService,
  ) {}

  async checkThresholds(reading: TelemetryReading): Promise<ThresholdViolation[]> {
    // 1. Cập nhật thiết bị liên quan nếu có deviceId
    if (reading.deviceId) {
      await this.updateDeviceHeartbeat(reading.deviceId);
    }

    // 2. Thu thập danh sách vi phạm ngưỡng
    const dailyPhRange =
      reading.ph === null || reading.ph === undefined
        ? undefined
        : await this.getDailyPhRange(reading);
    const violations = this.detectViolations(reading, dailyPhRange);
    if (violations.length === 0) {
      return [];
    }

    // 3. Xử lý lưu Alert cho từng vi phạm có cơ chế debounce chống spam
    for (const violation of violations) {
      await this.processViolationAlert(reading, violation);
    }

    return violations;
  }

  private detectViolations(
    reading: TelemetryReading,
    dailyPhRange?: { min: number; max: number },
  ): ThresholdViolation[] {
    const violations: ThresholdViolation[] = [];

    // Kiểm tra Oxy hòa tan (DO)
    if (reading.dissolvedOxygenMgL !== null && reading.dissolvedOxygenMgL !== undefined) {
      const val = Number(reading.dissolvedOxygenMgL);
      const th = WATER_QUALITY_THRESHOLDS.dissolvedOxygenMgL;
      if (th.criticalMin !== undefined && val < th.criticalMin) {
        violations.push({
          parameter: 'dissolvedOxygenMgL',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.CRITICAL,
          alertType: 'CRITICAL_DO_LOW',
          message: `Nồng độ oxy hòa tan (DO) ở mức nguy cấp: ${val} ${th.unit} (ngưỡng tối thiểu ${th.criticalMin} ${th.unit}). Tôm có nguy cơ ngạt!`,
        });
      } else if (th.warningMin !== undefined && val < th.warningMin) {
        violations.push({
          parameter: 'dissolvedOxygenMgL',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.WARNING,
          alertType: 'WARNING_DO_LOW',
          message: `Nồng độ oxy hòa tan (DO) thấp: ${val} ${th.unit} (khuyến nghị >= ${th.optimalMin} ${th.unit}). Cần bật quạt nước.`,
        });
      }
    }

    // Kiểm tra pH
    if (reading.ph !== null && reading.ph !== undefined) {
      const val = Number(reading.ph);
      const th = WATER_QUALITY_THRESHOLDS.ph;
      if ((th.criticalMin !== undefined && val < th.criticalMin) || (th.criticalMax !== undefined && val > th.criticalMax)) {
        violations.push({
          parameter: 'ph',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.CRITICAL,
          alertType: 'CRITICAL_PH_OUT_OF_RANGE',
          message: `Độ pH vượt mức nguy hiểm: ${val} (phạm vi cho phép ${th.criticalMin} - ${th.criticalMax}). Nguy cơ sốc nước cao!`,
        });
      } else if ((th.warningMin !== undefined && val < th.warningMin) || (th.warningMax !== undefined && val > th.warningMax)) {
        violations.push({
          parameter: 'ph',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.WARNING,
          alertType: 'WARNING_PH_ABNORMAL',
          message: `Độ pH bất thường: ${val} (khoảng tối ưu ${th.optimalMin} - ${th.optimalMax}). Cần kiểm tra độ kiềm.`,
        });
      }

      if (
        dailyPhRange &&
        dailyPhRange.max - dailyPhRange.min > QCVN_02_19_WATER_LIMITS.ph.maxDailyVariation
      ) {
        const variation = Number((dailyPhRange.max - dailyPhRange.min).toFixed(2));
        violations.push({
          parameter: 'phDailyVariation',
          name: 'Độ dao động pH trong ngày',
          unit: '',
          currentValue: variation,
          severity: AlertSeverity.WARNING,
          alertType: 'WARNING_PH_DAILY_VARIATION',
          message: `Độ dao động pH trong ngày là ${variation}, vượt giới hạn ${QCVN_02_19_WATER_LIMITS.ph.maxDailyVariation} theo ${QCVN_02_19_REFERENCE}.`,
        });
      }
    }

    // Kiểm tra Nhiệt độ
    if (reading.temperatureC !== null && reading.temperatureC !== undefined) {
      const val = Number(reading.temperatureC);
      const th = WATER_QUALITY_THRESHOLDS.temperatureC;
      if ((th.criticalMin !== undefined && val < th.criticalMin) || (th.criticalMax !== undefined && val > th.criticalMax)) {
        violations.push({
          parameter: 'temperatureC',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.CRITICAL,
          alertType: 'CRITICAL_TEMPERATURE',
          message: `Nhiệt độ nước cực đoan: ${val} ${th.unit} (phạm vi sống ${th.criticalMin} - ${th.criticalMax} ${th.unit}).`,
        });
      } else if ((th.warningMin !== undefined && val < th.warningMin) || (th.warningMax !== undefined && val > th.warningMax)) {
        violations.push({
          parameter: 'temperatureC',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.WARNING,
          alertType: 'WARNING_TEMPERATURE',
          message: `Nhiệt độ nước chênh lệch: ${val} ${th.unit} (tối ưu ${th.optimalMin} - ${th.optimalMax} ${th.unit}).`,
        });
      }
    }

    // The firmware project reports this measurement as NH3; do not treat it as TAN.
    if (reading.ammoniaMgL !== null && reading.ammoniaMgL !== undefined) {
      const val = Number(reading.ammoniaMgL);
      const th = WATER_QUALITY_THRESHOLDS.ammoniaMgL;
      if (th.criticalMax !== undefined && val >= th.criticalMax) {
        violations.push({
          parameter: 'ammoniaMgL',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.CRITICAL,
          alertType: 'CRITICAL_AMMONIA_HIGH',
          message: `NH3 phải thấp hơn ${th.criticalMax} ${th.unit} theo QCVN; giá trị đo hiện tại là ${val} ${th.unit}.`,
        });
      } else if (th.warningMax !== undefined && val > th.warningMax) {
        violations.push({
          parameter: 'ammoniaMgL',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.WARNING,
          alertType: 'WARNING_AMMONIA_HIGH',
          message: `Khí độc Ammonia (NH3) tăng cao: ${val} ${th.unit} (ngưỡng an toàn <= ${th.warningMax} ${th.unit}).`,
        });
      }
    }

    // Kiểm tra Độ mặn
    if (reading.salinityPpt !== null && reading.salinityPpt !== undefined) {
      const val = Number(reading.salinityPpt);
      const th = WATER_QUALITY_THRESHOLDS.salinityPpt;
      if ((th.criticalMin !== undefined && val < th.criticalMin) || (th.criticalMax !== undefined && val > th.criticalMax)) {
        violations.push({
          parameter: 'salinityPpt',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.CRITICAL,
          alertType: 'CRITICAL_SALINITY',
          message: `Độ mặn nguy hiểm: ${val} ${th.unit} (phạm vi an toàn ${th.criticalMin} - ${th.criticalMax} ${th.unit}).`,
        });
      } else if ((th.warningMin !== undefined && val < th.warningMin) || (th.warningMax !== undefined && val > th.warningMax)) {
        violations.push({
          parameter: 'salinityPpt',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.WARNING,
          alertType: 'WARNING_SALINITY',
          message: `Độ mặn lệch chuẩn: ${val} ${th.unit} (khoảng tối ưu ${th.optimalMin} - ${th.optimalMax} ${th.unit}).`,
        });
      }
    }

    // Kiểm tra Độ đục
    if (reading.turbidityNtu !== null && reading.turbidityNtu !== undefined) {
      const val = Number(reading.turbidityNtu);
      const th = WATER_QUALITY_THRESHOLDS.turbidityNtu;
      if (th.criticalMax !== undefined && val > th.criticalMax) {
        violations.push({
          parameter: 'turbidityNtu',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.CRITICAL,
          alertType: 'CRITICAL_TURBIDITY_HIGH',
          message: `Độ đục nước quá cao: ${val} ${th.unit} (tối đa ${th.criticalMax} ${th.unit}). Nước quá nhiều phù sa hoặc tảo tàn.`,
        });
      } else if (th.warningMax !== undefined && val > th.warningMax) {
        violations.push({
          parameter: 'turbidityNtu',
          name: th.name,
          unit: th.unit,
          currentValue: val,
          severity: AlertSeverity.WARNING,
          alertType: 'WARNING_TURBIDITY_HIGH',
          message: `Độ đục nước cảnh báo: ${val} ${th.unit} (khoảng tối ưu ${th.optimalMin} - ${th.optimalMax} ${th.unit}).`,
        });
      }
    }

    return violations;
  }

  private async getDailyPhRange(reading: TelemetryReading): Promise<{ min: number; max: number } | undefined> {
    const measurementTime = new Date(reading.measuredAt).getTime();
    const vietnamOffsetMs = 7 * 60 * 60 * 1000;
    const vietnamDate = new Date(measurementTime + vietnamOffsetMs);
    const dayStartUtc = Date.UTC(
      vietnamDate.getUTCFullYear(),
      vietnamDate.getUTCMonth(),
      vietnamDate.getUTCDate(),
    ) - vietnamOffsetMs;
    const dayStart = new Date(dayStartUtc);
    const dayEnd = new Date(dayStartUtc + 24 * 60 * 60 * 1000);

    const result = await this.readingRepository
      .createQueryBuilder('reading')
      .select('MIN(reading.ph)', 'minPh')
      .addSelect('MAX(reading.ph)', 'maxPh')
      .where('reading.pondId = :pondId', { pondId: reading.pondId })
      .andWhere('reading.measuredAt >= :dayStart', { dayStart })
      .andWhere('reading.measuredAt < :dayEnd', { dayEnd })
      .andWhere('reading.measuredAt <= :measurementTime', { measurementTime: reading.measuredAt })
      .andWhere('reading.ph IS NOT NULL')
      .getRawOne<{ minPh: string | null; maxPh: string | null }>();

    if (result?.minPh == null || result.maxPh == null) {
      return undefined;
    }

    return { min: Number(result.minPh), max: Number(result.maxPh) };
  }

  private async processViolationAlert(reading: TelemetryReading, violation: ThresholdViolation) {
    // Cooldown phải tách theo loại cảnh báo, không chỉ theo chỉ số.
    // Như vậy cảnh báo nguy cấp (ví dụ pH < 7) không bị cảnh báo thường
    // của cùng chỉ số giữ lại trong thời gian cooldown.
    const metricKey = violation.alertType;

    // 1. Kiểm tra Cooldown chống bão cảnh báo (Redis Atomic SET NX - 15 phút = 900s)
    const isFirstBreach = await this.alertCooldownService.acquireAlertLock(
      reading.pondId,
      metricKey,
      900,
    );

    if (!isFirstBreach) {
      // ĐANG TRONG THỜI GIAN COOLDOWN:
      // Cập nhật giá trị đo mới nhất vào bản ghi Alert đang OPEN thay vì tạo bản tin mới gây spam
      const existingAlert = await this.alertRepository.findOne({
        where: {
          pondId: reading.pondId,
          type: violation.alertType,
          status: AlertStatus.OPEN,
        },
        order: { triggeredAt: 'DESC' },
      });

      if (existingAlert) {
        existingAlert.message = violation.message;
        existingAlert.metadata = {
          ...existingAlert.metadata,
          latestValue: violation.currentValue,
          unit: violation.unit,
          lastBreachAt: new Date().toISOString(),
          readingId: reading.id,
          repeatCount: Number(existingAlert.metadata?.repeatCount ?? 1) + 1,
        };
        await this.alertRepository.save(existingAlert);
        this.logger.debug(
          `[AlertCooldown] Debounce ao ${reading.pondId} (${violation.alertType}): Đã cập nhật giá trị mới nhất (${violation.currentValue} ${violation.unit}), không tạo thêm thông báo mới.`,
        );
      }
      return;
    }

    // 2. NẾU LẦN ĐẦU VI PHẠM HOẶC ĐÃ HẾT COOLDOWN: Tạo alert mới kèm Khuyến nghị can thiệp AI
    const saved = await this.alertsService.createAlert({
      pondId: reading.pondId,
      deviceId: reading.deviceId ?? undefined,
      type: violation.alertType,
      severity: violation.severity,
      message: violation.message,
      metadata: {
        parameter: violation.parameter,
        currentValue: violation.currentValue,
        unit: violation.unit,
        measuredAt: reading.measuredAt,
        readingId: reading.id,
      },
    });

    this.logger.warn(
      `[AlertCreated] Đã tạo cảnh báo mới [${violation.alertType}] cho ao ${reading.pondId}: ${violation.message} (Gắn AI Rec: ${saved.aiRecommendationId ?? 'N/A'})`,
    );
  }

  private async updateDeviceHeartbeat(deviceId: string) {
    try {
      const device = await this.deviceRepository.findOne({ where: { id: deviceId } });
      if (device) {
        device.lastSeenAt = new Date();
        if (device.status === DeviceStatus.OFFLINE) {
          device.status = DeviceStatus.ONLINE;
        }
        await this.deviceRepository.save(device);
      }
    } catch (err) {
      this.logger.error(`Không thể cập nhật heartbeat cho thiết bị ${deviceId}`, err);
    }
  }
}
