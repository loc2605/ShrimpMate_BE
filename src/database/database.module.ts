import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { entities } from './entities';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres' as const,
        url: configService.getOrThrow<string>('database.url'),
        entities,
        migrations: [__dirname + '/migrations/*{.js,.ts}'],
        synchronize: false,
        migrationsRun: true,
        extra: {
          max: configService.get<number>('database.poolMax', 20),
          idleTimeoutMillis: configService.get<number>('database.poolIdleTimeoutMs', 30000),
          connectionTimeoutMillis: configService.get<number>(
            'database.poolConnectionTimeoutMs',
            5000,
          ),
        },
      }),
    }),
  ],
})
export class DatabaseModule {}