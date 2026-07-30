import { IsBoolean, IsInt, IsOptional, IsString, Matches } from 'class-validator';

export class QueryCalendarDto {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
}

export class UpsertCalendarDayDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsBoolean() isWorkingDay?: boolean;
  @IsOptional() @IsInt() expectedMinutes?: number | null;
  @IsOptional() @IsString() holidayName?: string | null;
}
