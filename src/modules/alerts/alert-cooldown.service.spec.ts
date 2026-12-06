import { ConfigService } from '@nestjs/config';
import { AlertCooldownService } from './alert-cooldown.service';

describe('AlertCooldownService', () => {
  let service: AlertCooldownService;

  beforeEach(() => {
    const configService = {
      get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
    } as unknown as ConfigService;

    service = new AlertCooldownService(configService);
  });

  it('allows immediate re-acquisition after releaseAlertLock in in-memory mode', async () => {
    expect(await service.acquireAlertLock('pond-1', 'CRITICAL_TEMPERATURE', 900)).toBe(true);
    expect(await service.acquireAlertLock('pond-1', 'CRITICAL_TEMPERATURE', 900)).toBe(false);

    await service.releaseAlertLock('pond-1', 'CRITICAL_TEMPERATURE');

    expect(await service.acquireAlertLock('pond-1', 'CRITICAL_TEMPERATURE', 900)).toBe(true);
  });

  it('releases multiple deduplicated keys in both Redis and in-memory store', async () => {
    const redisDel = jest.fn().mockResolvedValue(2);
    const redisSet = jest.fn().mockResolvedValue('OK');

    // Seed an in-memory lock before Redis is marked connected
    expect(await service.acquireAlertLock('pond-1', 'CRITICAL_TEMPERATURE', 900)).toBe(true);

    (service as unknown as { isRedisConnected: boolean; redisClient: unknown }).isRedisConnected =
      true;
    (service as unknown as { isRedisConnected: boolean; redisClient: unknown }).redisClient = {
      set: redisSet,
      del: redisDel,
    };

    await service.releaseAlertLocks('pond-1', [
      'CRITICAL_TEMPERATURE',
      'WARNING_TEMPERATURE',
      'CRITICAL_TEMPERATURE',
    ]);

    expect(redisDel).toHaveBeenCalledWith(
      'alert:cooldown:pond-1:CRITICAL_TEMPERATURE',
      'alert:cooldown:pond-1:WARNING_TEMPERATURE',
    );

    // If Redis disconnects afterwards, in-memory entry must also have been cleared
    (service as unknown as { isRedisConnected: boolean }).isRedisConnected = false;
    expect(await service.acquireAlertLock('pond-1', 'CRITICAL_TEMPERATURE', 900)).toBe(true);
  });

  it('keeps notification cooldown independent from releaseAlertLock and allows ttl <= 0', async () => {
    expect(await service.acquireAlertLock('pond-1', 'CRITICAL_TEMPERATURE', 900)).toBe(true);
    expect(await service.acquireNotificationLock('pond-1', 'CRITICAL_TEMPERATURE', 60)).toBe(true);
    expect(await service.acquireNotificationLock('pond-1', 'CRITICAL_TEMPERATURE', 60)).toBe(false);

    // Releasing alert lock on recovery must NOT wipe the email anti-burst lock
    await service.releaseAlertLock('pond-1', 'CRITICAL_TEMPERATURE');
    expect(await service.acquireAlertLock('pond-1', 'CRITICAL_TEMPERATURE', 900)).toBe(true);
    expect(await service.acquireNotificationLock('pond-1', 'CRITICAL_TEMPERATURE', 60)).toBe(false);

    // ttl <= 0 disables notification throttling
    expect(await service.acquireNotificationLock('pond-1', 'CRITICAL_TEMPERATURE', 0)).toBe(true);
  });
});
