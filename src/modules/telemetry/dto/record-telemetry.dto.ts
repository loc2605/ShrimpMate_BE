import { IsBoolean, IsNumber, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class RecordTelemetryDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  messageId?: string;

  @IsOptional()
  @IsUUID()
  deviceId?: string;

  @IsOptional()
  @IsNumber()
  ph?: number;

  @IsOptional()
  @IsNumber()
  dissolvedOxygenMgL?: number;

  @IsOptional()
  @IsNumber()
  temperatureC?: number;

  @IsOptional()
  @IsNumber()
  salinityPpt?: number;

  @IsOptional()
  @IsNumber()
  ammoniaMgL?: number;

  @IsOptional()
  @IsNumber()
  tanMgL?: number;

  @IsOptional()
  @IsNumber()
  turbidityNtu?: number;

  @IsOptional()
  @IsString()
  measuredAt?: string;

  @IsOptional()
  rawData?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isBuffered?: boolean;
}
