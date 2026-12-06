import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { TelemetryReading } from '../../database/entities/telemetry-reading.entity';
import { Alert } from '../../database/entities/alert.entity';
import { Device } from '../../database/entities/device.entity';
import { AlertSeverity, AlertStatus, DeviceStatus } from '../../database/entities/enums';
import { AlertsService } from '../alerts/alerts.service';
import { AlertCooldownService } from '../alerts/alert-cooldown.service';
import { QCVN_02_19_REFERENCE, QCVN_02_19_WATER_LIMITS } from '../../common/constants/qcvn-02-19.constants';
import {
  ParameterThreshold,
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

    // 3. Giải phóng cooldown và tự động đóng alert OPEN cho các thông số đã hồi phục
    await this.handleRecoveredAlerts(reading, violations);

    if (violations.length === 0) {
      return [];
    }

    // 4. Xử lý lưu Alert cho từng vi phạm có cơ chế debounce chống spam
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

  private collectRecoveredAlerts(
    reading: TelemetryReading,
    violations: ThresholdViolation[],
  ): { alertTypes: string[]; values: Record<string, number> } {
    const activeTypes = new Set(violations.map((v) => v.alertType));
    const recoveredTypes: string[] = [];
    const recoveredValues: Record<string, number> = {};

    const parameterRules: Array<{
      field: keyof Pick<
        TelemetryReading,
        | 'dissolvedOxygenMgL'
        | 'ph'
        | 'temperatureC'
        | 'ammoniaMgL'
        | 'salinityPpt'
        | 'turbidityNtu'
      >;
      thresholdKey: keyof typeof WATER_QUALITY_THRESHOLDS;
      criticalType: string;
      warningType: string;
    }> = [
      {
        field: 'dissolvedOxygenMgL',
        thresholdKey: 'dissolvedOxygenMgL',
        criticalType: 'CRITICAL_DO_LOW',
        warningType: 'WARNING_DO_LOW',
      },
      {
        field: 'ph',
        thresholdKey: 'ph',
        criticalType: 'CRITICAL_PH_OUT_OF_RANGE',
        warningType: 'WARNING_PH_ABNORMAL',
      },
      {
        field: 'temperatureC',
        thresholdKey: 'temperatureC',
        criticalType: 'CRITICAL_TEMPERATURE',
        warningType: 'WARNING_TEMPERATURE',
      },
      {
        field: 'ammoniaMgL',
        thresholdKey: 'ammoniaMgL',
        criticalType: 'CRITICAL_AMMONIA_HIGH',
        warningType: 'WARNING_AMMONIA_HIGH',
      },
      {
        field: 'salinityPpt',
        thresholdKey: 'salinityPpt',
        criticalType: 'CRITICAL_SALINITY',
        warningType: 'WARNING_SALINITY',
      },
      {
        field: 'turbidityNtu',
        thresholdKey: 'turbidityNtu',
        criticalType: 'CRITICAL_TURBIDITY_HIGH',
        warningType: 'WARNING_TURBIDITY_HIGH',
      },
    ];

    for (const rule of parameterRules) {
      const rawValue = reading[rule.field];
      if (rawValue === null || rawValue === undefined) {
        continue;
      }

      const val = Number(rawValue);
      if (!Number.isFinite(val)) {
        continue;
      }

      const isCriticalActive = activeTypes.has(rule.criticalType);
      const isWarningActive = activeTypes.has(rule.warningType);
      const th = WATER_QUALITY_THRESHOLDS[rule.thresholdKey];

      if (!isCriticalActive && !isWarningActive) {
        if (this.isOutsideCriticalWithDeadband(val, th)) {
          recoveredTypes.push(rule.criticalType);
          recoveredValues[rule.field] = val;
        }
        if (this.isOutsideWarningWithDeadband(val, th)) {
          recoveredTypes.push(rule.warningType);
          recoveredValues[rule.field] = val;
        }
        continue;
      }

      if (!isCriticalActive && this.isOutsideCriticalWithDeadband(val, th)) {
        recoveredTypes.push(rule.criticalType);
        recoveredValues[rule.field] = val;
      }
    }

    if (
      reading.ph !== null &&
      reading.ph !== undefined &&
      Number.isFinite(Number(reading.ph)) &&
      !activeTypes.has('WARNING_PH_DAILY_VARIATION')
    ) {
      recoveredTypes.push('WARNING_PH_DAILY_VARIATION');
      recoveredValues.ph = Number(reading.ph);
    }

    return { alertTypes: recoveredTypes, values: recoveredValues };
  }

  private isOutsideCriticalWithDeadband(val: number, th: ParameterThreshold): boolean {
    const deadband = th.criticalRecoveryDeadband ?? 0;
    if (th.criticalMin !== undefined && val < th.criticalMin + deadband) {
      return false;
    }
    if (th.criticalMax !== undefined && val > th.criticalMax - deadband) {
      return false;
    }
    return true;
  }

  private isOutsideWarningWithDeadband(val: number, th: ParameterThreshold): boolean {
    const deadband = th.warningRecoveryDeadband ?? 0;
    if (th.warningMin !== undefined && val < th.warningMin + deadband) {
      return false;
    }
    if (th.warningMax !== undefined && val > th.warningMax - deadband) {
      return false;
    }
    return true;
  }

  private async handleRecoveredAlerts(
    reading: TelemetryReading,
    violations: ThresholdViolation[],
  ): Promise<void> {
    const { alertTypes, values } = this.collectRecoveredAlerts(reading, violations);
    if (alertTypes.length === 0) {
      return;
    }

    await this.alertCooldownService.releaseAlertLocks(reading.pondId, alertTypes);
    await this.alertsService.autoResolveOpenAlerts(reading.pondId, alertTypes, {
      readingId: reading.id,
      values,
    });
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

    // 2. Kiểm tra trạng thái sự cố đang hoạt động (OPEN / ACKNOWLEDGED) trong CSDL.
    // Nếu sự cố vẫn chưa hồi phục và chưa được Resolve thì KHÔNG tạo Alert trùng và KHÔNG lặp lại Email/SMS
    // ngay cả khi cooldown 15 phút đã hết hạn hoặc server vừa restart mất bộ nhớ đệm in-memory.
    const existingActiveAlert = await this.alertRepository.findOne({
      where: {
        pondId: reading.pondId,
        type: violation.alertType,
        status: In([AlertStatus.OPEN, AlertStatus.ACKNOWLEDGED]),
      },
      order: { triggeredAt: 'DESC' },
    });

    if (!isFirstBreach || existingActiveAlert) {
      if (existingActiveAlert) {
        existingActiveAlert.message = violation.message;
        existingActiveAlert.metadata = {
          ...existingActiveAlert.metadata,
          latestValue: violation.currentValue,
          unit: violation.unit,
          lastBreachAt: new Date().toISOString(),
          readingId: reading.id,
          repeatCount: Number(existingActiveAlert.metadata?.repeatCount ?? 1) + 1,
        };
        await this.alertRepository.save(existingActiveAlert);
        this.logger.debug(
          `[AlertCooldown] Debounce ao ${reading.pondId} (${violation.alertType}): Sự cố vẫn đang mở (${existingActiveAlert.status}), đã cập nhật giá trị mới nhất (${violation.currentValue} ${violation.unit}), không gửi lặp email.`,
        );
      }
      return;
    }

    // 3. CHỈ KHI LÀ SỰ CỐ MỚI (hoặc đã hồi phục/đã được Resolve trước đó): Tạo alert mới + phát WS & Email realtime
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
        const wasOffline = device.status === DeviceStatus.OFFLINE;
        device.lastSeenAt = new Date();
        if (wasOffline) {
          device.status = DeviceStatus.ONLINE;
        }
        await this.deviceRepository.save(device);
        if (wasOffline && device.pondId) {
          await this.alertsService.autoResolveOpenAlerts(device.pondId, ['DEVICE_OFFLINE'], {
            deviceId: device.id,
          });
        }
      }
    } catch (err) {
      this.logger.error(`Không thể cập nhật heartbeat cho thiết bị ${deviceId}`, err);
    }
  }
}
