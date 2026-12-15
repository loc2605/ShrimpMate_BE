import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import Joi from 'joi';
import { ScheduleModule } from '@nestjs/schedule';
import configuration from './config/configuration';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { EventsModule } from './modules/events/events.module';
import { AiIntegrationModule } from './modules/ai-integration/ai-integration.module';
import { SafetyRuleModule } from './modules/safety-rule/safety-rule.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DevicesModule } from './modules/devices/devices.module';
import { TelemetryModule } from './modules/telemetry/telemetry.module';
import { MqttModule } from './mqtt/mqtt.module';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { FarmPondModule } from './modules/farm-pond/farm-pond.module';
import { CropSeasonModule } from './modules/crop-season/crop-season.module';
import { FeedingModule } from './modules/feeding/feeding.module';
import { AdminModule } from './modules/admin/admin.module';
import { FarmersModule } from './modules/farmers/farmers.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: Joi.object({
        NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
        PORT: Joi.number().port().default(3000),
        DATABASE_URL: Joi.string().uri({ scheme: ['postgres', 'postgresql'] }).optional(),
        JWT_SECRET: Joi.string().min(32).required(),
        JWT_REFRESH_SECRET: Joi.string().min(32).optional(),
        JWT_REFRESH_EXPIRES_IN: Joi.string().default('30d'),
        OTP_EXPIRES_IN_MINUTES: Joi.number().integer().min(1).max(60).default(5),
        OTP_REQUEST_COOLDOWN_SECONDS: Joi.number().integer().min(10).max(600).default(60),
        OTP_MAX_ATTEMPTS: Joi.number().integer().min(1).max(10).default(5),
        SMTP_HOST: Joi.string().optional().allow(''),
        SMTP_PORT: Joi.number().port().default(587),
        SMTP_SECURE: Joi.boolean().truthy('true').falsy('false').default(false),
        SMTP_USER: Joi.string().optional().allow(''),
        SMTP_PASS: Joi.string().optional().allow(''),
        SMTP_FROM: Joi.string().email({ tlds: { allow: false } }).optional().allow(''),
        ESMS_API_KEY: Joi.string().optional().allow(''),
        ESMS_SECRET_KEY: Joi.string().optional().allow(''),
        ESMS_BRANDNAME: Joi.string().optional().allow(''),
        ESMS_SMS_TYPE: Joi.string().optional().allow(''),
        REDIS_HOST: Joi.string().default('localhost'),
        REDIS_PORT: Joi.number().port().default(6379),
        MQTT_BROKER_URL: Joi.string().uri({ scheme: ['mqtt', 'mqtts'] }).default('mqtt://localhost:1883'),
        AI_ENGINE_URL: Joi.string().uri().optional(),
        DEVICE_STALE_TIMEOUT_MINUTES: Joi.number().integer().min(1).default(15),
        DEVICE_STALE_TIMEOUT_SECONDS: Joi.number().integer().min(5).optional(),
      }),
    }),
    DatabaseModule,
    AuthModule,
    AdminModule,
    FarmersModule,
    FarmPondModule,
    CropSeasonModule,
    FeedingModule,
    DevicesModule,
    TelemetryModule,
    MqttModule,
    AiIntegrationModule,
    SafetyRuleModule,
    AlertsModule,
    ScheduleModule.forRoot(),
    EventsModule,
    NotificationsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
