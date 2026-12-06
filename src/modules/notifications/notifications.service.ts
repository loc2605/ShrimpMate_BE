import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import nodemailer, { type Transporter } from 'nodemailer';
import { Alert } from '../../database/entities/alert.entity';
import { AlertSeverity } from '../../database/entities/enums';
import { Pond } from '../../database/entities/pond.entity';
import { User } from '../../database/entities/user.entity';
import { FarmerAssignment } from '../../database/entities/farmer-assignment.entity';
import { normalizePhoneNumber } from '../../common/utils/phone.util';
import { EventsGateway } from '../events/events.gateway';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly transporter: Transporter | null = null;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(Pond)
    private readonly pondRepository: Repository<Pond>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(FarmerAssignment)
    private readonly assignmentRepository: Repository<FarmerAssignment>,
    private readonly eventsGateway: EventsGateway,
  ) {
    const host = this.configService.get<string>('mail.smtpHost');
    if (host) {
      const port = this.configService.get<number>('mail.smtpPort', 587);
      const secure = this.configService.get<boolean>('mail.smtpSecure', port === 465);
      const user = this.configService.get<string>('mail.smtpUser');
      const pass = this.configService.get<string>('mail.smtpPass');

      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: user && pass ? { user, pass } : undefined,
      });
      this.logger.log(`NotificationsService đã khởi tạo kết nối SMTP tại ${host}:${port}`);
    } else {
      this.logger.warn('Chưa cấu hình SMTP_HOST. Thông báo email sẽ chỉ được ghi log.');
    }
  }

  /**
   * Phát thông báo cảnh báo cho mọi mức độ (MONITORING, WARNING, CRITICAL).
   * Email được gửi cho tất cả cảnh báo; SMS chỉ gửi khi mức độ CRITICAL.
   */
  async notifyAlert(alert: Alert, options?: { broadcast?: boolean }) {
    const shouldBroadcast = options?.broadcast ?? true;
    if (shouldBroadcast) {
      this.eventsGateway.broadcastAlert({
        id: alert.id,
        pondId: alert.pondId,
        type: alert.type,
        severity: alert.severity,
        message: alert.message,
        status: alert.status,
        triggeredAt: alert.triggeredAt,
      });
    }

    // Tìm thông tin ao và trang trại
    const pond = await this.pondRepository.findOne({
      where: { id: alert.pondId },
      relations: { farm: true },
    });

    if (!pond) {
      this.logger.warn(`Không tìm thấy ao ${alert.pondId} để gửi thông báo cảnh báo`);
      return;
    }

    const farmName = pond.farm?.name || 'Trang trại';
    const pondName = `${pond.name} (${pond.code})`;

    // Tìm danh sách người nhận song song (Chủ trang trại + Các Farmer phụ trách ao/trại này)
    const recipientUsers = new Map<string, User>();
    const [owner, assignments] = await Promise.all([
      pond.farm?.ownerId
        ? this.userRepository.findOne({ where: { id: pond.farm.ownerId } })
        : Promise.resolve(null),
      this.assignmentRepository.find({
        where: [
          { pondId: pond.id },
          { farmId: pond.farmId, pondId: IsNull() },
        ],
        relations: { farmer: true },
      }),
    ]);

    if (owner && owner.isActive) {
      recipientUsers.set(owner.id, owner);
    }

    for (const a of assignments) {
      if (a.farmer && a.farmer.isActive) {
        recipientUsers.set(a.farmer.id, a.farmer);
      }
    }

    const recipients = Array.from(recipientUsers.values());
    if (recipients.length === 0) {
      this.logger.warn(`Không tìm thấy quản lý hoặc người nuôi nào nhận thông báo cho ao ${pondName}`);
      return;
    }

    const isCritical = alert.severity === AlertSeverity.CRITICAL;
    this.logger.log(
      `[ALERT NOTIFICATION] Gửi email (severity=${alert.severity}${isCritical ? ', kèm SMS' : ''}) tới ${recipients.length} người nhận cho ao ${pondName}: ${alert.message}`,
    );

    // Gửi Email & SMS song song cho tất cả người nhận (không để 1 SMTP chậm/lỗi chặn các người nhận khác)
    const deliveryTasks: Promise<void>[] = [];
    for (const recipient of recipients) {
      if (recipient.email) {
        deliveryTasks.push(
          this.sendAlertEmail(recipient.email, recipient.fullName, farmName, pondName, alert),
        );
      }

      if (isCritical && recipient.phoneNumber) {
        deliveryTasks.push(
          this.sendEmergencySms(recipient.phoneNumber, recipient.fullName, pondName, alert),
        );
      }
    }

    await Promise.allSettled(deliveryTasks);
  }

  /**
   * Phát thông báo khẩn cấp khi có Alert mức độ CRITICAL hoặc sự cố vận hành
   */
  async notifyCriticalAlert(alert: Alert) {
    return this.notifyAlert(alert, { broadcast: true });
  }

  /**
   * Chuyển đổi mã loại sự cố sang tiếng Việt thân thiện, chuyên nghiệp
   */
  private formatAlertTypeName(type: string): string {
    const alertTypeMap: Record<string, string> = {
      CRITICAL_PH_OUT_OF_RANGE: 'Độ pH vượt ngưỡng nguy cấp',
      WARNING_PH_ABNORMAL: 'Độ pH bất thường',
      CRITICAL_DO_LOW: 'Oxy hòa tan (DO) tụt nguy cấp',
      WARNING_DO_LOW: 'Oxy hòa tan (DO) ở mức thấp',
      CRITICAL_TEMPERATURE: 'Nhiệt độ nước vượt ngưỡng nguy hiểm',
      WARNING_TEMPERATURE: 'Nhiệt độ nước biến động bất thường',
      CRITICAL_AMMONIA_HIGH: 'Nồng độ khí độc NH₃/TAN quá cao',
      WARNING_AMMONIA_HIGH: 'Nồng độ khí độc NH₃/TAN tăng cao',
      CRITICAL_SALINITY: 'Độ mặn vượt ngưỡng cho phép',
      WARNING_SALINITY: 'Độ mặn biến động bất thường',
      CRITICAL_TURBIDITY_HIGH: 'Độ đục của nước quá cao',
      WARNING_TURBIDITY_HIGH: 'Độ đục của nước tăng cao',
      AUTO_FEEDING_BLOCKED: 'Chặn lịch cho ăn tự động',
      FEEDER_OFFLINE_BLOCKED: 'Hủy cữ ăn do máy cho ăn mất kết nối',
      FEEDING_SAFETY_BLOCKED: 'Chặn lệnh cho ăn do vi phạm an toàn',
      DEVICE_OFFLINE: 'Mất kết nối thiết bị phần cứng',
      DEVICE_ERROR: 'Sự cố thiết bị phần cứng',
      EMERGENCY_STOP: 'Kích hoạt dừng khẩn cấp',
    };

    return alertTypeMap[type] || type.replace(/_/g, ' ');
  }

  private getSeverityEmailMeta(severity: AlertSeverity) {
    switch (severity) {
      case AlertSeverity.CRITICAL:
        return {
          subjectTag: '[CẢNH BÁO NGUY CẤP]',
          headerTitle: 'CẢNH BÁO NGUY CẤP: SỰ CỐ AO TÔM',
          introText: 'Hệ thống SCADA ShrimpMate vừa phát hiện sự cố nghiêm trọng vượt ngưỡng an toàn:',
          footerNote:
            'Đề nghị Quản lý và Kỹ thuật viên kiểm tra ao ngay lập tức (bật quạt oxy / xử lý nguồn nước) để tránh rủi ro cho đàn tôm!',
          accentColor: '#BA1A1A',
          bgColor: '#FFF8F5',
          borderColor: '#FFCDD2',
          rowAltColor: '#FFE8E5',
        };
      case AlertSeverity.WARNING:
        return {
          subjectTag: '[CẢNH BÁO]',
          headerTitle: 'CẢNH BÁO VẬN HÀNH & MÔI TRƯỜNG AO TÔM',
          introText: 'Hệ thống SCADA ShrimpMate vừa ghi nhận cảnh báo cần lưu ý:',
          footerNote:
            'Đề nghị Quản lý và Kỹ thuật viên kiểm tra trạng thái ao nuôi và thiết bị để xử lý kịp thời.',
          accentColor: '#D97706',
          bgColor: '#FFFBEB',
          borderColor: '#FDE68A',
          rowAltColor: '#FEF3C7',
        };
      default:
        return {
          subjectTag: '[THÔNG BÁO GIÁM SÁT]',
          headerTitle: 'THÔNG BÁO GIÁM SÁT HỆ THỐNG AO TÔM',
          introText: 'Hệ thống SCADA ShrimpMate vừa ghi nhận thông tin giám sát mới:',
          footerNote: 'Hệ thống gửi thông báo để bạn nắm bắt kịp thời tình hình ao nuôi.',
          accentColor: '#0284C7',
          bgColor: '#F0F9FF',
          borderColor: '#BAE6FD',
          rowAltColor: '#E0F2FE',
        };
    }
  }

  /**
   * Gửi Email thông báo cảnh báo / sự cố ao nuôi
   */
  private async sendAlertEmail(
    email: string,
    recipientName: string,
    farmName: string,
    pondName: string,
    alert: Alert,
  ) {
    const from = this.configService.get<string>('mail.smtpFrom', 'noreply@shrimpmate.local');
    const sender = from.includes('<') ? from : `"ShrimpMate Cảnh Báo" <${from}>`;
    const alertTypeVi = this.formatAlertTypeName(alert.type);
    const meta = this.getSeverityEmailMeta(alert.severity);
    const actionRecommendation =
      (alert.metadata?.actionRecommendation as string) ||
      alert.aiRecommendation?.explanation ||
      '';

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 2px solid ${meta.accentColor}; border-radius: 12px; overflow: hidden;">
        <div style="background-color: ${meta.accentColor}; color: white; padding: 16px; text-align: center;">
          <h2 style="margin: 0; font-size: 20px;">${meta.headerTitle}</h2>
        </div>
        <div style="padding: 20px; background-color: ${meta.bgColor};">
          <p>Kính gửi: <strong>${recipientName}</strong>,</p>
          <p>${meta.introText}</p>
          <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
            <tr style="background: ${meta.rowAltColor};">
              <td style="padding: 8px; border: 1px solid ${meta.borderColor}; font-weight: bold;">Trang trại:</td>
              <td style="padding: 8px; border: 1px solid ${meta.borderColor};">${farmName}</td>
            </tr>
            <tr>
              <td style="padding: 8px; border: 1px solid ${meta.borderColor}; font-weight: bold;">Ao nuôi:</td>
              <td style="padding: 8px; border: 1px solid ${meta.borderColor};">${pondName}</td>
            </tr>
            <tr style="background: ${meta.rowAltColor};">
              <td style="padding: 8px; border: 1px solid ${meta.borderColor}; font-weight: bold;">Loại sự cố:</td>
              <td style="padding: 8px; border: 1px solid ${meta.borderColor}; color: ${meta.accentColor}; font-weight: bold;">${alertTypeVi}</td>
            </tr>
            <tr>
              <td style="padding: 8px; border: 1px solid ${meta.borderColor}; font-weight: bold;">Nội dung cảnh báo:</td>
              <td style="padding: 8px; border: 1px solid ${meta.borderColor};">${alert.message}</td>
            </tr>
            ${
              actionRecommendation
                ? `<tr style="background: #FEF3C7;">
                    <td style="padding: 8px; border: 1px solid #FDE68A; font-weight: bold; color: #92400E;">Khuyến nghị can thiệp (AI SCADA):</td>
                    <td style="padding: 8px; border: 1px solid #FDE68A; color: #92400E; font-weight: bold;">${actionRecommendation}</td>
                  </tr>`
                : ''
            }
            <tr style="background: ${meta.rowAltColor};">
              <td style="padding: 8px; border: 1px solid ${meta.borderColor}; font-weight: bold;">Thời điểm phát hiện:</td>
              <td style="padding: 8px; border: 1px solid ${meta.borderColor};">${new Date(alert.triggeredAt).toLocaleString('vi-VN')}</td>
            </tr>
          </table>
          <p style="color: ${meta.accentColor}; font-weight: bold;">${meta.footerNote}</p>
        </div>
        <div style="background: #F1F5F9; padding: 12px; text-align: center; font-size: 12px; color: #64748B;">
          Thông báo tự động từ Hệ thống SCADA Giám Sát & Điều Khiển Tôm ShrimpMate.
        </div>
      </div>
    `;

    const subject = `${meta.subjectTag} ${pondName} - ${alert.message}`;

    if (!this.transporter) {
      this.logger.warn(`[DEV LOG EMAIL] Tới: ${email} | Tiêu đề: ${subject}`);
      return;
    }

    try {
      await this.transporter.sendMail({
        from: sender,
        to: email,
        subject,
        html: htmlContent,
      });
      this.logger.log(`Đã gửi email thông báo tới ${email} cho ao ${pondName}`);
    } catch (err) {
      this.logger.error(`Gửi email thông báo thất bại tới ${email}`, err);
    }
  }

  /**
   * Gửi SMS cảnh báo nguy cấp qua eSMS.vn
   */
  private async sendEmergencySms(
    phoneNumber: string,
    recipientName: string,
    pondName: string,
    alert: Alert,
  ) {
    const normalizedPhone = normalizePhoneNumber(phoneNumber);
    const apiKey = this.configService.get<string>('esms.apiKey');
    const secretKey = this.configService.get<string>('esms.secretKey');
    const brandname = this.configService.get<string>('esms.brandname', 'Baotrixemay');
    const smsType = this.configService.get<string>('esms.smsType', '2');

    // Cắt ngắn thông điệp SMS không dấu để đảm bảo tương thích nhà mạng
    const alertTypeVi = this.formatAlertTypeName(alert.type);
    const actionRecommendation =
      (alert.metadata?.actionRecommendation as string) ||
      alert.aiRecommendation?.explanation ||
      '';

    const stripAccents = (str: string) =>
      str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D');

    const recText = actionRecommendation
      ? ` KHUYEN NGHI: ${stripAccents(actionRecommendation)}`
      : ' Vui long kiem tra ao ngay!';

    const shortMessage = `[ShrimpMate] CANH BAO NGUY CAP tai ${pondName}: ${alertTypeVi}.${recText}`;

    this.logger.log(`[SMS CẢNH BÁO] Tới: ${normalizedPhone} (${recipientName}) | Nội dung: ${shortMessage}`);

    if (!apiKey || !secretKey) {
      return;
    }

    try {
      const payload: Record<string, string> = {
        ApiKey: apiKey,
        SecretKey: secretKey,
        Phone: normalizedPhone,
        Content: shortMessage,
        SmsType: smsType,
        IsUnicode: '0',
      };

      if (smsType !== '8' && brandname) {
        payload.Brandname = brandname;
      }

      const response = await fetch(
        'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );

      const data = (await response.json()) as { CodeResult?: string; ErrorMessage?: string; SMSID?: string };
      if (data.CodeResult === '100') {
        this.logger.log(`Đã gửi SMS cảnh báo thành công tới ${normalizedPhone} (SMSID: ${data.SMSID})`);
      } else {
        this.logger.warn(`eSMS phản hồi mã ${data.CodeResult}: ${data.ErrorMessage}`);
      }
    } catch (err) {
      this.logger.error(`Lỗi gửi SMS qua eSMS tới ${normalizedPhone}`, err);
    }
  }
}
