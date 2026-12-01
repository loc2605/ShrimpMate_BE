import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Alert } from '../../database/entities/alert.entity';
import { AiRecommendation } from '../../database/entities/ai-recommendation.entity';
import { Pond } from '../../database/entities/pond.entity';
import { AlertSeverity, AlertStatus } from '../../database/entities/enums';
import { PondAccessService } from '../../common/guards/pond-access.service';
import { EventsGateway } from '../events/events.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { AlertCooldownService } from './alert-cooldown.service';
import { AlertsService } from './alerts.service';

describe('AlertsService', () => {
  let service: AlertsService;
  let alertRepository: { create: jest.Mock; save: jest.Mock; findOne: jest.Mock };
  let notificationsService: { notifyAlert: jest.Mock };
  let eventsGateway: { broadcastAlert: jest.Mock };

  beforeEach(async () => {
    alertRepository = {
      create: jest.fn((data) => ({ id: 'alert-1', ...data })),
      save: jest.fn(async (entity) => entity),
      findOne: jest.fn(async () => ({
        id: 'alert-1',
        pondId: 'pond-1',
        type: 'AUTO_FEEDING_BLOCKED',
        severity: AlertSeverity.WARNING,
        status: AlertStatus.OPEN,
        message: 'Cữ ăn bị chặn',
        triggeredAt: new Date('2026-12-01T09:00:00Z'),
      })),
    };
    notificationsService = {
      notifyAlert: jest.fn().mockResolvedValue(undefined),
    };
    eventsGateway = {
      broadcastAlert: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AlertsService,
        { provide: getRepositoryToken(Alert), useValue: alertRepository },
        {
          provide: getRepositoryToken(Pond),
          useValue: { findOne: jest.fn().mockResolvedValue({ id: 'pond-1', name: 'Ao 1' }) },
        },
        {
          provide: getRepositoryToken(AiRecommendation),
          useValue: {
            create: jest.fn((data) => data),
            save: jest.fn(async (data) => ({ id: 'ai-rec-1', ...data })),
          },
        },
        {
          provide: AlertCooldownService,
          useValue: { getAquacultureRecommendation: jest.fn().mockReturnValue('Kiểm tra ao') },
        },
        { provide: PondAccessService, useValue: {} },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: EventsGateway, useValue: eventsGateway },
      ],
    }).compile();

    service = module.get<AlertsService>(AlertsService);
  });

  it.each([AlertSeverity.MONITORING, AlertSeverity.WARNING, AlertSeverity.CRITICAL])(
    'sends email notification for severity %s without double-broadcasting WS',
    async (severity) => {
      alertRepository.findOne.mockResolvedValueOnce({
        id: 'alert-1',
        pondId: 'pond-1',
        type: 'AUTO_FEEDING_BLOCKED',
        severity,
        status: AlertStatus.OPEN,
        message: 'Test alert',
        triggeredAt: new Date('2026-12-01T09:00:00Z'),
      });

      await service.createAlert({
        pondId: 'pond-1',
        type: 'AUTO_FEEDING_BLOCKED',
        severity,
        message: 'Test alert',
      });

      expect(eventsGateway.broadcastAlert).toHaveBeenCalledTimes(1);
      expect(notificationsService.notifyAlert).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'alert-1', severity }),
        { broadcast: false },
      );
    },
  );
});
