import { Injectable, NotFoundException } from '@nestjs/common';
import { Employee, Prisma, Role, User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { paginated, PaginatedResponse, positiveOr } from '../../common/pagination';
import { CreateEmployeeDto, QueryEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';

export interface EmployeeDto {
  id: string;
  name: string;
  email: string;
  role: Role;
  joinedOn: string | null;
  confirmedOn: string | null;
  committedDailyMinutes: number | null;
  timezone: string;
  active: boolean;
}

/** A chassis User with no attendance profile yet — the pool the employee form's user picker draws from. */
export interface AvailableUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

type EmployeeWithUser = Employee & { user: User };

@Injectable()
export class EmployeesService {
  constructor(private prisma: PrismaService) {}

  private toDto(e: EmployeeWithUser): EmployeeDto {
    return {
      id: e.id,
      name: e.name,
      email: e.user.email,
      role: e.user.role,
      joinedOn: e.joinedOn ? e.joinedOn.toISOString().slice(0, 10) : null,
      confirmedOn: e.confirmedOn ? e.confirmedOn.toISOString().slice(0, 10) : null,
      committedDailyMinutes: e.committedDailyMinutes,
      timezone: e.timezone,
      active: e.active,
    };
  }

  async list(query: QueryEmployeeDto): Promise<PaginatedResponse<EmployeeDto>> {
    const where: Prisma.EmployeeWhereInput = {};
    if (query.active !== undefined) where.active = query.active === 'true';
    if (query.search) where.OR = [{ name: { contains: query.search } }, { user: { email: { contains: query.search } } }];
    const rows = await this.prisma.employee.findMany({ where, include: { user: true }, orderBy: { name: 'asc' } });
    // This query loads every match rather than a narrowed page, so the slicing
    // the old `paginate` helper did has to happen here — `paginated` only
    // builds the envelope around a page the query already limited.
    const all = rows.map((r) => this.toDto(r));
    const page = positiveOr(query.page, 1);
    const limit = positiveOr(query.limit, 10);
    return paginated(all.slice((page - 1) * limit, page * limit), all.length, page, limit);
  }

  async options(): Promise<{ label: string; value: string }[]> {
    const rows = await this.prisma.employee.findMany({ where: { active: true }, orderBy: { name: 'asc' } });
    return rows.map((e) => ({ label: e.name, value: e.id }));
  }

  /** D4: chassis Users without an employee profile yet — feeds the form's user picker. */
  async findAvailableUsers(): Promise<AvailableUser[]> {
    const users = await this.prisma.user.findMany({
      where: { employee: null },
      select: { id: true, email: true, firstName: true, lastName: true, role: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    return users.map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}`.trim(), email: u.email, role: u.role }));
  }

  /** D4: links an Employee profile onto an existing chassis User (dto.userId). Never creates a User. */
  async create(dto: CreateEmployeeDto): Promise<EmployeeDto> {
    const created = await this.prisma.employee.create({
      data: {
        userId: dto.userId,
        name: dto.name,
        joinedOn: new Date(dto.joinedOn),
        confirmedOn: dto.confirmedOn ? new Date(dto.confirmedOn) : null,
        committedDailyMinutes: dto.committedDailyMinutes ?? null,
        timezone: dto.timezone,
        active: dto.active ?? true,
      },
      include: { user: true },
    });
    return this.toDto(created);
  }

  /** Updates employment fields on the Employee only — the linked auth User is never mutated here. */
  async update(id: string, dto: UpdateEmployeeDto): Promise<EmployeeDto> {
    const existing = await this.prisma.employee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Employee not found');
    const updated = await this.prisma.employee.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.joinedOn != null && { joinedOn: new Date(dto.joinedOn) }),
        ...(dto.confirmedOn !== undefined && { confirmedOn: dto.confirmedOn ? new Date(dto.confirmedOn) : null }),
        ...(dto.committedDailyMinutes !== undefined && { committedDailyMinutes: dto.committedDailyMinutes }),
        ...(dto.timezone !== undefined && { timezone: dto.timezone }),
        ...(dto.active !== undefined && { active: dto.active }),
      },
      include: { user: true },
    });
    return this.toDto(updated);
  }

  /** D4: removes the Employee profile only — the linked auth User is left intact. */
  async remove(id: string): Promise<void> {
    const existing = await this.prisma.employee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Employee not found');
    await this.prisma.employee.delete({ where: { id } });
  }
}
