import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AttendanceRecord, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PaginatedResponse } from '../../common/pagination';
import { findOverlap, invalidReason, Segment, workedMinutes } from '../attendance.compute';
import { INVALID_PREDICATE_SQL } from '../attendance.sql';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { BulkDto, CreateRecordDto, QueryRecordDto, UpdateRecordDto } from './dto/record.dto';

export interface AttendanceRecordRow {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  checkIn: string;
  checkOut: string;
  type: string;
  description: string | null;
  originTz: string;
  workedMinutes: number;
  invalidReason: string | null;
}

const NO_NAME = '—';

@Injectable()
export class RecordsService {
  constructor(private prisma: PrismaService) {}

  /** D3: resolve the caller's own employeeId in-module (the chassis principal carries only id+role). */
  private async employeeIdFor(user: AuthUser): Promise<string | null> {
    const emp = await this.prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true } });
    return emp?.id ?? null;
  }

  /** Read/authorize scope: admins → undefined (org-wide); non-admins → their own employeeId, or a
   * sentinel that matches nothing (never collapse a non-admin to org-wide). */
  private async filterScope(user: AuthUser): Promise<string | undefined> {
    if (user.role === 'ADMIN') return undefined;
    return (await this.employeeIdFor(user)) ?? '__none__';
  }

  /** Write scope: admins target the client-supplied employeeId; non-admins are forced to their own
   * (any client value is ignored). Server-authoritative. */
  private async writeScope(user: AuthUser, dtoEmployeeId?: string): Promise<string> {
    if (user.role !== 'ADMIN') {
      const own = await this.employeeIdFor(user);
      if (!own) throw new ForbiddenException('Not permitted');
      return own;
    }
    if (!dtoEmployeeId) throw new BadRequestException('employeeId is required');
    return dtoEmployeeId;
  }

  /** AttendanceRecord has no Prisma relation to Employee (see schema note on hard-delete
   * orphaning), so the name join is a manual lookup — tolerate a miss, never throw. */
  private async namesFor(employeeIds: string[]): Promise<Map<string, string>> {
    const ids = [...new Set(employeeIds)];
    if (ids.length === 0) return new Map();
    const employees = await this.prisma.employee.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    return new Map(employees.map((e) => [e.id, e.name]));
  }

  private toRow(rec: AttendanceRecord, employeeName: string): AttendanceRecordRow {
    return {
      id: rec.id,
      employeeId: rec.employeeId,
      employeeName,
      date: rec.date.toISOString().slice(0, 10),
      checkIn: rec.checkIn.toISOString(),
      checkOut: rec.checkOut.toISOString(),
      type: rec.type,
      description: rec.description,
      originTz: rec.originTz,
      workedMinutes: workedMinutes(rec.checkIn, rec.checkOut),
      invalidReason: invalidReason(rec),
    };
  }

  /** Stores the origin-local wall-clock AS the UTC portion of the timestamp (frozen contract
   * — see task brief). No timezone-offset conversion happens here. */
  private buildTimes(dateStr: string, checkIn: string, checkOut: string) {
    return {
      date: new Date(`${dateStr}T00:00:00.000Z`),
      checkIn: new Date(`${dateStr}T${checkIn}:00.000Z`),
      checkOut: new Date(`${dateStr}T${checkOut}:00.000Z`),
    };
  }

  private hhmm = (d: Date) => d.toISOString().slice(11, 16);

  /**
   * For any record write, (a) impossible times → 400, (b) overlap with any other same-day record
   * (all types, touching allowed) → 409. `add` is the candidate segment (absent for deletes);
   * `excludeId` is the row being replaced/removed. `extra` lets bulkCreate thread earlier
   * same-batch rows in. (The source's "attended ≥ logged" invariant reached into the dropped
   * time-log module — removed per D1.)
   */
  private async assertDayInvariants(
    employeeId: string,
    dayUtc: Date,
    opts: { excludeId?: string; add?: Segment; extra?: Segment[] },
  ): Promise<void> {
    const dayRecords: Segment[] = [
      ...(await this.prisma.attendanceRecord.findMany({ where: { employeeId, date: dayUtc } })).filter(
        (r) => r.id !== opts.excludeId,
      ),
      ...(opts.extra ?? []),
    ];
    if (opts.add) {
      if (opts.add.checkOut.getTime() <= opts.add.checkIn.getTime()) {
        throw new BadRequestException('Check-out must be after check-in.');
      }
      const hit = findOverlap(dayRecords, opts.add.checkIn, opts.add.checkOut);
      if (hit) throw new ConflictException(`Overlaps the ${this.hhmm(hit.checkIn)}–${this.hhmm(hit.checkOut)} segment.`);
    }
  }

  private async findOwned(scopeEmployeeId: string | undefined, id: string): Promise<AttendanceRecord> {
    const rec = await this.prisma.attendanceRecord.findUnique({ where: { id } });
    if (!rec || (scopeEmployeeId !== undefined && rec.employeeId !== scopeEmployeeId)) {
      throw new NotFoundException('Attendance record not found');
    }
    return rec;
  }

  async list(user: AuthUser, query: QueryRecordDto): Promise<PaginatedResponse<AttendanceRecordRow>> {
    const scopeEmployeeId = await this.filterScope(user);
    const employeeId = scopeEmployeeId ?? query.employeeId;
    const where: Prisma.AttendanceRecordWhereInput = {};
    if (employeeId) where.employeeId = employeeId;
    if (query.type) where.type = query.type;
    if (query.from || query.to) {
      where.date = {
        ...(query.from && { gte: new Date(`${query.from}T00:00:00.000Z`) }),
        ...(query.to && { lte: new Date(`${query.to}T00:00:00.000Z`) }),
      };
    }
    if (query.search) {
      // name match resolves against the (small) employee table; MySQL contains is case-insensitive
      const matches = await this.prisma.employee.findMany({ where: { name: { contains: query.search } }, select: { id: true } });
      where.OR = [{ description: { contains: query.search } }, { employeeId: { in: matches.map((m) => m.id) } }];
    }
    if (query.invalidOnly === 'true') {
      // invalid = column-to-column comparison, not expressible in a Prisma where —
      // resolve the (small) invalid id-set in SQL, then filter/paginate normally.
      const ids = await this.prisma.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT a.id FROM AttendanceRecord a WHERE ${INVALID_PREDICATE_SQL}`,
      );
      where.id = { in: ids.map((r) => r.id) };
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 15;
    const [records, total] = await Promise.all([
      this.prisma.attendanceRecord.findMany({
        // id tiebreaker: (date, checkIn) is not unique, and skip/take pagination over a
        // non-deterministic order can duplicate or drop rows across pages.
        where, orderBy: [{ date: 'desc' }, { checkIn: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit,
      }),
      this.prisma.attendanceRecord.count({ where }),
    ]);
    const names = await this.namesFor(records.map((r) => r.employeeId));
    const rows = records.map((r) => this.toRow(r, names.get(r.employeeId) ?? NO_NAME));
    return { data: rows, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
  }

  async create(user: AuthUser, dto: CreateRecordDto): Promise<AttendanceRecordRow> {
    const employeeId = await this.writeScope(user, dto.employeeId);
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    if (!employee) throw new NotFoundException('Employee not found');
    const times = this.buildTimes(dto.date, dto.checkIn, dto.checkOut);
    await this.assertDayInvariants(employeeId, times.date, {
      add: { checkIn: times.checkIn, checkOut: times.checkOut, type: dto.type },
    });
    const created = await this.prisma.attendanceRecord.create({
      data: {
        employeeId,
        ...times,
        type: dto.type,
        description: dto.description ?? null,
        originTz: employee.timezone,
        createdById: user.id,
      },
    });
    return this.toRow(created, employee.name);
  }

  async bulkCreate(actorId: string, dto: BulkDto): Promise<{ created: number; records: AttendanceRecordRow[] }> {
    const employees = await this.prisma.employee.findMany({ where: { id: { in: [...new Set(dto.records.map((r) => r.employeeId))] } } });
    const tzById = new Map(employees.map((e) => [e.id, e.timezone]));
    const nameById = new Map(employees.map((e) => [e.id, e.name]));

    // Validate every employeeId up front and reject the whole batch before writing anything —
    // avoids a partial commit if a later row in the batch turns out to reference an unknown employee.
    for (const input of dto.records) {
      if (!tzById.has(input.employeeId)) throw new NotFoundException(`Employee ${input.employeeId} not found`);
    }

    // §4: validate sequentially, threading earlier same-batch rows per employee+day.
    const batchByDay = new Map<string, Segment[]>();
    for (const input of dto.records) {
      const times = this.buildTimes(input.date, input.checkIn, input.checkOut);
      const key = `${input.employeeId}:${input.date}`;
      const add: Segment = { checkIn: times.checkIn, checkOut: times.checkOut, type: input.type };
      await this.assertDayInvariants(input.employeeId, times.date, { add, extra: batchByDay.get(key) ?? [] });
      batchByDay.set(key, [...(batchByDay.get(key) ?? []), add]);
    }

    const records: AttendanceRecord[] = await this.prisma.$transaction(
      dto.records.map((input) =>
        this.prisma.attendanceRecord.create({
          data: {
            employeeId: input.employeeId,
            ...this.buildTimes(input.date, input.checkIn, input.checkOut),
            type: input.type,
            description: input.description ?? null,
            originTz: tzById.get(input.employeeId)!,
            createdById: actorId,
          },
        }),
      ),
    );
    // Joined shape (employeeName + workedMinutes), same as list/create/update — reuses the
    // employees already fetched above rather than a second namesFor() lookup.
    return { created: records.length, records: records.map((r) => this.toRow(r, nameById.get(r.employeeId) ?? NO_NAME)) };
  }

  async update(user: AuthUser, id: string, dto: UpdateRecordDto): Promise<AttendanceRecordRow> {
    const scopeEmployeeId = await this.filterScope(user);
    const existing = await this.findOwned(scopeEmployeeId, id);
    const recomputeTimes = dto.date !== undefined || dto.checkIn !== undefined || dto.checkOut !== undefined;
    const times = recomputeTimes
      ? this.buildTimes(
          dto.date ?? existing.date.toISOString().slice(0, 10),
          dto.checkIn ?? existing.checkIn.toISOString().slice(11, 16),
          dto.checkOut ?? existing.checkOut.toISOString().slice(11, 16),
        )
      : undefined;

    const nextType = dto.type ?? existing.type;
    const nextTimes = times ?? { date: existing.date, checkIn: existing.checkIn, checkOut: existing.checkOut };
    const dayMoved = nextTimes.date.getTime() !== existing.date.getTime();
    await this.assertDayInvariants(existing.employeeId, nextTimes.date, {
      excludeId: id,
      add: { checkIn: nextTimes.checkIn, checkOut: nextTimes.checkOut, type: nextType },
    });
    if (dayMoved) await this.assertDayInvariants(existing.employeeId, existing.date, { excludeId: id });

    const updated = await this.prisma.attendanceRecord.update({
      where: { id },
      data: {
        ...times,
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.description !== undefined && { description: dto.description }),
        updatedById: user.id,
      },
    });
    const names = await this.namesFor([updated.employeeId]);
    return this.toRow(updated, names.get(updated.employeeId) ?? NO_NAME);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const scopeEmployeeId = await this.filterScope(user);
    const rec = await this.findOwned(scopeEmployeeId, id);
    await this.assertDayInvariants(rec.employeeId, rec.date, { excludeId: id });
    await this.prisma.attendanceRecord.delete({ where: { id } });
  }
}
