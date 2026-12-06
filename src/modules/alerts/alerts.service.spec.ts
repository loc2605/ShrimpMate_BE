import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Alert } from '../../database/entities/alert.entity';
import { AiRecommendation } from '../../database/entities/ai-recommendation.entity';
import { Pond } from '../../database/entities/pond.entity';
import { AlertSeverity, AlertStatus, UserRole } from '../../database/entities/enums';
import { PondAccessService } from '../../common/guards/pond-access.service';
import { EventsGateway } from '../events/events.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { AlertCooldownService } from './alert-cooldown.service';
import { AlertsService } from './alerts.service';

describe('AlertsService', () => {
  let service: AlertsService;
  let alertRepository: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let alertCooldownService: {
    getAquacultureRecommendation: jest.Mock;
    releaseAlertLock: jest.Mock;
    acquireNotificationLock: jest.Mock;
  };
  let pondAccessService: { ensureCanAccess: jest.Mock };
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
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(),
    };
    alertCooldownService = {
      getAquacultureRecommendation: jest.fn().mockReturnValue('Kiểm tra ao'),
      releaseAlertLock: jest.fn().mockResolvedValue(undefined),
      acquireNotificationLock: jest.fn().mockResolvedValue(true),
    };
    pondAccessService = {
      ensureCanAccess: jest.fn().mockResolvedValue(undefined),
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
          useValue: alertCooldownService,
        },
        { provide: PondAccessService, useValue: pondAccessService },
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

  it('releases cooldown lock and broadcasts update when resolving an alert manually', async () => {
    const existingAlert = {
      id: 'alert-temp-1',
      pondId: 'pond-1',
      type: 'CRITICAL_TEMPERATURE',
      severity: AlertSeverity.CRITICAL,
      status: AlertStatus.OPEN,
      message: 'Nhiệt độ nước cực đoan',
      triggeredAt: new Date('2026-12-01T09:00:00Z'),
      resolvedAt: null,
    };
    alertRepository.findOne.mockResolvedValueOnce(existingAlert);

    const updated = await service.resolveAlert('alert-temp-1', { id: 'user-1' } as any);

    expect(updated.status).toBe(AlertStatus.RESOLVED);
    expect(updated.resolvedAt).toBeInstanceOf(Date);
    expect(alertCooldownService.releaseAlertLock).toHaveBeenCalledWith(
      'pond-1',
      'CRITICAL_TEMPERATURE',
    );
    expect(eventsGateway.broadcastAlert).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'alert-temp-1', status: AlertStatus.RESOLVED }),
    );
  });

  it('auto-resolves matching OPEN alerts with recovery metadata and broadcasts updates', async () => {
    const openAlert = {
      id: 'alert-temp-1',
      pondId: 'pond-1',
      type: 'CRITICAL_TEMPERATURE',
      severity: AlertSeverity.CRITICAL,
      status: AlertStatus.OPEN,
      message: 'Nhiệt độ nước cực đoan: 17 °C',
      metadata: { parameter: 'temperatureC', currentValue: 17 },
    };
    alertRepository.find.mockResolvedValueOnce([openAlert]);
    alertRepository.findOne.mockResolvedValueOnce({
      ...openAlert,
      status: AlertStatus.RESOLVED,
      metadata: { ...openAlert.metadata, autoResolved: true },
    });

    const resolved = await service.autoResolveOpenAlerts(
      'pond-1',
      ['CRITICAL_TEMPERATURE', 'WARNING_TEMPERATURE'],
      { readingId: 'reading-ok', values: { temperatureC: 29 } },
    );

    expect(resolved).toHaveLength(1);
    expect(alertRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'alert-temp-1',
        status: AlertStatus.RESOLVED,
        metadata: expect.objectContaining({
          autoResolved: true,
          recoveryReadingId: 'reading-ok',
          recoveryValues: { temperatureC: 29 },
        }),
      }),
    );
    expect(eventsGateway.broadcastAlert).toHaveBeenCalledTimes(1);
  });

  it('still broadcasts WebSocket realtime but suppresses duplicate email when notification cooldown is active', async () => {
    alertCooldownService.acquireNotificationLock.mockResolvedValueOnce(false);
    alertRepository.findOne.mockResolvedValueOnce({
      id: 'alert-2',
      pondId: 'pond-1',
      deviceId: 'dev-1',
      type: 'DEVICE_OFFLINE',
      severity: AlertSeverity.WARNING,
      status: AlertStatus.OPEN,
      message: 'Thiết bị mất kết nối',
      triggeredAt: new Date('2026-12-01T09:00:00Z'),
    });

    await service.createAlert({
      pondId: 'pond-1',
      deviceId: 'dev-1',
      type: 'DEVICE_OFFLINE',
      severity: AlertSeverity.WARNING,
      message: 'Thiết bị mất kết nối',
    });

    expect(alertCooldownService.acquireNotificationLock).toHaveBeenCalledWith(
      'pond-1',
      'DEVICE_OFFLINE:dev-1',
      600,
    );
    expect(eventsGateway.broadcastAlert).toHaveBeenCalledTimes(1);
    expect(notificationsService.notifyAlert).not.toHaveBeenCalled();
  });

  it('computes alerts summary in a single aggregated SQL query', async () => {
    const qb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      setParameters: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue({
        total: '12',
        open: '3',
        acknowledged: '2',
        resolved: '7',
        critical: '4',
        warning: '6',
        monitoring: '2',
      }),
    };
    alertRepository.createQueryBuilder.mockReturnValueOnce(qb);

    const summary = await service.getAlertsSummary(
      { id: 'admin-1', role: UserRole.ADMIN } as any,
      'pond-1',
    );

    expect(qb.getRawOne).toHaveBeenCalledTimes(1);
    expect(summary).toEqual({
      total: 12,
      open: 3,
      acknowledged: 2,
      resolved: 7,
      bySeverity: { critical: 4, warning: 6, monitoring: 2 },
    });
  });

  it('does nothing in autoResolveOpenAlerts when no OPEN alerts exist', async () => {
    alertRepository.find.mockResolvedValueOnce([]);

    const resolved = await service.autoResolveOpenAlerts('pond-1', ['CRITICAL_TEMPERATURE']);

    expect(resolved).toEqual([]);
    expect(alertRepository.save).not.toHaveBeenCalled();
    expect(eventsGateway.broadcastAlert).not.toHaveBeenCalled();
  });
});
