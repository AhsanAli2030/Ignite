import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Matches, Min, ValidateNested } from 'class-validator';
import { AttendanceType } from '@prisma/client';

export class CreateRecordDto {
  // D3: optional — admins target any employee; non-admins omit it and the server forces their own.
  @IsOptional() @IsString() employeeId?: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @Matches(/^\d{2}:\d{2}$/) checkIn!: string;
  @Matches(/^\d{2}:\d{2}$/) checkOut!: string;
  @IsEnum(AttendanceType) type!: AttendanceType;
  @IsOptional() @IsString() description?: string;
}

export class UpdateRecordDto extends PartialType(CreateRecordDto) {}

export class BulkDto {
  @ValidateNested({ each: true })
  @Type(() => CreateRecordDto)
  records!: CreateRecordDto[];
}

export class QueryRecordDto {
  @IsOptional() @IsString() employeeId?: string;
  @IsOptional() @IsEnum(AttendanceType) type?: AttendanceType;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(['true']) invalidOnly?: 'true';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}
