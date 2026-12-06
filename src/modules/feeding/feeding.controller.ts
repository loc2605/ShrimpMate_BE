import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../../database/entities/enums';
import { CreateFeedingRecordDto } from './dto/create-feeding-record.dto';
import { CreateFeedingScheduleDto } from './dto/create-feeding-schedule.dto';
import { UpdateFeedingScheduleDto } from './dto/update-feeding-schedule.dto';
import { UpdateFeedingRecordDto } from './dto/update-feeding-record.dto';
import { FeedingService } from './feeding.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../../database/entities/user.entity';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class FeedingController {
	constructor(private readonly feedingService: FeedingService) {}

	@Get('ponds/:pondId/feeding-schedules')
	@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.FARMER)
	findSchedules(@Param('pondId') pondId: string, @CurrentUser() user: User) {
		return this.feedingService.findSchedulesByPond(pondId, user);
	}

	@Get('ponds/:pondId/feeding-schedules/recommendation')
	@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.FARMER)
	getFeedingRecommendation(@Param('pondId') pondId: string, @CurrentUser() user: User) {
		return this.feedingService.getFeedingRecommendation(pondId, user);
	}

	@Get('ponds/:pondId/feeding-summary/today')
	@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.FARMER)
	getTodayFeedingSummary(@Param('pondId') pondId: string, @CurrentUser() user: User) {
		return this.feedingService.getTodayFeedingSummary(pondId, user);
	}

	@Post('ponds/:pondId/feeding-schedules')
	@Roles(UserRole.MANAGER)
	createSchedule(@Param('pondId') pondId: string, @Body() dto: CreateFeedingScheduleDto, @CurrentUser() user: User) {
		return this.feedingService.createSchedule(pondId, dto, user);
	}

	@Patch('feeding-schedules/:id')
	@Roles(UserRole.MANAGER)
	updateSchedule(@Param('id') id: string, @Body() dto: UpdateFeedingScheduleDto, @CurrentUser() user: User) {
		return this.feedingService.updateSchedule(id, dto, user);
	}

	@Delete('feeding-schedules/:id')
	@Roles(UserRole.MANAGER)
	removeSchedule(@Param('id') id: string, @CurrentUser() user: User) {
		return this.feedingService.removeSchedule(id, user);
	}

	@Get('ponds/:pondId/feeding-records')
	@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.FARMER)
	findRecords(
		@Param('pondId') pondId: string,
		@CurrentUser() user: User,
		@Query('limit') limit?: string,
		@Query('offset') offset?: string,
	) {
		const parsedLimit = limit !== undefined ? Number.parseInt(limit, 10) : undefined;
		const parsedOffset = offset !== undefined ? Number.parseInt(offset, 10) : undefined;
		return this.feedingService.findRecordsByPond(pondId, user, {
			limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
			offset: Number.isFinite(parsedOffset) ? parsedOffset : undefined,
		});
	}

	@Post('ponds/:pondId/feeding-records')
	@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.FARMER)
	createRecord(@Param('pondId') pondId: string, @Body() dto: CreateFeedingRecordDto, @CurrentUser() user: User) {
		return this.feedingService.createRecord(pondId, dto, user);
	}

	@Patch('feeding-records/:id')
	@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.FARMER)
	updateRecord(@Param('id') id: string, @Body() dto: UpdateFeedingRecordDto, @CurrentUser() user: User) {
		return this.feedingService.updateRecord(id, dto, user);
	}
}
