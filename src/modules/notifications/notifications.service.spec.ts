import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Alert } from '../../database/entities/alert.entity';
import { FarmerAssignment } from '../../database/entities/farmer-assignment.entity';
import { Pond } from '../../database/entities/pond.entity';
import { User } from '../../database/entities/user.entity';
import { AlertSeverity, AlertStatus } from '../../database/entities/enums';
import { EventsGateway } from '../events/events.gateway';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let sendMailMock: jest.Mock;
  let eventsGateway: { broadcastAlert: jest.Mock };

  beforeEach(async () => {
    eventsGateway = { broadcastAlert: jest.fn() };

    const configValues: Record<string, unknown> = {
      'mail.smtpHost': 'smtp.example.com',
      'mail.smtpPort': 587,
      'mail.smtpSecure': false,
      'mail.smtpUser': 'user@example.com',
      'mail.smtpPass': 'secret',
      'mail.smtpFrom': 'noreply@shrimpmate.local',
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: unknown) =>
              key in configValues ? configValues[key] : defaultValue,
            ),
          },
        },
        {
          provide: getRepositoryToken(Pond),
          useValue: {
            findOne: jest.fn().mockResolvedValue({
              id: 'pond-1',
              name: 'Ao 1',
              code: 'POND-01',
              farmId: 'farm-1',
              farm: { id: 'farm-1', name: 'Trại A', ownerId: 'owner-1' },
            }),
          },
        },
        {
          provide: getRepositoryToken(User),
          useValue: {
            findOne: jest.fn().mockResolvedValue({
              id: 'owner-1',
              email: 'manager@example.com',
              phoneNumber: '0901234567',
              fullName: 'Quản lý A',
              isActive: true,
            }),
          },
        },
        {
          provide: getRepositoryToken(FarmerAssignment),
          useValue: {
            find: jest.fn().mockResolvedValue([
              {
                farmer: {
                  id: 'farmer-1',
                  email: 'farmer@example.com',
                  phoneNumber: '0907654321',
                  fullName: 'Nông dân B',
                  isActive: true,
                },
              },
            ]),
          },
        },
        { provide: EventsGateway, useValue: eventsGateway },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
    sendMailMock = jest.fn().mockResolvedValue({ messageId: 'msg-1' });
    (service as any).transporter = { sendMail: sendMailMock };
  });

  it('sends email to owner and assigned farmer for WARNING alerts without broadcasting when broadcast=false', async () => {
    const alert = {
      id: 'alert-1',
      pondId: 'pond-1',
      type: 'AUTO_FEEDING_BLOCKED',
      severity: AlertSeverity.WARNING,
      status: AlertStatus.OPEN,
      message: 'Dữ liệu cảm biến quá cũ',
      triggeredAt: new Date('2026-12-01T09:00:00Z'),
      metadata: { actionRecommendation: 'Kiểm tra lại trạm cảm biến' },
    } as unknown as Alert;

    const smsSpy = jest.spyOn(service as any, 'sendEmergencySms').mockResolvedValue(undefined);

    await service.notifyAlert(alert, { broadcast: false });

    expect(eventsGateway.broadcastAlert).not.toHaveBeenCalled();
    expect(sendMailMock).toHaveBeenCalledTimes(2);
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'manager@example.com',
        subject: '[CẢNH BÁO] Ao 1 (POND-01) - Dữ liệu cảm biến quá cũ',
      }),
    );
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'farmer@example.com',
      }),
    );
    expect(smsSpy).not.toHaveBeenCalled();
  });

  it('sends both email and SMS for CRITICAL alerts', async () => {
    const alert = {
      id: 'alert-2',
      pondId: 'pond-1',
      type: 'CRITICAL_DO_LOW',
      severity: AlertSeverity.CRITICAL,
      status: AlertStatus.OPEN,
      message: 'DO xuống thấp nguy cấp',
      triggeredAt: new Date('2026-12-01T09:00:00Z'),
    } as unknown as Alert;

    const smsSpy = jest.spyOn(service as any, 'sendEmergencySms').mockResolvedValue(undefined);

    await service.notifyAlert(alert, { broadcast: false });

    expect(sendMailMock).toHaveBeenCalledTimes(2);
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: '[CẢNH BÁO NGUY CẤP] Ao 1 (POND-01) - DO xuống thấp nguy cấp',
      }),
    );
    expect(smsSpy).toHaveBeenCalledTimes(2);
  });
});
