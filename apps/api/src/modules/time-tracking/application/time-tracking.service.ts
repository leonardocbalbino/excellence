import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import {
  CLOCK_BLOCK_MESSAGES,
  CLOCK_PHOTO_HINT,
  type ClockDay,
  type ClockReceipt,
  type ClockSettings,
  clockBlock,
  type clockInputSchema,
  type DailyAttendance,
  expectedBreakEnd,
  lateMinutesAt,
  nextPunch,
  type PlannedDay,
  ProblemType,
  type TimeEntry,
  type Timesheet,
} from '@excellence/shared';
import type { z } from 'zod';
import { ProblemException } from '../../../common/errors/problem.exception';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { MedicalCertificatesService } from '../../medical/application/medical-certificates.service';
import { FilesService } from '../../files/application/files.service';
import { CompanyService } from '../../organization/application/company.service';
import { AssignmentsService } from '../../scheduling/application/assignments.service';
import { addDays } from '../../scheduling/domain/planner';
import { EmployeesService } from '../../workforce/application/employees.service';
import { fromCalendarDate, toCalendarDate, todayIn } from '../../workforce/domain/calendar';
import { employeeScopeWhere } from '../../workforce/domain/employee-scope';
import { evaluateGeofence, hasFence } from '../domain/geofence';
import { OFFLINE_SOURCE, resolveOfflineTime } from '../domain/offline';
import { verifyChain } from '../domain/hash-chain';
import { attendanceStatus } from '../domain/attendance';
import { buildTimesheetDays, workDateOf } from '../domain/timesheet';
import { fromZoned, toZoned } from '../domain/zoned-time';
import { ClockSettingsService } from './clock-settings.service';
import { contentOf, TimeEntryWriter } from './time-entry-writer';

type ClockInput = z.output<typeof clockInputSchema>;

export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
  source: 'web' | 'mobile';
  /** Versão do app (X-Client-Version); null no web e no app até a 1.0.1. */
  appVersion?: string | null;
}

const ENTRY_SELECT = {
  id: true,
  companyId: true,
  employeeId: true,
  unitId: true,
  nsr: true,
  kind: true,
  recordedAt: true,
  deviceRecordedAt: true,
  referencesEntryId: true,
  adjustmentRequestId: true,
  latitude: true,
  longitude: true,
  accuracyMeters: true,
  distanceMeters: true,
  geofenceStatus: true,
  selfieFileId: true,
  lateReason: true,
  source: true,
  createdBy: true,
  previousHash: true,
  hash: true,
  unit: { select: { id: true, name: true, timezone: true } },
} as const;

/** Teto do quadro do dia; empresas maiores consultam por unidade (`unitId`). */
const DAILY_LIMIT = 1000;

function fail(type: string, status: number, detail: string): ProblemException {
  return new ProblemException({
    type,
    title: status === 403 ? 'Forbidden' : 'Unprocessable Entity',
    status,
    detail,
  });
}

/**
 * Ponto (ADR 0012): marcação, consulta, comprovante e espelho. Toda escrita passa pelo
 * TimeEntryWriter (append-only com hash encadeado).
 */
@Injectable()
export class TimeTrackingService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly writer: TimeEntryWriter,
    private readonly settings: ClockSettingsService,
    private readonly company: CompanyService,
    private readonly employees: EmployeesService,
    private readonly assignments: AssignmentsService,
    private readonly files: FilesService,
    private readonly certificates: MedicalCertificatesService,
  ) {}

  /** Marcação do próprio funcionário. */
  async clock(grant: AccessGrant, input: ClockInput, client: ClientInfo): Promise<TimeEntry> {
    const employee = await this.ownEmployee(grant.userId);
    const companyTz = await this.company.timezone();
    if (
      employee.terminationDate &&
      fromCalendarDate(employee.terminationDate) < todayIn(companyTz)
    ) {
      throw fail(
        ProblemType.EmployeeTerminated,
        HttpStatus.FORBIDDEN,
        'Funcionário desligado não registra ponto.',
      );
    }

    const settings = await this.settings.get();
    const position =
      input.latitude !== null &&
      input.latitude !== undefined &&
      input.longitude !== null &&
      input.longitude !== undefined
        ? { latitude: input.latitude, longitude: input.longitude }
        : null;
    if (settings.requireLocation && !position) {
      throw fail(
        ProblemType.LocationRequired,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'A localização é obrigatória para registrar o ponto.',
      );
    }
    // Foto pela cerca: com cerca, a localização confere o posto e a foto não é pedida; sem
    // cerca, a foto é a prova do local (aceita também quando vem com cerca, de apps antigos).
    if (!hasFence(employee.unit) && !input.selfieFileId) {
      throw fail(
        ProblemType.SelfieRequired,
        HttpStatus.UNPROCESSABLE_ENTITY,
        `O seu posto não tem cerca virtual, então a foto é obrigatória. ${CLOCK_PHOTO_HINT}`,
      );
    }
    if (input.selfieFileId) {
      const selfie = await this.files.getOwn(input.selfieFileId);
      if (selfie.purpose !== 'selfie' || selfie.status !== 'uploaded') {
        throw fail(
          ProblemType.SelfieRequired,
          HttpStatus.UNPROCESSABLE_ENTITY,
          'A foto enviada não é válida.',
        );
      }
    }

    const official = resolveOfflineTime({
      offlineRecordedAt: input.offlineRecordedAt,
      source: client.source,
      now: new Date(),
    });
    if (!official.ok) {
      throw fail(
        ProblemType.OfflineEntryRejected,
        HttpStatus.UNPROCESSABLE_ENTITY,
        official.reason,
      );
    }

    // Folga e dia completo (P-030): pelo dia de trabalho do horário da marcação (sem conexão:
    // o do aparelho; online: agora, já que o oficial é gravado pelo banco).
    const day = await this.workDay(
      employee,
      grant.userId,
      official.recordedAt ?? new Date(),
      settings,
    );
    const blocked = clockBlock({
      planned: day.planned,
      count: day.entries.length,
      breakPunches: settings.breakPunches,
      blockOffDay: settings.blockOffDay,
    });
    if (blocked) {
      throw fail(
        blocked === 'day_off' ? ProblemType.ClockDayOff : ProblemType.ClockDayComplete,
        HttpStatus.UNPROCESSABLE_ENTITY,
        CLOCK_BLOCK_MESSAGES[blocked],
      );
    }
    // Marcação atrasada (P-031), na entrada ou na volta do intervalo: pelo mesmo horário da
    // folga (sem conexão, o do aparelho).
    const late = lateMinutesAt(entryLateAfter(day, settings), official.recordedAt ?? new Date());
    // O app até a versão 1.0 (8) não conhece o campo e não o envia; o app até a 1.0.1 só pede
    // o motivo na entrada (e não manda a versão). Seguem aceitos até atualizar. A marcação
    // feita sem conexão já aconteceu: entra mesmo sem o motivo, para não se perder.
    const knowsLateReason =
      client.source === 'web' ||
      (input.lateReason !== undefined && (day.entries.length === 0 || !!client.appVersion));
    if (late > 0 && !input.lateReason && knowsLateReason && !official.offline) {
      throw fail(
        ProblemType.ClockLateReasonRequired,
        HttpStatus.UNPROCESSABLE_ENTITY,
        `${day.entries.length === 0 ? 'Entrada' : 'Volta do intervalo'} com ${String(late)} min de atraso. Informe o motivo para registrar.`,
      );
    }

    const fence = evaluateGeofence(employee.unit, position);
    if (fence.status === 'outside' && settings.outsideGeofence === 'block') {
      throw fail(
        ProblemType.OutsideGeofence,
        HttpStatus.UNPROCESSABLE_ENTITY,
        `Você está a ${Math.round(fence.distanceMeters ?? 0)} m do posto de trabalho, fora da área permitida.`,
      );
    }

    const row = await this.db.client.$transaction((tx) =>
      this.writer.append(tx, {
        companyId: grant.companyId,
        employeeId: employee.id,
        unitId: employee.unit.id,
        kind: 'clock',
        recordedAt: official.recordedAt,
        deviceRecordedAt: input.deviceTimestamp ? new Date(input.deviceTimestamp) : null,
        latitude: position?.latitude ?? null,
        longitude: position?.longitude ?? null,
        accuracyMeters: input.accuracyMeters ?? null,
        distanceMeters: fence.distanceMeters,
        geofenceStatus: fence.status,
        selfieFileId: input.selfieFileId ?? null,
        // Só na marcação atrasada (entrada ou volta do intervalo).
        lateReason: late > 0 ? (input.lateReason ?? null) : null,
        source: official.offline ? OFFLINE_SOURCE : client.source,
        ipAddress: client.ip,
        userAgent: client.userAgent,
        createdBy: grant.userId,
      }),
    );
    const [entry] = await this.toEntries([row.id], companyTz);
    if (!entry) throw new NotFoundException('Marcação não encontrada.');
    return entry;
  }

  async mine(userId: string, from: string, to: string): Promise<TimeEntry[]> {
    const employee = await this.ownEmployee(userId);
    return this.listFor(employee.id, employee.unit.timezone, from, to);
  }

  async forEmployee(
    employeeId: string,
    from: string,
    to: string,
    grant: AccessGrant,
  ): Promise<TimeEntry[]> {
    await this.employees.get(employeeId, grant);
    const employee = await this.employeeContext(employeeId);
    return this.listFor(employeeId, employee.unit.timezone, from, to);
  }

  /** Comprovante: o próprio funcionário, ou quem tem `time_entries:read` no escopo. */
  async receipt(
    entryId: string,
    grant: AccessGrant,
    canReadOthers: boolean,
  ): Promise<ClockReceipt> {
    const row = await this.db.client.timeEntry.findUnique({
      where: { id: entryId },
      select: ENTRY_SELECT,
    });
    if (!row) throw new NotFoundException('Marcação não encontrada.');
    const employee = await this.employeeContext(row.employeeId);
    if (employee.userId !== grant.userId) {
      if (!canReadOthers) throw new NotFoundException('Marcação não encontrada.');
      await this.employees.get(row.employeeId, grant);
    }
    const company = await this.company.get();
    const timezone = row.unit.timezone ?? company.timezone;
    const local = toZoned(row.recordedAt, timezone);
    const u = employee.unit;
    const address = [
      u.street,
      u.number,
      u.district,
      u.city && u.state ? `${u.city}/${u.state}` : u.city,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      entryId: row.id,
      nsr: row.nsr.toString(),
      company: { name: company.name, legalName: company.legalName, cnpj: company.cnpj },
      unit: { name: row.unit.name, address: address || null },
      employee: {
        name: employee.socialName ?? employee.name,
        cpf: employee.cpf,
        pis: employee.pis,
      },
      recordedAt: row.recordedAt.toISOString(),
      localDate: local.date,
      localTime: toZonedSeconds(row.recordedAt, timezone),
      timezone,
      hash: row.hash,
    };
  }

  /** Meu dia de trabalho agora: escala, marcações, próxima marcação e saída prevista. */
  async clockDay(userId: string): Promise<ClockDay> {
    const employee = await this.ownEmployee(userId);
    const settings = await this.settings.get();
    const day = await this.workDay(employee, userId, new Date(), settings);
    const count = day.entries.length;
    const blocked = clockBlock({
      planned: day.planned,
      count,
      breakPunches: settings.breakPunches,
      blockOffDay: settings.blockOffDay,
    });
    return {
      workDate: day.workDate,
      planned: day.planned,
      breakPunches: settings.breakPunches,
      blockOffDay: settings.blockOffDay,
      entries: day.entries,
      next: blocked
        ? null
        : (nextPunch(settings.breakPunches, count) ?? (count % 2 === 1 ? 'exit' : 'entry')),
      blocked,
      expectedExit: day.planned.shift?.end ?? null,
      expectedBreakEnd: expectedBreakEnd({
        breakPunches: settings.breakPunches,
        planned: day.planned,
        breakStartTime: day.entries[1]?.localTime ?? null,
      }),
      fence: hasFence(employee.unit),
      photoRequired: !hasFence(employee.unit),
      lateAfter: blocked ? null : entryLateAfter(day, settings),
      lateToleranceMinutes: settings.lateToleranceMinutes,
    };
  }

  async timesheetMine(userId: string, month: string): Promise<Timesheet> {
    const employee = await this.ownEmployee(userId);
    return this.timesheet(employee.id, month, (from, to) =>
      this.assignments.mine(userId, from, to),
    );
  }

  async timesheetFor(employeeId: string, month: string, grant: AccessGrant): Promise<Timesheet> {
    await this.employees.get(employeeId, grant);
    return this.timesheet(employeeId, month, (from, to) =>
      this.assignments.planned(employeeId, from, to, grant),
    );
  }

  /** Confere a cadeia de hashes do funcionário (integridade das marcações). */
  async verify(employeeId: string, grant: AccessGrant) {
    await this.employees.get(employeeId, grant);
    const rows = await this.db.client.timeEntry.findMany({
      where: { employeeId },
      orderBy: { nsr: 'asc' },
      select: ENTRY_SELECT,
    });
    const result = verifyChain(
      rows.map((row) => ({
        id: row.id,
        previousHash: row.previousHash,
        hash: row.hash,
        content: contentOf(row),
      })),
    );
    return { ...result, entries: rows.length };
  }

  /**
   * Quadro do dia para a gestão: marcações e escala de cada funcionário ativo no escopo de
   * `time_entries:read`. O próprio registro de quem consulta fica de fora (segregação: o
   * próprio ponto é visto na área pessoal).
   */
  async daily(
    date: string,
    unitId: string | undefined,
    grant: AccessGrant,
  ): Promise<DailyAttendance> {
    if (!grant.scope) return { date, items: [] };
    const actor = await this.employees.actor(grant);
    const scope = employeeScopeWhere(grant.scope, actor);
    if (!scope) return { date, items: [] };

    const day = toCalendarDate(date);
    const employees = await this.db.client.employee.findMany({
      where: {
        AND: [
          scope,
          { hireDate: { lte: day } },
          { OR: [{ terminationDate: null }, { terminationDate: { gte: day } }] },
          ...(actor.employeeId ? [{ id: { not: actor.employeeId } }] : []),
          ...(unitId ? [{ unitId }] : []),
        ],
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: DAILY_LIMIT,
      select: {
        id: true,
        name: true,
        socialName: true,
        registrationNumber: true,
        unit: { select: { id: true, name: true, timezone: true } },
        department: { select: { id: true, name: true } },
      },
    });
    if (employees.length === 0) return { date, items: [] };

    const ids = employees.map((e) => e.id);
    const companyTz = await this.company.timezone();
    const settings = await this.settings.get();
    // Véspera: turno que atravessa a meia-noite pode puxar marcações de hoje para ontem.
    const planned = await this.assignments.planMany(ids, addDays(date, -1), date);
    const [rows, certificates] = await Promise.all([
      this.db.client.timeEntry.findMany({
        where: {
          employeeId: { in: ids },
          // Janela larga o bastante para qualquer fuso; o recorte exato é por dia de trabalho.
          recordedAt: {
            gte: fromZoned(addDays(date, -1), '00:00', 'UTC'),
            lt: fromZoned(addDays(date, 3), '00:00', 'UTC'),
          },
        },
        orderBy: { recordedAt: 'asc' },
        select: {
          id: true,
          employeeId: true,
          kind: true,
          recordedAt: true,
          geofenceStatus: true,
          lateReason: true,
          referencesEntryId: true,
        },
      }),
      this.db.client.medicalCertificate.findMany({
        where: {
          employeeId: { in: ids },
          status: 'accepted',
          startDate: { lte: day },
          endDate: { gte: day },
        },
        select: { employeeId: true, id: true },
      }),
    ]);
    const disregarded = new Set(
      rows.filter((r) => r.kind === 'disregard').map((r) => r.referencesEntryId),
    );
    const effective = rows.filter((r) => r.kind !== 'disregard' && !disregarded.has(r.id));
    const justified = new Set(certificates.map((c) => c.employeeId));

    return {
      date,
      items: employees.map((employee) => {
        const timezone = employee.unit.timezone ?? companyTz;
        const [today] = buildTimesheetDays({
          planned: planned.get(employee.id) ?? [],
          entries: effective.filter((r) => r.employeeId === employee.id),
          timezone,
          graceMinutes: settings.overnightGraceMinutes,
          pendingByDate: new Map(),
        }).filter((d) => d.date === date);
        const plannedDay = today?.planned ?? {
          date,
          unassigned: true,
          scheduleId: null,
          shift: null,
          flexibleWeeklyMinutes: null,
          holiday: null,
        };
        const entries = today?.entries ?? [];
        return {
          employee: {
            id: employee.id,
            name: employee.socialName ?? employee.name,
            registrationNumber: employee.registrationNumber,
            unit: { id: employee.unit.id, name: employee.unit.name },
            department: employee.department,
          },
          timezone,
          planned: plannedDay,
          entries,
          workedMinutes: today?.workedMinutes ?? 0,
          status: attendanceStatus(entries.length, plannedDay, justified.has(employee.id)),
        };
      }),
    };
  }

  // ─── Interno ──────────────────────────────────────────────────────────────────────

  private async timesheet(
    employeeId: string,
    month: string,
    plan: (from: string, to: string) => Promise<Timesheet['days'][number]['planned'][]>,
  ): Promise<Timesheet> {
    const employee = await this.employeeContext(employeeId);
    const settings = await this.settings.get();
    const timezone = employee.unit.timezone ?? (await this.company.timezone());
    const from = `${month}-01`;
    const to = addDays(addDays(from, 32).slice(0, 8) + '01', -1);
    // Um dia antes, para saber se o turno da véspera atravessa a meia-noite.
    const planned = await plan(addDays(from, -1), to);

    const rows = await this.db.client.timeEntry.findMany({
      where: {
        employeeId,
        recordedAt: {
          gte: fromZoned(from, '00:00', timezone),
          lt: fromZoned(addDays(to, 2), '00:00', timezone),
        },
      },
      orderBy: { recordedAt: 'asc' },
      select: {
        id: true,
        kind: true,
        recordedAt: true,
        geofenceStatus: true,
        lateReason: true,
        referencesEntryId: true,
      },
    });
    const disregarded = new Set(
      rows.filter((r) => r.kind === 'disregard').map((r) => r.referencesEntryId),
    );
    const effective = rows.filter((r) => r.kind !== 'disregard' && !disregarded.has(r.id));

    const pending = await this.db.client.timeAdjustmentRequest.findMany({
      where: { employeeId, status: 'pending' },
      select: { proposedAt: true, targetEntryId: true },
    });
    const pendingByDate = new Map<string, number>();
    for (const request of pending) {
      const instant =
        request.proposedAt ?? rows.find((r) => r.id === request.targetEntryId)?.recordedAt ?? null;
      if (!instant) continue;
      const date = toZoned(instant, timezone).date;
      pendingByDate.set(date, (pendingByDate.get(date) ?? 0) + 1);
    }

    const justifications = await this.certificates.acceptedBetween(employeeId, from, to);

    const days = buildTimesheetDays({
      planned,
      entries: effective,
      timezone,
      graceMinutes: settings.overnightGraceMinutes,
      pendingByDate,
      justifications,
    }).filter((day) => day.date >= from);

    return {
      month,
      employee: {
        id: employee.id,
        name: employee.socialName ?? employee.name,
        registrationNumber: employee.registrationNumber,
      },
      timezone,
      days,
      totals: {
        workedMinutes: days.reduce((sum, d) => sum + d.workedMinutes, 0),
        plannedMinutes: days.reduce((sum, d) => sum + (d.planned.shift?.workMinutes ?? 0), 0),
      },
    };
  }

  /**
   * Dia de trabalho a que pertence o instante `at` (o turno que vira a meia-noite fica no dia
   * em que começou, mesma regra do espelho) e as marcações efetivas desse dia.
   */
  private async workDay(
    employee: { id: string; unit: { timezone: string | null } },
    userId: string,
    at: Date,
    settings: ClockSettings,
  ) {
    const timezone = employee.unit.timezone ?? (await this.company.timezone());
    const local = toZoned(at, timezone);
    const planned = await this.assignments.mine(
      userId,
      addDays(local.date, -2),
      addDays(local.date, 1),
    );
    const plannedByDate = new Map(planned.map((d) => [d.date, d]));
    const grace = settings.overnightGraceMinutes;
    const workDate = workDateOf(local, plannedByDate, grace);

    const rows = await this.db.client.timeEntry.findMany({
      where: {
        employeeId: employee.id,
        recordedAt: {
          gte: fromZoned(workDate, '00:00', timezone),
          lt: fromZoned(addDays(workDate, 2), '00:00', timezone),
        },
      },
      orderBy: { recordedAt: 'asc' },
      select: { id: true, kind: true, recordedAt: true, referencesEntryId: true, source: true },
    });
    const disregarded = new Set(
      rows.filter((r) => r.kind === 'disregard').map((r) => r.referencesEntryId),
    );
    const entries = rows
      .filter((r) => r.kind !== 'disregard' && !disregarded.has(r.id))
      .map((r) => ({ row: r, local: toZoned(r.recordedAt, timezone) }))
      .filter(({ local: l }) => workDateOf(l, plannedByDate, grace) === workDate)
      .map(({ row, local: l }) => ({
        localTime: l.time,
        nextDay: l.date !== workDate,
        offline: row.source === OFFLINE_SOURCE,
      }));

    const unassigned: PlannedDay = {
      date: workDate,
      unassigned: true,
      scheduleId: null,
      shift: null,
      flexibleWeeklyMinutes: null,
      holiday: null,
    };
    return {
      workDate,
      timezone,
      planned: plannedByDate.get(workDate) ?? unassigned,
      entries,
    };
  }

  private async listFor(
    employeeId: string,
    unitTz: string | null,
    from: string,
    to: string,
  ): Promise<TimeEntry[]> {
    const companyTz = await this.company.timezone();
    const timezone = unitTz ?? companyTz;
    const rows = await this.db.client.timeEntry.findMany({
      where: {
        employeeId,
        recordedAt: {
          gte: fromZoned(from, '00:00', timezone),
          lt: fromZoned(addDays(to, 1), '00:00', timezone),
        },
      },
      orderBy: { nsr: 'asc' },
      select: { id: true },
    });
    return this.toEntries(
      rows.map((r) => r.id),
      companyTz,
    );
  }

  private async toEntries(ids: string[], companyTz: string): Promise<TimeEntry[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.client.timeEntry.findMany({
      where: { id: { in: ids } },
      orderBy: { nsr: 'asc' },
      select: ENTRY_SELECT,
    });
    const disregards = await this.db.client.timeEntry.findMany({
      where: { referencesEntryId: { in: ids }, kind: 'disregard' },
      select: { referencesEntryId: true },
    });
    const disregarded = new Set(disregards.map((d) => d.referencesEntryId));
    return rows.map((row) => {
      const timezone = row.unit.timezone ?? companyTz;
      const local = toZoned(row.recordedAt, timezone);
      return {
        id: row.id,
        nsr: row.nsr.toString(),
        kind: row.kind,
        recordedAt: row.recordedAt.toISOString(),
        deviceRecordedAt: row.deviceRecordedAt?.toISOString() ?? null,
        localDate: local.date,
        localTime: local.time,
        timezone,
        unit: { id: row.unit.id, name: row.unit.name },
        geofenceStatus: row.geofenceStatus,
        distanceMeters: row.distanceMeters,
        accuracyMeters: row.accuracyMeters,
        hasSelfie: row.selfieFileId !== null,
        lateReason: row.lateReason,
        referencesEntryId: row.referencesEntryId,
        disregarded: disregarded.has(row.id),
        offline: row.source === OFFLINE_SOURCE,
        hash: row.hash,
      };
    });
  }

  private async ownEmployee(userId: string) {
    const own = await this.db.client.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!own) {
      throw fail(
        ProblemType.NoEmployeeRecord,
        HttpStatus.FORBIDDEN,
        'Seu usuário não está ligado a um cadastro de funcionário.',
      );
    }
    return this.employeeContext(own.id);
  }

  async employeeContext(employeeId: string) {
    return this.db.client.employee.findUniqueOrThrow({
      where: { id: employeeId },
      select: {
        id: true,
        userId: true,
        name: true,
        socialName: true,
        registrationNumber: true,
        cpf: true,
        pis: true,
        terminationDate: true,
        unit: {
          select: {
            id: true,
            name: true,
            timezone: true,
            latitude: true,
            longitude: true,
            geofenceRadiusMeters: true,
            street: true,
            number: true,
            district: true,
            city: true,
            state: true,
          },
        },
      },
    });
  }
}

/**
 * Instante a partir do qual a próxima marcação é atraso, em ISO, já com a tolerância:
 * - entrada do dia: início do turno;
 * - volta do intervalo (empresa que marca o intervalo): saída para o intervalo mais a duração
 *   do intervalo do turno.
 * null quando a próxima marcação é uma saída, não há turno (sem escala não há horário de
 * referência) ou a empresa não exige o motivo.
 */
function entryLateAfter(
  day: {
    workDate: string;
    timezone: string;
    planned: PlannedDay;
    entries: readonly { localTime: string; nextDay: boolean }[];
  },
  settings: ClockSettings,
): string | null {
  const shift = day.planned.shift;
  if (!settings.lateReasonRequired || !shift) return null;
  const tolerance = settings.lateToleranceMinutes * 60_000;
  if (day.entries.length === 0) {
    const start = fromZoned(day.workDate, shift.start, day.timezone);
    return new Date(start.getTime() + tolerance).toISOString();
  }
  const breakStart = day.entries[1];
  if (day.entries.length === 2 && settings.breakPunches && breakStart && shift.breakMinutes > 0) {
    const date = breakStart.nextDay ? addDays(day.workDate, 1) : day.workDate;
    const out = fromZoned(date, breakStart.localTime, day.timezone);
    return new Date(out.getTime() + shift.breakMinutes * 60_000 + tolerance).toISOString();
  }
  return null;
}

/** HH:MM:SS no fuso (o comprovante mostra os segundos). */
function toZonedSeconds(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(instant);
}
