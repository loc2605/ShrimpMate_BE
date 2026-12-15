import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import { seedFarmPondData } from './database/seeds/farm-pond.seed';
import { seedCropSeasonData } from './database/seeds/crop-season.seed';
import { seedDeviceData } from './database/seeds/device.seed';
import { seedFeedingData } from './database/seeds/feeding.seed';
import { seedSafetyRuleData } from './database/seeds/safety-rule.seed';
import { seedUserData } from './database/seeds/user.seed';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const rawCorsOrigins = process.env.CORS_ORIGINS?.trim();
  const corsOrigin = rawCorsOrigins
    ? rawCorsOrigins
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    : true;
  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));

  const dataSource = app.get(DataSource);
  if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_INITIAL_USER_SEED === 'true') {
    await seedUserData(dataSource);
  }
  await seedFarmPondData(dataSource);
  await seedCropSeasonData(dataSource);
  await seedDeviceData(dataSource);
  await seedFeedingData(dataSource);
  await seedSafetyRuleData(dataSource);

  const port = process.env.PORT ?? 3000;
  await app.listen(port, '0.0.0.0');
}
bootstrap();
