import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomInt, randomUUID } from 'crypto';
import type { SignOptions } from 'jsonwebtoken';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from '../../database/entities/user.entity';
import { UserRole } from '../../database/entities/enums';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { PasswordResetOtp } from '../../database/entities/password-reset-otp.entity';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { OtpDeliveryService } from './otp-delivery.service';
import { TokenBlacklistService } from './token-blacklist.service';
import { isEmailIdentifier, normalizePhoneNumber } from '../../common/utils/phone.util';

type SafeUser = Omit<User, 'passwordHash' | 'refreshTokenHash'>;

const PASSWORD_RESET_SUCCESS_MESSAGE =
  'Nếu tài khoản tồn tại trong hệ thống, mã OTP đã được gửi. Vui lòng kiểm tra email/SMS hoặc liên hệ quản trị viên.';
const INVALID_OTP_MESSAGE = 'Mã OTP không hợp lệ hoặc đã hết hạn';
const INVALID_CREDENTIALS_MESSAGE = 'Email/số điện thoại hoặc mật khẩu không đúng';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectRepository(PasswordResetOtp) private readonly passwordResetOtpRepository: Repository<PasswordResetOtp>,
    private readonly otpDeliveryService: OtpDeliveryService,
    private readonly tokenBlacklistService: TokenBlacklistService,
  ) { }

  async register(registerDto: RegisterDto) {
    const email = registerDto.email.trim().toLowerCase();
    const phoneNumber = normalizePhoneNumber(registerDto.phoneNumber);
    await this.ensureUniqueEmail(email);
    await this.ensureUniquePhoneNumber(phoneNumber);

    const passwordHash = await bcrypt.hash(registerDto.password, 12);
    const user = this.userRepository.create({
      email,
      phoneNumber,
      passwordHash,
      fullName: registerDto.fullName.trim(),
      role: UserRole.MANAGER,
      isActive: true,
      mustChangePassword: false,
    });

    const savedUser = await this.userRepository.save(user);
    return this.createAuthResponse(savedUser);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.findUser(userId);
    if (dto.fullName) {
      user.fullName = dto.fullName.trim();
    }
    if (dto.phoneNumber) {
      const phoneNumber = normalizePhoneNumber(dto.phoneNumber);
      if (phoneNumber !== user.phoneNumber) {
        await this.ensureUniquePhoneNumber(phoneNumber);
        user.phoneNumber = phoneNumber;
      }
    }
    await this.userRepository.save(user);
    return this.toSafeUser(user);
  }

  async login(loginDto: LoginDto) {
    const trimmedIdentifier = loginDto.identifier.trim();

    // 1. Kiểm tra trạng thái khóa (Lockout) do brute-force
    const lockout = await this.tokenBlacklistService.checkLockout(trimmedIdentifier);
    if (lockout.isLocked) {
      throw new ForbiddenException(lockout.message);
    }

    const user = await this.findUserByIdentifier(trimmedIdentifier);

    if (user && user.isAdminLocked) {
      throw new ForbiddenException(
        'Tài khoản đang trong trạng thái ACCOUNT_PENDING_ADMIN_UNLOCK do nhập sai quá nhiều lần. Vui lòng liên hệ Admin để mở khóa.',
      );
    }

    if (!user || !user.isActive || !(await bcrypt.compare(loginDto.password, user.passwordHash))) {
      const failedStatus = await this.tokenBlacklistService.recordFailedLogin(trimmedIdentifier);
      if (failedStatus.isLocked) {
        if (failedStatus.lockType === 'ADMIN' && user) {
          user.isAdminLocked = true;
          user.tokenVersion = (user.tokenVersion || 0) + 1;
          user.refreshTokenHash = null;
          await this.userRepository.save(user);
        }
        throw new ForbiddenException(failedStatus.message);
      }
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    // Đăng nhập thành công -> Reset số lần sai
    await this.tokenBlacklistService.resetFailedAttempts(trimmedIdentifier);
    return this.createAuthResponse(user);
  }

  async refreshToken(refreshToken: string) {
    let payload: { sub: string; type?: string; tokenVersion?: number };
    try {
      payload = await this.jwtService.verifyAsync<{
        sub: string;
        type?: string;
        tokenVersion?: number;
      }>(refreshToken, {
        secret: this.configService.getOrThrow<string>('auth.refreshTokenSecret'),
      });
    } catch {
      throw new UnauthorizedException('Refresh token không hợp lệ hoặc đã hết hạn');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Token không phải refresh token');
    }

    const user = await this.userRepository.findOne({ where: { id: payload.sub } });
    if (
      !user ||
      !user.isActive ||
      !user.refreshTokenHash ||
      !(await bcrypt.compare(refreshToken, user.refreshTokenHash))
    ) {
      throw new UnauthorizedException('Refresh token không hợp lệ');
    }

    if (user.isAdminLocked) {
      throw new ForbiddenException(
        'Tài khoản đang trong trạng thái ACCOUNT_PENDING_ADMIN_UNLOCK do nhập sai quá nhiều lần. Vui lòng liên hệ Admin để mở khóa.',
      );
    }

    if (
      payload.tokenVersion !== undefined &&
      user.tokenVersion !== undefined &&
      payload.tokenVersion < user.tokenVersion
    ) {
      throw new UnauthorizedException('Phiên làm việc đã hết hiệu lực, vui lòng đăng nhập lại');
    }

    return this.createAuthResponse(user);
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.findUserByIdentifier(dto.identifier);

    if (!user?.isActive) {
      return { message: PASSWORD_RESET_SUCCESS_MESSAGE };
    }

    const issued = await this.issuePasswordResetOtp(user, dto.identifier);
    if (!issued) {
      return { message: PASSWORD_RESET_SUCCESS_MESSAGE };
    }

    return { message: PASSWORD_RESET_SUCCESS_MESSAGE };
  }

  async verifyResetOtp(dto: VerifyOtpDto) {
    const user = await this.findUserByIdentifier(dto.identifier);

    if (!user?.isActive) {
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    const otpRecord = await this.passwordResetOtpRepository.findOne({
      where: {
        userId: user.id,
        usedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      order: { createdAt: 'DESC' },
    });

    if (!otpRecord) {
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    const maxAttempts = this.configService.get<number>('auth.passwordReset.otpMaxAttempts', 5);
    if (otpRecord.attemptCount >= maxAttempts) {
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    const otpMatches = await bcrypt.compare(dto.otp, otpRecord.otpHash);
    if (!otpMatches) {
      otpRecord.attemptCount += 1;
      await this.passwordResetOtpRepository.save(otpRecord);
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    return { valid: true, message: 'Mã OTP chính xác và hợp lệ' };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const user = await this.findUserByIdentifier(dto.identifier);

    if (!user?.isActive) {
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    const otpRecord = await this.passwordResetOtpRepository.findOne({
      where: {
        userId: user.id,
        usedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      order: { createdAt: 'DESC' },
    });

    if (!otpRecord) {
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    const maxAttempts = this.configService.get<number>('auth.passwordReset.otpMaxAttempts', 5);
    if (otpRecord.attemptCount >= maxAttempts) {
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    const otpMatches = await bcrypt.compare(dto.otp, otpRecord.otpHash);
    if (!otpMatches) {
      otpRecord.attemptCount += 1;
      await this.passwordResetOtpRepository.save(otpRecord);
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 12);
    user.refreshTokenHash = null;
    user.mustChangePassword = false;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await this.userRepository.save(user);

    otpRecord.usedAt = new Date();
    await this.passwordResetOtpRepository.save(otpRecord);
    await this.passwordResetOtpRepository.update(
      { userId: user.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );

    return { message: 'Đặt lại mật khẩu thành công, vui lòng đăng nhập lại' };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.findUser(userId);
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Mật khẩu hiện tại không đúng');
    }
    user.passwordHash = await bcrypt.hash(dto.newPassword, 12);
    user.refreshTokenHash = null;
    user.mustChangePassword = false;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await this.userRepository.save(user);
    return { message: 'Đổi mật khẩu thành công, vui lòng đăng nhập lại' };
  }

  async logout(userId: string, rawToken?: string) {
    const user = await this.findUser(userId);
    user.refreshTokenHash = null;
    await this.userRepository.save(user);

    if (rawToken) {
      try {
        const decoded = this.jwtService.decode(rawToken) as any;
        if (decoded?.jti && decoded?.exp) {
          const remainingTtl = Math.max(1, decoded.exp - Math.floor(Date.now() / 1000));
          await this.tokenBlacklistService.blacklistToken(decoded.jti, remainingTtl);
        }
      } catch {
        // bỏ qua nếu token không đúng định dạng
      }
    }

    return { message: 'Đăng xuất thành công' };
  }

  async findAllUsers() {
    const users = await this.userRepository.find({ order: { createdAt: 'DESC' } });
    return users.map((user) => this.toSafeUser(user));
  }

  async updateUserStatus(id: string, dto: UpdateUserStatusDto, currentUserId: string) {
    const user = await this.findUser(id);
    if (id === currentUserId && !dto.isActive) {
      throw new ForbiddenException('Không thể tự khóa tài khoản đang đăng nhập');
    }
    user.isActive = dto.isActive;
    // Tăng tokenVersion để vô hiệu hóa toàn bộ token cũ trên các thiết bị
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    if (!dto.isActive) {
      user.refreshTokenHash = null;
    }
    await this.userRepository.save(user);
    return this.toSafeUser(user);
  }

  async updateUserRole(id: string, dto: UpdateUserRoleDto, currentUserId: string) {
    const user = await this.findUser(id);
    if (id === currentUserId && dto.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Không thể tự hạ quyền tài khoản đang đăng nhập');
    }
    user.role = dto.role;
    // Tăng tokenVersion để các phiên làm việc cũ không thể dùng quyền mới
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await this.userRepository.save(user);
    return this.toSafeUser(user);
  }

  async adminUnlockUser(id: string) {
    const user = await this.findUser(id);
    user.isAdminLocked = false;
    user.lockedUntil = null;
    await this.tokenBlacklistService.resetFailedAttempts(user.email);
    if (user.phoneNumber) {
      await this.tokenBlacklistService.resetFailedAttempts(user.phoneNumber);
    }
    await this.userRepository.save(user);
    return { message: `Đã mở khóa tài khoản ${user.email} thành công`, user: this.toSafeUser(user) };
  }

  private async createAuthResponse(user: User) {
    const jti = randomUUID();
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      tokenVersion: user.tokenVersion ?? 0,
      jti,
    };
    const accessToken = await this.jwtService.signAsync(payload);
    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, type: 'refresh', tokenVersion: user.tokenVersion ?? 0 },
      {
        secret: this.configService.getOrThrow<string>('auth.refreshTokenSecret'),
        expiresIn: this.configService.get<string>('auth.refreshTokenExpiresIn', '30d') as SignOptions['expiresIn'],
      },
    );
    user.refreshTokenHash = await bcrypt.hash(refreshToken, 12);
    await this.userRepository.save(user);

    return {
      accessToken,
      refreshToken,
      user: this.toSafeUser(user),
    };
  }

  private async findUser(id: string) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(`Không tìm thấy tài khoản với id ${id}`);
    }
    return user;
  }

  private async findUserByIdentifier(identifier: string) {
    const trimmed = identifier.trim();
    if (isEmailIdentifier(trimmed)) {
      return this.userRepository.findOne({ where: { email: trimmed.toLowerCase() } });
    }
    return this.userRepository.findOne({ where: { phoneNumber: normalizePhoneNumber(trimmed) } });
  }

  private async ensureUniqueEmail(email: string) {
    if (await this.userRepository.findOne({ where: { email } })) {
      throw new ConflictException('Email đã được sử dụng');
    }
  }

  private async ensureUniquePhoneNumber(phoneNumber: string) {
    if (await this.userRepository.findOne({ where: { phoneNumber } })) {
      throw new ConflictException('Số điện thoại đã được sử dụng');
    }
  }

  private async issuePasswordResetOtp(user: User, identifier: string) {
    const cooldownSeconds = this.configService.get<number>('auth.passwordReset.otpRequestCooldownSeconds', 60);
    const latestOtp = await this.passwordResetOtpRepository.findOne({
      where: { userId: user.id },
      order: { createdAt: 'DESC' },
    });
    if (latestOtp) {
      const cooldownEndsAt = latestOtp.createdAt.getTime() + cooldownSeconds * 1000;
      if (Date.now() < cooldownEndsAt) {
        return false;
      }
    }

    const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expiresInMinutes = this.configService.get<number>('auth.passwordReset.otpExpiresInMinutes', 5);
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

    await this.passwordResetOtpRepository.update(
      { userId: user.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );

    await this.passwordResetOtpRepository.save(
      this.passwordResetOtpRepository.create({
        userId: user.id,
        otpHash: await bcrypt.hash(otp, 10),
        expiresAt,
      }),
    );

    await this.otpDeliveryService.sendPasswordResetOtp(identifier, otp);
    return true;
  }

  private toSafeUser(user: User): SafeUser {
    const { passwordHash: _passwordHash, refreshTokenHash: _refreshTokenHash, ...safeUser } = user;
    return safeUser;
  }
}