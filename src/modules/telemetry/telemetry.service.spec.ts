import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PondAccessService } from '../../common/guards/pond-access.service';
import { Pond } from '../../database/entities/pond.entity';
import { TelemetryReading } from '../../database/entities/telemetry-reading.entity';
import { EventsGateway } from '../events/events.gateway';
import { TelemetryThresholdService } from './telemetry-threshold.service';
import { TelemetryService } from './telemetry.service';

describe('TelemetryService (Idempotency & Maintenance Suppression)', () => {
  let service: TelemetryService;
  let readingRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let pondRepository: { findOne: jest.Mock };
  let telemetryThresholdService: { checkThresholds: jest.Mock };
  let eventsGateway: { broadcastTelemetry: jest.Mock };

  beforeEach(async () => {
    readingRepository = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ id: 'reading-new', ...data })),
      save: jest.fn(async (entity) => entity),
    };
    pondRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 'pond-1', name: 'Ao 1' }),
    };
    telemetryThresholdService = {
      checkThresholds: jest.fn().mockResolvedValue([]),
    };
    eventsGateway = {
      broadcastTelemetry: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelemetryService,
        { provide: getRepositoryToken(TelemetryReading), useValue: readingRepository },
        { provide: getRepositoryToken(Pond), useValue: pondRepository },
        { provide: PondAccessService, useValue: { ensureCanAccess: jest.fn() } },
        { provide: TelemetryThresholdService, useValue: telemetryThresholdService },
        { provide: EventsGateway, useValue: eventsGateway },
      ],
    }).compile();

    service = module.get(TelemetryService);
  });

  it('stores new telemetry with messageId and returns stored ingestStatus', async () => {
    readingRepository.findOne.mockResolvedValueOnce(null);

    const result = await service.recordTelemetry('pond-1', {
      deviceId: 'dev-1',
      messageId: 'sensA26-6',
      dissolvedOxygenMgL: 5.4,
    });

    expect(readingRepository.save).toHaveBeenCalledTimes(1);
    expect(eventsGateway.broadcastTelemetry).toHaveBeenCalledTimes(1);
    expect(telemetryThresholdService.checkThresholds).toHaveBeenCalledTimes(1);
    expect(result).toEqual(
      expect.objectContaining({
        id: 'reading-new',
        messageId: 'sensA26-6',
        duplicate: false,
        ingestStatus: 'stored',
      }),
    );
  });

  it('returns duplicate without re-inserting or alerting when messageId already exists', async () => {
    const existing = {
      id: 'reading-existing',
      pondId: 'pond-1',
      deviceId: 'dev-1',
      messageId: 'sensA26-6',
      dissolvedOxygenMgL: 3.1,
    };
    readingRepository.findOne.mockResolvedValueOnce(existing);

    const result = await service.recordTelemetry('pond-1', {
      deviceId: 'dev-1',
      messageId: 'sensA26-6',
      dissolvedOxygenMgL: 3.1,
      isBuffered: true,
    });

    expect(readingRepository.save).not.toHaveBeenCalled();
    expect(eventsGateway.broadcastTelemetry).not.toHaveBeenCalled();
    expect(telemetryThresholdService.checkThresholds).not.toHaveBeenCalled();
    expect(result).toEqual(
      expect.objectContaining({
        id: 'reading-existing',
        duplicate: true,
        ingestStatus: 'duplicate',
        violationsCount: 0,
      }),
    );
  });

  it('stores telemetry and broadcasts realtime update but skips threshold alerts when skipThresholdCheck is true', async () => {
    const result = await service.recordTelemetry(
      'pond-1',
      {
        deviceId: 'dev-maint',
        dissolvedOxygenMgL: 1.8,
      },
      undefined,
      { skipThresholdCheck: true },
    );

    expect(readingRepository.save).toHaveBeenCalledTimes(1);
    expect(eventsGateway.broadcastTelemetry).toHaveBeenCalledTimes(1);
    expect(telemetryThresholdService.checkThresholds).not.toHaveBeenCalled();
    expect(result.violationsCount).toBe(0);
  });
});
