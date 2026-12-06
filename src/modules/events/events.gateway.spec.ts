import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../../database/entities/user.entity';
import { UserRole } from '../../database/entities/enums';
import { PondAccessService } from '../../common/guards/pond-access.service';
import { EventsGateway } from './events.gateway';

describe('EventsGateway', () => {
  let gateway: EventsGateway;
  let jwtService: { verifyAsync: jest.Mock };
  let userRepository: { findOne: jest.Mock };
  let pondAccessService: { findAssignedPondIds: jest.Mock; ensureCanAccess: jest.Mock };

  beforeEach(async () => {
    jwtService = { verifyAsync: jest.fn() };
    userRepository = { findOne: jest.fn() };
    pondAccessService = {
      findAssignedPondIds: jest.fn().mockResolvedValue([]),
      ensureCanAccess: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsGateway,
        { provide: JwtService, useValue: jwtService },
        {
          provide: ConfigService,
          useValue: { getOrThrow: jest.fn().mockReturnValue('test-secret') },
        },
        { provide: PondAccessService, useValue: pondAccessService },
        { provide: getRepositoryToken(User), useValue: userRepository },
      ],
    }).compile();

    gateway = module.get<EventsGateway>(EventsGateway);
  });

  it('joins role_admin room on connection for ADMIN and pond alert rooms for MANAGER/FARMER', async () => {
    jwtService.verifyAsync.mockResolvedValueOnce({ sub: 'admin-1' });
    userRepository.findOne.mockResolvedValueOnce({
      id: 'admin-1',
      role: UserRole.ADMIN,
      isActive: true,
      isAdminLocked: false,
      fullName: 'Admin',
    });

    const adminSocket = {
      id: 'sock-admin',
      handshake: { auth: { token: 'jwt-admin' }, query: {}, headers: {} },
      join: jest.fn(),
    } as any;

    await gateway.handleConnection(adminSocket);
    expect(adminSocket.join).toHaveBeenCalledWith('role_admin');

    jwtService.verifyAsync.mockResolvedValueOnce({ sub: 'farmer-1' });
    userRepository.findOne.mockResolvedValueOnce({
      id: 'farmer-1',
      role: UserRole.FARMER,
      isActive: true,
      isAdminLocked: false,
      fullName: 'Farmer',
    });
    pondAccessService.findAssignedPondIds.mockResolvedValueOnce(['pond-1', 'pond-2']);

    const farmerSocket = {
      id: 'sock-farmer',
      handshake: { auth: { token: 'jwt-farmer' }, query: {}, headers: {} },
      join: jest.fn(),
    } as any;

    await gateway.handleConnection(farmerSocket);
    expect(farmerSocket.join).toHaveBeenCalledWith('pond_alerts_pond-1');
    expect(farmerSocket.join).toHaveBeenCalledWith('pond_alerts_pond-2');
    expect(farmerSocket.join).not.toHaveBeenCalledWith('role_admin');
  });

  it('broadcasts alert:new and feeding:completed once via chained rooms without global server.emit', () => {
    const rooms: string[] = [];
    const roomEmit = jest.fn();
    const chain = {
      to: jest.fn((room: string) => {
        rooms.push(room);
        return chain;
      }),
      emit: roomEmit,
    };
    const globalEmit = jest.fn();
    gateway.server = {
      to: jest.fn((room: string) => {
        rooms.push(room);
        return chain;
      }),
      emit: globalEmit,
    } as any;

    gateway.broadcastAlert({ id: 'alert-1', pondId: 'pond-1', type: 'CRITICAL_TEMPERATURE' });

    expect(rooms).toEqual(['pond_pond-1', 'pond_alerts_pond-1', 'role_admin']);
    expect(roomEmit).toHaveBeenCalledTimes(1);
    expect(roomEmit).toHaveBeenCalledWith(
      'alert:new',
      expect.objectContaining({ id: 'alert-1', pondId: 'pond-1' }),
    );
    expect(globalEmit).not.toHaveBeenCalled();

    rooms.length = 0;
    roomEmit.mockClear();

    gateway.broadcastFeedingCompleted('pond-1', { recordId: 'rec-1', status: 'completed' });
    expect(rooms).toEqual(['pond_pond-1', 'pond_alerts_pond-1', 'role_admin']);
    expect(roomEmit).toHaveBeenCalledTimes(1);
    expect(roomEmit).toHaveBeenCalledWith(
      'feeding:completed',
      expect.objectContaining({ pondId: 'pond-1', recordId: 'rec-1' }),
    );
    expect(globalEmit).not.toHaveBeenCalled();
  });
});
