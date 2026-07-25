import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';

/**
 * D4 (link-to-existing): an Employee is a profile attached to an already-minted chassis User.
 * The DTO carries `userId` + employment fields only — no email/password/role. The admin Users
 * table stays the sole place auth Users are created; attendance never mints or deletes them.
 */
export class CreateEmployeeDto {
  @IsString() @MinLength(1) userId!: string;
  @IsString() @MinLength(1) name!: string;
  @IsDateString() joinedOn!: string;
  @IsOptional() @IsDateString() confirmedOn?: string;
  @IsOptional() @IsInt() @Min(0) committedDailyMinutes?: number;
  @IsString() @MinLength(1) timezone!: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class UpdateEmployeeDto extends PartialType(CreateEmployeeDto) {}

export class QueryEmployeeDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(['true', 'false']) active?: 'true' | 'false';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}
