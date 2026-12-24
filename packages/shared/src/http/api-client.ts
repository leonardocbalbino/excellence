import { z } from 'zod';
import {
  type AssignRolesInput,
  assignRolesInputSchema,
  myAccessSchema,
  permissionInfoSchema,
  type RoleInput,
  roleInputSchema,
  roleSchema,
  userWithRolesSchema,
} from '../access-control/roles.schemas.js';
import {
  type AuditLogQuery,
  auditLogPageSchema,
  auditLogQuerySchema,
} from '../audit/audit.schemas.js';
import {
  type AccountInput,
  accountInputSchema,
  authenticatedResponseSchema,
  authUserSchema,
  type ForgotPasswordInput,
  forgotPasswordInputSchema,
  type LoginRequest,
  loginRequestSchema,
  loginResponseSchema,
  mfaActivateResponseSchema,
  type MfaCodeRequest,
  mfaCodeRequestSchema,
  mfaSetupResponseSchema,
  type RefreshRequest,
  refreshRequestSchema,
  type ResetPasswordInput,
  resetPasswordInputSchema,
} from '../auth/auth.schemas.js';
import {
  type ProblemDetails,
  ProblemType,
  problemDetailsSchema,
} from '../errors/problem-details.js';
import {
  type AvatarInput,
  avatarInputSchema,
  downloadLinkSchema,
  myAvatarSchema,
  storedFileSchema,
  type UploadRequest,
  uploadRequestSchema,
  uploadTicketSchema,
} from '../files/files.schemas.js';
import {
  type CompanyInput,
  companyInputSchema,
  companySchema,
  departmentInputSchema,
  departmentSchema,
  laborUnionInputSchema,
  laborUnionSchema,
  positionInputSchema,
  positionSchema,
  unitInputSchema,
  unitSchema,
} from '../organization/organization.schemas.js';
import {
  type ChangePasswordInput,
  changePasswordInputSchema,
  type CreateAccountInput,
  createAccountInputSchema,
  createdAccountSchema,
  sentResetLinkSchema,
  employeeAccountSchema,
  type EmployeeImportRequest,
  employeeImportReportSchema,
  employeeImportRequestSchema,
  type EmployeeInput,
  employeeInputSchema,
  type EmployeeListQuery,
  employeeListQuerySchema,
  employeePageSchema,
  employeeHistoryEventSchema,
  employeeSchema,
  type EmployeeUnitInput,
  employeeUnitInputSchema,
} from '../workforce/employees.schemas.js';
import {
  type HolidayInput,
  holidayInputSchema,
  holidaySchema,
  plannedDaySchema,
  type ScheduleAssignmentInput,
  scheduleAssignmentInputSchema,
  scheduleAssignmentSchema,
  shiftInputSchema,
  shiftSchema,
  workScheduleInputSchema,
  workScheduleSchema,
} from '../scheduling/scheduling.schemas.js';
import {
  type AdjustmentDecision,
  adjustmentDecisionSchema,
  type AdjustmentInput,
  adjustmentInputSchema,
  adjustmentSchema,
  type ClockInput,
  clockInputSchema,
  clockReceiptSchema,
  type ClockSettings,
  chainVerificationSchema,
  clockSettingsSchema,
  type DailyAttendanceQuery,
  dailyAttendanceSchema,
  timeEntrySchema,
  timesheetSchema,
} from '../time-tracking/time-tracking.schemas.js';
import { clockDaySchema } from '../time-tracking/clock-day.js';
import {
  myPatrolsSchema,
  type PatrolCheckinInput,
  patrolCheckinInputSchema,
  patrolBoardSchema,
  type PatrolOccurrenceInput,
  patrolOccurrenceInputSchema,
  type PatrolOccurrenceListQuery,
  type PatrolOccurrenceResolution,
  patrolOccurrenceResolutionSchema,
  patrolOccurrenceSchema,
  patrolPointInputSchema,
  patrolPointSchema,
  patrolRouteInputSchema,
  patrolRouteSchema,
  type PatrolRunFinish,
  patrolRunFinishSchema,
  type PatrolRunPhotoInput,
  patrolRunPhotoInputSchema,
  patrolRunSchema,
  patrolRunStartSchema,
  unitPatrolSummarySchema,
} from '../patrols/patrols.schemas.js';
import {
  type CameraInput,
  cameraInputSchema,
  cameraSchema,
  cameraStatusSchema,
  cameraStreamSchema,
} from '../gate/cameras.schemas.js';
import {
  accessEventSchema,
  type AccessEventListQuery,
  accessEventListQuerySchema,
  type AccessPointInput,
  accessPointInputSchema,
  accessPointSchema,
  gateAgentInputSchema,
  type GateAgentInput,
  gateAgentSchema,
  gateAgentTokenSchema,
} from '../gate/devices.schemas.js';
import {
  type FaceLinkInput,
  faceLinkInputSchema,
  faceLinkSchema,
  publicEnrollmentSchema,
  type PublicFaceSubmit,
  publicFaceSubmitSchema,
  type PublicFaceUpload,
  publicFaceUploadSchema,
} from '../gate/enrollment.schemas.js';
import {
  gateUnitSchema,
  type ResidenceInput,
  residenceInputSchema,
  residenceSchema,
  type ResidentInput,
  residentInputSchema,
  residentAccountCreatedSchema,
  type ResidentAccountInput,
  residentAccountInputSchema,
  type ResidentListQuery,
  residentSchema,
  type UnitGateFeaturesInput,
  unitGateFeaturesInputSchema,
  unitGateFeaturesSchema,
} from '../gate/gate.schemas.js';
import {
  type VisitorInput,
  visitorInputSchema,
  type VisitorListQuery,
  visitorSchema,
} from '../gate/visitors.schemas.js';
import {
  type VehicleInput,
  vehicleInputSchema,
  type VehicleListQuery,
  vehicleSchema,
  type VehicleTagInput,
  vehicleTagInputSchema,
} from '../gate/vehicles.schemas.js';
import {
  type PlatformCompanyInput,
  platformCompanyCreatedSchema,
  platformCompanyInputSchema,
  platformCompanySchema,
  type SwitchCompanyInput,
  switchCompanyInputSchema,
} from '../platform/platform.schemas.js';
import {
  benefitInputSchema,
  benefitSchema,
  type EmployeeBenefitInput,
  employeeBenefitInputSchema,
  employeeBenefitSchema,
  myBenefitSchema,
  usefulLinkInputSchema,
  usefulLinkSchema,
} from '../benefits/benefits.schemas.js';
import {
  type BenefitDaysAdjustmentInput,
  benefitDaysAdjustmentInputSchema,
  benefitDaysSummarySchema,
  myPayrollPreviewSchema,
  payrollGenerateSchema,
  payrollPeriodDetailSchema,
  payrollPeriodSchema,
  type ScheduleRateInput,
  scheduleRateInputSchema,
  scheduleRateSchema,
  unitMonthlySummarySchema,
} from '../payroll/payroll.schemas.js';
import {
  conversationDetailSchema,
  type ConversationListQuery,
  type ConversationMessageInput,
  conversationMessageInputSchema,
  conversationMessageSchema,
  type ConversationStart,
  conversationStartSchema,
  conversationSummarySchema,
  conversationUnreadSchema,
  type PushDeviceInput,
  pushDeviceInputSchema,
} from '../conversations/conversations.schemas.js';
import {
  type AnnouncementInput,
  announcementInputSchema,
  announcementReceiptSchema,
  announcementSchema,
  type AnnouncementStatus,
  myAnnouncementFeedSchema,
  myAnnouncementSchema,
} from '../announcements/announcements.schemas.js';
import {
  type MedicalCertificateInput,
  medicalCertificateInputSchema,
  type MedicalCertificateListQuery,
  type MedicalCertificateReview,
  medicalCertificateReviewSchema,
  medicalCertificateSchema,
  medicalCertificateSensitiveSchema,
} from '../medical/medical-certificates.schemas.js';

/** Erro HTTP da API, com o Problem Details (RFC 7807) já interpretado. */
export class ApiError extends Error {
  constructor(readonly problem: ProblemDetails) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
  }

  get status(): number {
    return this.problem.status;
  }

  get type(): string {
    return this.problem.type;
  }

  /** Erros de validação por campo, prontos para exibir no formulário. */
  get fieldErrors(): Record<string, string> {
    return Object.fromEntries((this.problem.errors ?? []).map((e) => [e.path, e.message]));
  }
}

/** Falha de rede ou resposta fora do contrato. */
export class ApiUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ApiUnavailableError';
  }
}

export interface ApiClientOptions {
  /** Ex.: "/api/v1" (web, mesma origem) ou "https://api.exemplo.com.br/api/v1" (mobile). */
  baseUrl: string;
  /** Access token atual, ou null. */
  getAccessToken: () => string | null;
  /**
   * Renova a sessão quando uma chamada autenticada recebe 401. Devolve true se renovou;
   * a chamada original é repetida uma vez.
   */
  refreshSession?: () => Promise<boolean>;
  fetch?: typeof fetch;
  /** Origem registrada nas marcações de ponto. */
  clientName?: 'web' | 'mobile';
  /** Versão do app (X-Client-Version): a API libera regras novas só para quem as conhece. */
  clientVersion?: string;
  /** "include" no web, para o cookie httpOnly do refresh token. */
  credentials?: RequestCredentials;
}

interface RequestOptions<T extends z.ZodType | undefined> {
  body?: unknown;
  /** Valida (e transforma) o corpo antes do envio; erro vira Promise rejeitada. */
  bodySchema?: z.ZodType;
  query?: Record<string, string | number | undefined>;
  schema?: T;
  /** Token específico (ex.: token de MFA) no lugar do access token. */
  token?: string;
  /** Headers extras (ex.: Idempotency-Key). */
  headers?: Record<string, string>;
  /** false: não tenta renovar a sessão em 401 (login, refresh, MFA). */
  retryOnUnauthorized?: boolean;
}

type Result<T extends z.ZodType | undefined> = T extends z.ZodType ? z.output<T> : undefined;

/**
 * Client HTTP tipado da API. Entradas são validadas com os mesmos schemas da API e as
 * respostas são conferidas contra o contrato antes de chegar à tela.
 */
export function createApiClient(options: ApiClientOptions) {
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);

  /** Envia a requisição (com renovação de sessão em 401) e devolve a resposta já checada. */
  async function execute(
    method: string,
    path: string,
    opts: RequestOptions<z.ZodType | undefined>,
  ): Promise<Response> {
    const body: unknown = opts.bodySchema ? opts.bodySchema.parse(opts.body) : opts.body;
    const url = new URL(`${options.baseUrl}${path}`, 'http://placeholder');
    for (const [key, value] of Object.entries(opts.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const relative = options.baseUrl.startsWith('http')
      ? url.toString()
      : `${url.pathname}${url.search}`;

    const send = () => {
      const token = opts.token ?? options.getAccessToken();
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (options.clientName) headers['X-Client'] = options.clientName;
      if (options.clientVersion) headers['X-Client-Version'] = options.clientVersion;
      Object.assign(headers, opts.headers);
      if (token) headers.Authorization = `Bearer ${token}`;
      return doFetch(relative, {
        method,
        headers,
        credentials: options.credentials ?? 'same-origin',
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    };

    let response: Response;
    try {
      response = await send();
      if (
        response.status === 401 &&
        opts.retryOnUnauthorized !== false &&
        !opts.token &&
        options.refreshSession &&
        (await isUnauthenticated(response.clone())) &&
        (await options.refreshSession())
      ) {
        response = await send();
      }
    } catch (error) {
      throw new ApiUnavailableError('Não foi possível falar com o servidor.', { cause: error });
    }

    if (!response.ok) throw new ApiError(await readProblem(response));
    return response;
  }

  async function request<T extends z.ZodType | undefined = undefined>(
    method: string,
    path: string,
    opts: RequestOptions<T> = {},
  ): Promise<Result<T>> {
    const response = await execute(method, path, opts);
    if (response.status === 204 || !opts.schema) return undefined as Result<T>;
    const parsed = opts.schema.safeParse(await response.json());
    if (!parsed.success) {
      throw new ApiUnavailableError(`Resposta fora do contrato em ${method} ${path}`, {
        cause: parsed.error,
      });
    }
    return parsed.data as Result<T>;
  }

  /** Resposta em texto (ex.: modelo de planilha CSV). */
  async function requestText(method: string, path: string): Promise<string> {
    return (await execute(method, path, {})).text();
  }

  /** Cadastro simples: listar, ler, criar, alterar e excluir. */
  function crud<Out extends z.ZodType, In extends z.ZodType>(
    path: string,
    schema: Out,
    inputSchema: In,
  ) {
    const item = (id: string) => `${path}/${encodeURIComponent(id)}`;
    return {
      list: (includeInactive = false) =>
        request('GET', path, {
          query: { includeInactive: String(includeInactive) },
          schema: z.array(schema),
        }),
      get: (id: string) => request('GET', item(id), { schema }),
      create: (input: z.input<In>) =>
        request('POST', path, { body: input, bodySchema: inputSchema, schema }),
      update: (id: string, input: z.input<In>) =>
        request('PUT', item(id), { body: input, bodySchema: inputSchema, schema }),
      remove: (id: string) => request('DELETE', item(id)),
    };
  }

  /** Turnos e escalas: com `unitId`, só os do posto e os gerais (ADR 0020). */
  function unitCatalog<Out extends z.ZodType, In extends z.ZodType>(
    path: string,
    schema: Out,
    inputSchema: In,
  ) {
    return {
      ...crud(path, schema, inputSchema),
      list: (includeInactive = false, unitId?: string) =>
        request('GET', path, {
          query: { includeInactive: String(includeInactive), ...(unitId ? { unitId } : {}) },
          schema: z.array(schema),
        }),
    };
  }

  const noRetry = { retryOnUnauthorized: false } as const;

  return {
    request,
    requestText,
    company: {
      get: () => request('GET', '/company', { schema: companySchema }),
      update: (input: CompanyInput) =>
        request('PUT', '/company', {
          body: input,
          bodySchema: companyInputSchema,
          schema: companySchema,
        }),
    },
    units: crud('/units', unitSchema, unitInputSchema),
    departments: crud('/departments', departmentSchema, departmentInputSchema),
    positions: crud('/positions', positionSchema, positionInputSchema),
    unions: crud('/unions', laborUnionSchema, laborUnionInputSchema),
    patrolPoints: {
      ...crud('/patrol-points', patrolPointSchema, patrolPointInputSchema),
      /** Gera um novo QR: o impresso antes deixa de valer. */
      regenerateCode: (id: string) =>
        request('POST', `/patrol-points/${encodeURIComponent(id)}/code`, {
          schema: patrolPointSchema,
        }),
    },
    patrolRoutes: crud('/patrol-routes', patrolRouteSchema, patrolRouteInputSchema),
    benefits: {
      ...crud('/benefits', benefitSchema, benefitInputSchema),
      mine: () => request('GET', '/me/benefits', { schema: z.array(myBenefitSchema) }),
      ofEmployee: (employeeId: string) =>
        request('GET', `/employees/${encodeURIComponent(employeeId)}/benefits`, {
          schema: z.array(employeeBenefitSchema),
        }),
      assign: (employeeId: string, input: EmployeeBenefitInput) =>
        request('POST', `/employees/${encodeURIComponent(employeeId)}/benefits`, {
          body: input,
          bodySchema: employeeBenefitInputSchema,
          schema: employeeBenefitSchema,
        }),
      updateAssignment: (employeeId: string, id: string, input: EmployeeBenefitInput) =>
        request(
          'PUT',
          `/employees/${encodeURIComponent(employeeId)}/benefits/${encodeURIComponent(id)}`,
          { body: input, bodySchema: employeeBenefitInputSchema, schema: employeeBenefitSchema },
        ),
      removeAssignment: (employeeId: string, id: string) =>
        request(
          'DELETE',
          `/employees/${encodeURIComponent(employeeId)}/benefits/${encodeURIComponent(id)}`,
        ),
    },
    conversations: {
      // ─── Funcionário ───
      mine: () =>
        request('GET', '/me/conversations', { schema: z.array(conversationSummarySchema) }),
      start: (input: ConversationStart) =>
        request('POST', '/me/conversations', {
          body: input,
          bodySchema: conversationStartSchema,
          schema: conversationDetailSchema,
        }),
      /** Abrir marca como lidas as mensagens do RH. */
      openMine: (id: string) =>
        request('GET', `/me/conversations/${encodeURIComponent(id)}`, {
          schema: conversationDetailSchema,
        }),
      replyMine: (id: string, input: ConversationMessageInput) =>
        request('POST', `/me/conversations/${encodeURIComponent(id)}/messages`, {
          body: input,
          bodySchema: conversationMessageInputSchema,
          schema: conversationMessageSchema,
        }),
      myUnread: () =>
        request('GET', '/me/conversations/unread', { schema: conversationUnreadSchema }),
      /** Link temporário de um anexo da conversa (funcionário ou RH). */
      attachment: (conversationId: string, fileId: string) =>
        request(
          'GET',
          `/conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(fileId)}`,
          { schema: downloadLinkSchema },
        ),
      // ─── RH ───
      list: (query: ConversationListQuery = {}) =>
        request('GET', '/conversations', { query, schema: z.array(conversationSummarySchema) }),
      get: (id: string) =>
        request('GET', `/conversations/${encodeURIComponent(id)}`, {
          schema: conversationDetailSchema,
        }),
      reply: (id: string, input: ConversationMessageInput) =>
        request('POST', `/conversations/${encodeURIComponent(id)}/messages`, {
          body: input,
          bodySchema: conversationMessageInputSchema,
          schema: conversationMessageSchema,
        }),
      close: (id: string) =>
        request('POST', `/conversations/${encodeURIComponent(id)}/close`, {
          schema: conversationSummarySchema,
        }),
      reopen: (id: string) =>
        request('POST', `/conversations/${encodeURIComponent(id)}/reopen`, {
          schema: conversationSummarySchema,
        }),
      unread: () => request('GET', '/conversations/unread', { schema: conversationUnreadSchema }),
    },
    profile: {
      /** Link temporário da foto de perfil do usuário logado (null = sem foto). */
      avatar: () => request('GET', '/me/avatar', { schema: myAvatarSchema }),
      setAvatar: (input: AvatarInput) =>
        request('PUT', '/me/avatar', {
          body: input,
          bodySchema: avatarInputSchema,
          schema: myAvatarSchema,
        }),
      removeAvatar: () => request('DELETE', '/me/avatar'),
    },
    push: {
      /** Registra o aparelho para receber notificações (app mobile). */
      register: (input: PushDeviceInput) =>
        request('POST', '/me/push-devices', { body: input, bodySchema: pushDeviceInputSchema }),
      unregister: (token: string) =>
        request('DELETE', `/me/push-devices/${encodeURIComponent(token)}`),
    },
    usefulLinks: {
      ...crud('/useful-links', usefulLinkSchema, usefulLinkInputSchema),
      mine: () => request('GET', '/me/useful-links', { schema: z.array(usefulLinkSchema) }),
    },
    payroll: {
      list: () => request('GET', '/payroll-periods', { schema: z.array(payrollPeriodSchema) }),
      get: (id: string) =>
        request('GET', `/payroll-periods/${encodeURIComponent(id)}`, {
          schema: payrollPeriodDetailSchema,
        }),
      /** Gera (ou gera de novo, se não estiver fechado) o fechamento do mês. */
      generate: (month: string) =>
        request('POST', '/payroll-periods', {
          body: { month },
          bodySchema: payrollGenerateSchema,
          schema: payrollPeriodDetailSchema,
        }),
      publish: (id: string) =>
        request('POST', `/payroll-periods/${encodeURIComponent(id)}/publish`, {
          schema: payrollPeriodSchema,
        }),
      close: (id: string) =>
        request('POST', `/payroll-periods/${encodeURIComponent(id)}/close`, {
          schema: payrollPeriodSchema,
        }),
      /** Arquivo CSV para o escritório de contabilidade. */
      exportCsv: (id: string) =>
        requestText('GET', `/payroll-periods/${encodeURIComponent(id)}/export`),
      mine: () =>
        request('GET', '/me/payroll-previews', { schema: z.array(myPayrollPreviewSchema) }),
      /** Valores por plantão das escalas do posto, com vigência mensal. */
      rates: (unitId: string) =>
        request('GET', `/units/${encodeURIComponent(unitId)}/schedule-rates`, {
          schema: z.array(scheduleRateSchema),
        }),
      saveRate: (unitId: string, input: ScheduleRateInput) =>
        request('PUT', `/units/${encodeURIComponent(unitId)}/schedule-rates`, {
          body: input,
          bodySchema: scheduleRateInputSchema,
          schema: scheduleRateSchema,
        }),
      removeRate: (unitId: string, rateId: string) =>
        request(
          'DELETE',
          `/units/${encodeURIComponent(unitId)}/schedule-rates/${encodeURIComponent(rateId)}`,
        ),
      /** Resumo do mês do posto (calculado na hora). */
      unitSummary: (unitId: string, month: string) =>
        request('GET', `/units/${encodeURIComponent(unitId)}/monthly-summary`, {
          query: { month },
          schema: unitMonthlySummarySchema,
        }),
      /** VA e VT do mês por funcionário, com o resumo da empresa e dos postos. */
      benefitDays: (month: string, employeeId?: string) =>
        request('GET', '/benefit-days', {
          query: { month, ...(employeeId ? { employeeId } : {}) },
          schema: benefitDaysSummarySchema,
        }),
      /** Lança (ou troca) a exceção no VA ou VT de um funcionário no mês. */
      adjustBenefitDays: (input: BenefitDaysAdjustmentInput) =>
        request('PUT', '/benefit-days/adjustments', {
          body: input,
          bodySchema: benefitDaysAdjustmentInputSchema,
        }),
      /** Desfaz a exceção: o valor volta a ser o calculado. */
      removeBenefitDaysAdjustment: (id: string) =>
        request('DELETE', `/benefit-days/adjustments/${encodeURIComponent(id)}`),
    },
    patrols: {
      mine: () => request('GET', '/me/patrols', { schema: myPatrolsSchema }),
      /** Inicia a ronda. Use a mesma idempotencyKey ao reenviar. */
      start: (routeId: string, idempotencyKey: string) =>
        request('POST', '/me/patrol-runs', {
          body: { routeId },
          bodySchema: patrolRunStartSchema,
          schema: patrolRunSchema,
          headers: { 'Idempotency-Key': idempotencyKey },
        }),
      checkin: (runId: string, input: PatrolCheckinInput, idempotencyKey: string) =>
        request('POST', `/me/patrol-runs/${encodeURIComponent(runId)}/checkins`, {
          body: input,
          bodySchema: patrolCheckinInputSchema,
          schema: patrolRunSchema,
          headers: { 'Idempotency-Key': idempotencyKey },
        }),
      finish: (runId: string, input: PatrolRunFinish = {}) =>
        request('POST', `/me/patrol-runs/${encodeURIComponent(runId)}/finish`, {
          body: input,
          bodySchema: patrolRunFinishSchema,
          schema: patrolRunSchema,
        }),
      /** Foto de presença na ronda em andamento (o arquivo vai antes, finalidade patrol_photo). */
      addPhoto: (runId: string, input: PatrolRunPhotoInput) =>
        request('POST', `/me/patrol-runs/${encodeURIComponent(runId)}/photos`, {
          body: input,
          bodySchema: patrolRunPhotoInputSchema,
          schema: patrolRunSchema,
        }),
      runPhoto: (runId: string, photoId: string) =>
        request(
          'GET',
          `/patrol-runs/${encodeURIComponent(runId)}/photos/${encodeURIComponent(photoId)}`,
          { schema: downloadLinkSchema },
        ),
      board: (date: string) =>
        request('GET', '/patrol-runs/board', { query: { date }, schema: patrolBoardSchema }),
      get: (runId: string) =>
        request('GET', `/patrol-runs/${encodeURIComponent(runId)}`, { schema: patrolRunSchema }),
      // ─── Ocorrências (ADR 0024) ───
      /** Registra uma ocorrência na ronda em andamento (vai por e-mail aos destinatários do posto). */
      reportOccurrence: (runId: string, input: PatrolOccurrenceInput) =>
        request('POST', `/me/patrol-runs/${encodeURIComponent(runId)}/occurrences`, {
          body: input,
          bodySchema: patrolOccurrenceInputSchema,
          schema: patrolOccurrenceSchema,
        }),
      occurrences: (query: PatrolOccurrenceListQuery = {}) =>
        request('GET', '/patrol-occurrences', {
          query,
          schema: z.array(patrolOccurrenceSchema),
        }),
      occurrence: (id: string) =>
        request('GET', `/patrol-occurrences/${encodeURIComponent(id)}`, {
          schema: patrolOccurrenceSchema,
        }),
      occurrencePhoto: (id: string) =>
        request('GET', `/patrol-occurrences/${encodeURIComponent(id)}/photo`, {
          schema: downloadLinkSchema,
        }),
      resolveOccurrence: (id: string, input: PatrolOccurrenceResolution) =>
        request('PUT', `/patrol-occurrences/${encodeURIComponent(id)}/resolution`, {
          body: input,
          bodySchema: patrolOccurrenceResolutionSchema,
          schema: patrolOccurrenceSchema,
        }),
      /** Reenvia o e-mail da ocorrência aos destinatários atuais do posto. */
      resendOccurrence: (id: string) =>
        request('POST', `/patrol-occurrences/${encodeURIComponent(id)}/email`, {
          schema: patrolOccurrenceSchema,
        }),
      unitSummary: (unitId: string, month: string) =>
        request('GET', `/units/${encodeURIComponent(unitId)}/patrol-summary`, {
          query: { month },
          schema: unitPatrolSummarySchema,
        }),
    },
    // ─── Portaria (ADR 0025) ───
    gate: {
      /** Condomínios com alguma função da portaria ligada, no escopo de quem consulta. */
      units: () => request('GET', '/gate/units', { schema: z.array(gateUnitSchema) }),
      features: (unitId: string) =>
        request('GET', `/units/${encodeURIComponent(unitId)}/gate-features`, {
          schema: unitGateFeaturesSchema,
        }),
      setFeatures: (unitId: string, input: UnitGateFeaturesInput) =>
        request('PUT', `/units/${encodeURIComponent(unitId)}/gate-features`, {
          body: input,
          bodySchema: unitGateFeaturesInputSchema,
          schema: unitGateFeaturesSchema,
        }),
      residences: (unitId: string) =>
        request('GET', `/units/${encodeURIComponent(unitId)}/residences`, {
          schema: z.array(residenceSchema),
        }),
      createResidence: (unitId: string, input: ResidenceInput) =>
        request('POST', `/units/${encodeURIComponent(unitId)}/residences`, {
          body: input,
          bodySchema: residenceInputSchema,
          schema: residenceSchema,
        }),
      updateResidence: (unitId: string, id: string, input: ResidenceInput) =>
        request(
          'PUT',
          `/units/${encodeURIComponent(unitId)}/residences/${encodeURIComponent(id)}`,
          { body: input, bodySchema: residenceInputSchema, schema: residenceSchema },
        ),
      removeResidence: (unitId: string, id: string) =>
        request(
          'DELETE',
          `/units/${encodeURIComponent(unitId)}/residences/${encodeURIComponent(id)}`,
        ),
      residents: (query: ResidentListQuery) =>
        request('GET', '/residents', { query, schema: z.array(residentSchema) }),
      resident: (id: string) =>
        request('GET', `/residents/${encodeURIComponent(id)}`, { schema: residentSchema }),
      createResident: (input: ResidentInput) =>
        request('POST', '/residents', {
          body: input,
          bodySchema: residentInputSchema,
          schema: residentSchema,
        }),
      updateResident: (id: string, input: ResidentInput) =>
        request('PUT', `/residents/${encodeURIComponent(id)}`, {
          body: input,
          bodySchema: residentInputSchema,
          schema: residentSchema,
        }),
      /** Login no sistema para quem mora (morador ou síndico), com senha temporária. */
      createResidentAccount: (residentId: string, input: ResidentAccountInput) =>
        request('POST', `/residents/${encodeURIComponent(residentId)}/account`, {
          body: input,
          bodySchema: residentAccountInputSchema,
          schema: residentAccountCreatedSchema,
        }),
      /** Desativa o login de quem mora (as sessões abertas caem). */
      disableResidentAccount: (residentId: string) =>
        request('DELETE', `/residents/${encodeURIComponent(residentId)}/account`),
      /** Gera o link do cadastro facial (invalida o anterior) e envia por e-mail, se pedido. */
      faceLink: (residentId: string, input: FaceLinkInput) =>
        request('POST', `/residents/${encodeURIComponent(residentId)}/face-link`, {
          body: input,
          bodySchema: faceLinkInputSchema,
          schema: faceLinkSchema,
        }),
      /** Apaga o rosto da pessoa (sai dos leitores na próxima sincronização). */
      removeFace: (residentId: string) =>
        request('DELETE', `/residents/${encodeURIComponent(residentId)}/face`),
      facePhoto: (residentId: string) =>
        request('GET', `/residents/${encodeURIComponent(residentId)}/face`, {
          schema: downloadLinkSchema,
        }),
      vehicles: (query: VehicleListQuery) =>
        request('GET', '/vehicles', { query, schema: z.array(vehicleSchema) }),
      createVehicle: (input: VehicleInput) =>
        request('POST', '/vehicles', {
          body: input,
          bodySchema: vehicleInputSchema,
          schema: vehicleSchema,
        }),
      updateVehicle: (id: string, input: VehicleInput) =>
        request('PUT', `/vehicles/${encodeURIComponent(id)}`, {
          body: input,
          bodySchema: vehicleInputSchema,
          schema: vehicleSchema,
        }),
      /** Ativa (ou troca) a tag do veículo: vai para os leitores na próxima sincronização. */
      activateVehicleTag: (id: string, input: VehicleTagInput) =>
        request('PUT', `/vehicles/${encodeURIComponent(id)}/tag`, {
          body: input,
          bodySchema: vehicleTagInputSchema,
          schema: vehicleSchema,
        }),
      removeVehicleTag: (id: string) =>
        request('DELETE', `/vehicles/${encodeURIComponent(id)}/tag`, { schema: vehicleSchema }),
      visitors: (query: VisitorListQuery) =>
        request('GET', '/visitors', { query, schema: z.array(visitorSchema) }),
      createVisitor: (input: VisitorInput) =>
        request('POST', '/visitors', {
          body: input,
          bodySchema: visitorInputSchema,
          schema: visitorSchema,
        }),
      updateVisitor: (id: string, input: VisitorInput) =>
        request('PUT', `/visitors/${encodeURIComponent(id)}`, {
          body: input,
          bodySchema: visitorInputSchema,
          schema: visitorSchema,
        }),
      /** Cancela a visita: o visitante sai dos leitores e o rosto é apagado. */
      cancelVisitor: (id: string) =>
        request('POST', `/visitors/${encodeURIComponent(id)}/cancel`, {
          schema: visitorSchema,
        }),
      visitorFaceLink: (visitorId: string, input: FaceLinkInput) =>
        request('POST', `/visitors/${encodeURIComponent(visitorId)}/face-link`, {
          body: input,
          bodySchema: faceLinkInputSchema,
          schema: faceLinkSchema,
        }),
      removeVisitorFace: (visitorId: string) =>
        request('DELETE', `/visitors/${encodeURIComponent(visitorId)}/face`),
      visitorFacePhoto: (visitorId: string) =>
        request('GET', `/visitors/${encodeURIComponent(visitorId)}/face`, {
          schema: downloadLinkSchema,
        }),
      agents: (unitId: string) =>
        request('GET', `/units/${encodeURIComponent(unitId)}/gate-agents`, {
          schema: z.array(gateAgentSchema),
        }),
      createAgent: (unitId: string, input: GateAgentInput) =>
        request('POST', `/units/${encodeURIComponent(unitId)}/gate-agents`, {
          body: input,
          bodySchema: gateAgentInputSchema,
          schema: gateAgentTokenSchema,
        }),
      updateAgent: (id: string, input: GateAgentInput) =>
        request('PUT', `/gate-agents/${encodeURIComponent(id)}`, {
          body: input,
          bodySchema: gateAgentInputSchema,
          schema: gateAgentSchema,
        }),
      rotateAgentToken: (id: string) =>
        request('POST', `/gate-agents/${encodeURIComponent(id)}/token`, {
          schema: gateAgentTokenSchema,
        }),
      removeAgent: (id: string) => request('DELETE', `/gate-agents/${encodeURIComponent(id)}`),
      accessPoints: (unitId: string) =>
        request('GET', `/units/${encodeURIComponent(unitId)}/access-points`, {
          schema: z.array(accessPointSchema),
        }),
      createAccessPoint: (unitId: string, input: AccessPointInput) =>
        request('POST', `/units/${encodeURIComponent(unitId)}/access-points`, {
          body: input,
          bodySchema: accessPointInputSchema,
          schema: accessPointSchema,
        }),
      updateAccessPoint: (id: string, input: AccessPointInput) =>
        request('PUT', `/access-points/${encodeURIComponent(id)}`, {
          body: input,
          bodySchema: accessPointInputSchema,
          schema: accessPointSchema,
        }),
      removeAccessPoint: (id: string) =>
        request('DELETE', `/access-points/${encodeURIComponent(id)}`),
      resyncAccessPoint: (id: string) =>
        request('POST', `/access-points/${encodeURIComponent(id)}/resync`),
      /** Abre a porta ou o portão pela portaria remota; devolve o evento registrado. */
      openAccessPoint: (id: string) =>
        request('POST', `/access-points/${encodeURIComponent(id)}/open`, {
          schema: accessEventSchema,
        }),
      cameras: (unitId: string) =>
        request('GET', `/units/${encodeURIComponent(unitId)}/cameras`, {
          schema: z.array(cameraSchema),
        }),
      createCamera: (unitId: string, input: CameraInput) =>
        request('POST', `/units/${encodeURIComponent(unitId)}/cameras`, {
          body: input,
          bodySchema: cameraInputSchema,
          schema: cameraSchema,
        }),
      updateCamera: (id: string, input: CameraInput) =>
        request('PUT', `/cameras/${encodeURIComponent(id)}`, {
          body: input,
          bodySchema: cameraInputSchema,
          schema: cameraSchema,
        }),
      removeCamera: (id: string) => request('DELETE', `/cameras/${encodeURIComponent(id)}`),
      rotateCameraKey: (id: string) =>
        request('POST', `/cameras/${encodeURIComponent(id)}/key`, { schema: cameraSchema }),
      /** Token de mídia e endereços para assistir (pedir de novo a cada reconexão). */
      cameraStream: (id: string) =>
        request('POST', `/cameras/${encodeURIComponent(id)}/stream`, {
          schema: cameraStreamSchema,
        }),
      cameraStatus: (id: string) =>
        request('GET', `/cameras/${encodeURIComponent(id)}/status`, {
          schema: cameraStatusSchema,
        }),
      events: (query: AccessEventListQuery) =>
        request('GET', '/access-events', {
          query: accessEventListQuerySchema.parse(query),
          schema: z.array(accessEventSchema),
        }),
    },
    /** Página pública do link de cadastro (sem login). */
    enrollment: {
      get: (code: string) =>
        request('GET', `/public/enrollment/${encodeURIComponent(code)}`, {
          schema: publicEnrollmentSchema,
          retryOnUnauthorized: false,
        }),
      faceUpload: (code: string, input: PublicFaceUpload) =>
        request('POST', `/public/enrollment/${encodeURIComponent(code)}/face-upload`, {
          body: input,
          bodySchema: publicFaceUploadSchema,
          schema: uploadTicketSchema,
          retryOnUnauthorized: false,
        }),
      submitFace: (code: string, input: PublicFaceSubmit) =>
        request('POST', `/public/enrollment/${encodeURIComponent(code)}/face`, {
          body: input,
          bodySchema: publicFaceSubmitSchema,
          retryOnUnauthorized: false,
        }),
    },
    shifts: unitCatalog('/shifts', shiftSchema, shiftInputSchema),
    workSchedules: unitCatalog('/work-schedules', workScheduleSchema, workScheduleInputSchema),
    holidays: {
      list: (year: number) =>
        request('GET', '/holidays', { query: { year }, schema: z.array(holidaySchema) }),
      suggestions: (year: number) =>
        request('GET', '/holidays/national-suggestions', {
          query: { year },
          schema: z.array(z.object({ date: z.string(), name: z.string(), legalBasis: z.string() })),
        }),
      create: (input: HolidayInput) =>
        request('POST', '/holidays', {
          body: input,
          bodySchema: holidayInputSchema,
          schema: holidaySchema,
        }),
      update: (id: string, input: HolidayInput) =>
        request('PUT', `/holidays/${encodeURIComponent(id)}`, {
          body: input,
          bodySchema: holidayInputSchema,
          schema: holidaySchema,
        }),
      remove: (id: string) => request('DELETE', `/holidays/${encodeURIComponent(id)}`),
    },
    time: {
      /** Marca o ponto. Use a mesma idempotencyKey ao reenviar a mesma marcação. */
      clock: (input: ClockInput, idempotencyKey: string) =>
        request('POST', '/me/time-entries', {
          body: input,
          bodySchema: clockInputSchema,
          schema: timeEntrySchema,
          headers: { 'Idempotency-Key': idempotencyKey },
        }),
      mine: (from: string, to: string) =>
        request('GET', '/me/time-entries', {
          query: { from, to },
          schema: z.array(timeEntrySchema),
        }),
      /** Meu dia de trabalho: escala, marcações, próxima marcação e o que impede marcar. */
      myDay: () => request('GET', '/me/clock-day', { schema: clockDaySchema }),
      myTimesheet: (month: string) =>
        request('GET', '/me/timesheet', { query: { month }, schema: timesheetSchema }),
      receipt: (entryId: string) =>
        request('GET', `/time-entries/${encodeURIComponent(entryId)}/receipt`, {
          schema: clockReceiptSchema,
        }),
      forEmployee: (employeeId: string, from: string, to: string) =>
        request('GET', `/employees/${encodeURIComponent(employeeId)}/time-entries`, {
          query: { from, to },
          schema: z.array(timeEntrySchema),
        }),
      timesheet: (employeeId: string, month: string) =>
        request('GET', `/employees/${encodeURIComponent(employeeId)}/timesheet`, {
          query: { month },
          schema: timesheetSchema,
        }),
      /** Quadro do dia: marcações e escala de cada funcionário no escopo. */
      daily: (query: DailyAttendanceQuery) =>
        request('GET', '/time-entries/daily', { query, schema: dailyAttendanceSchema }),
      verify: (employeeId: string) =>
        request('GET', `/employees/${encodeURIComponent(employeeId)}/time-entries-verification`, {
          schema: chainVerificationSchema,
        }),
      settings: () => request('GET', '/clock-settings', { schema: clockSettingsSchema }),
      updateSettings: (input: ClockSettings) =>
        request('PUT', '/clock-settings', {
          body: input,
          bodySchema: clockSettingsSchema,
          schema: clockSettingsSchema,
        }),
    },
    adjustments: {
      request: (input: AdjustmentInput) =>
        request('POST', '/me/time-adjustments', {
          body: input,
          bodySchema: adjustmentInputSchema,
          schema: adjustmentSchema,
        }),
      requestFor: (employeeId: string, input: AdjustmentInput) =>
        request('POST', `/employees/${encodeURIComponent(employeeId)}/time-adjustments`, {
          body: input,
          bodySchema: adjustmentInputSchema,
          schema: adjustmentSchema,
        }),
      mine: () => request('GET', '/me/time-adjustments', { schema: z.array(adjustmentSchema) }),
      cancel: (id: string) =>
        request('POST', `/me/time-adjustments/${encodeURIComponent(id)}/cancel`, {
          schema: adjustmentSchema,
        }),
      toApprove: (status?: 'pending' | 'approved' | 'rejected' | 'cancelled') =>
        request('GET', '/time-adjustments', {
          query: { status },
          schema: z.array(adjustmentSchema),
        }),
      approve: (id: string, input: AdjustmentDecision = {}) =>
        request('POST', `/time-adjustments/${encodeURIComponent(id)}/approve`, {
          body: input,
          bodySchema: adjustmentDecisionSchema,
          schema: adjustmentSchema,
        }),
      reject: (id: string, input: AdjustmentDecision) =>
        request('POST', `/time-adjustments/${encodeURIComponent(id)}/reject`, {
          body: input,
          bodySchema: adjustmentDecisionSchema,
          schema: adjustmentSchema,
        }),
    },
    announcements: {
      /** Mural do usuário: comunicados publicados e vigentes para ele. */
      feed: () => request('GET', '/me/announcements', { schema: myAnnouncementFeedSchema }),
      /** Abre o comunicado e registra a leitura. */
      open: (id: string) =>
        request('GET', `/me/announcements/${encodeURIComponent(id)}`, {
          schema: myAnnouncementSchema,
        }),
      acknowledge: (id: string) =>
        request('POST', `/me/announcements/${encodeURIComponent(id)}/acknowledge`, {
          schema: myAnnouncementSchema,
        }),
      list: (status?: AnnouncementStatus) =>
        request('GET', '/announcements', {
          query: { status },
          schema: z.array(announcementSchema),
        }),
      get: (id: string) =>
        request('GET', `/announcements/${encodeURIComponent(id)}`, { schema: announcementSchema }),
      create: (input: AnnouncementInput) =>
        request('POST', '/announcements', {
          body: input,
          bodySchema: announcementInputSchema,
          schema: announcementSchema,
        }),
      update: (id: string, input: AnnouncementInput) =>
        request('PUT', `/announcements/${encodeURIComponent(id)}`, {
          body: input,
          bodySchema: announcementInputSchema,
          schema: announcementSchema,
        }),
      remove: (id: string) => request('DELETE', `/announcements/${encodeURIComponent(id)}`),
      publish: (id: string) =>
        request('POST', `/announcements/${encodeURIComponent(id)}/publish`, {
          schema: announcementSchema,
        }),
      archive: (id: string) =>
        request('POST', `/announcements/${encodeURIComponent(id)}/archive`, {
          schema: announcementSchema,
        }),
      receipts: (id: string) =>
        request('GET', `/announcements/${encodeURIComponent(id)}/receipts`, {
          schema: z.array(announcementReceiptSchema),
        }),
    },
    medicalCertificates: {
      mine: () =>
        request('GET', '/me/medical-certificates', { schema: z.array(medicalCertificateSchema) }),
      myDocument: (id: string) =>
        request('GET', `/me/medical-certificates/${encodeURIComponent(id)}/document`, {
          schema: downloadLinkSchema,
        }),
      registerFor: (employeeId: string, input: MedicalCertificateInput) =>
        request('POST', `/employees/${encodeURIComponent(employeeId)}/medical-certificates`, {
          body: input,
          bodySchema: medicalCertificateInputSchema,
          schema: medicalCertificateSchema,
        }),
      list: (query: MedicalCertificateListQuery = {}) =>
        request('GET', '/medical-certificates', {
          query,
          schema: z.array(medicalCertificateSchema),
        }),
      /** CID e link do documento. Cada chamada fica registrada na auditoria. */
      sensitive: (id: string) =>
        request('GET', `/medical-certificates/${encodeURIComponent(id)}/sensitive`, {
          schema: medicalCertificateSensitiveSchema,
        }),
      accept: (id: string, input: MedicalCertificateReview = {}) =>
        request('POST', `/medical-certificates/${encodeURIComponent(id)}/accept`, {
          body: input,
          bodySchema: medicalCertificateReviewSchema,
          schema: medicalCertificateSchema,
        }),
      reject: (id: string, input: MedicalCertificateReview) =>
        request('POST', `/medical-certificates/${encodeURIComponent(id)}/reject`, {
          body: input,
          bodySchema: medicalCertificateReviewSchema,
          schema: medicalCertificateSchema,
        }),
    },
    schedule: {
      assignments: (employeeId: string) =>
        request('GET', `/employees/${encodeURIComponent(employeeId)}/schedule-assignments`, {
          schema: z.array(scheduleAssignmentSchema),
        }),
      assign: (employeeId: string, input: ScheduleAssignmentInput) =>
        request('POST', `/employees/${encodeURIComponent(employeeId)}/schedule-assignments`, {
          body: input,
          bodySchema: scheduleAssignmentInputSchema,
          schema: scheduleAssignmentSchema,
        }),
      unassign: (employeeId: string, assignmentId: string) =>
        request(
          'DELETE',
          `/employees/${encodeURIComponent(employeeId)}/schedule-assignments/${encodeURIComponent(assignmentId)}`,
        ),
      planned: (employeeId: string, from: string, to: string) =>
        request('GET', `/employees/${encodeURIComponent(employeeId)}/planned-schedule`, {
          query: { from, to },
          schema: z.array(plannedDaySchema),
        }),
      mine: (from: string, to: string) =>
        request('GET', '/me/planned-schedule', {
          query: { from, to },
          schema: z.array(plannedDaySchema),
        }),
    },
    employees: {
      list: async (query: EmployeeListQuery = {}) => {
        const { search, unitId, departmentId, status, page, pageSize } =
          employeeListQuerySchema.parse(query);
        return request('GET', '/employees', {
          query: { search, unitId, departmentId, status, page, pageSize },
          schema: employeePageSchema,
        });
      },
      get: (id: string) =>
        request('GET', `/employees/${encodeURIComponent(id)}`, { schema: employeeSchema }),
      mine: () => request('GET', '/me/employee', { schema: employeeSchema }),
      /** Linha do tempo do funcionário (cadastro, escalas, benefícios, atestados, ajustes). */
      history: (id: string) =>
        request('GET', `/employees/${encodeURIComponent(id)}/history`, {
          schema: z.array(employeeHistoryEventSchema),
        }),
      create: (input: EmployeeInput) =>
        request('POST', '/employees', {
          body: input,
          bodySchema: employeeInputSchema,
          schema: employeeSchema,
        }),
      update: (id: string, input: EmployeeInput) =>
        request('PUT', `/employees/${encodeURIComponent(id)}`, {
          body: input,
          bodySchema: employeeInputSchema,
          schema: employeeSchema,
        }),
      /** Traz um funcionário já cadastrado para o posto `unitId`. */
      moveToUnit: (id: string, input: EmployeeUnitInput) =>
        request('PUT', `/employees/${encodeURIComponent(id)}/unit`, {
          body: input,
          bodySchema: employeeUnitInputSchema,
          schema: employeeSchema,
        }),
      createAccount: (id: string, input: CreateAccountInput) =>
        request('POST', `/employees/${encodeURIComponent(id)}/account`, {
          body: input,
          bodySchema: createAccountInputSchema,
          schema: createdAccountSchema,
        }),
      /** RH: nova senha temporária para a conta (exibida uma vez; troca no próximo login). */
      resetAccountPassword: (id: string) =>
        request('POST', `/employees/${encodeURIComponent(id)}/account/temporary-password`, {
          schema: createdAccountSchema,
        }),
      /** RH: envia por e-mail o link para criar senha nova (vale 24 h). */
      sendAccountResetLink: (id: string) =>
        request('POST', `/employees/${encodeURIComponent(id)}/account/reset-link`, {
          schema: sentResetLinkSchema,
        }),
      /** E-mail de login atual da conta do funcionário. */
      account: (id: string) =>
        request('GET', `/employees/${encodeURIComponent(id)}/account`, {
          schema: employeeAccountSchema,
        }),
      /** RH: troca o e-mail de login (fica no histórico do funcionário). */
      changeAccountEmail: (id: string, input: CreateAccountInput) =>
        request('PUT', `/employees/${encodeURIComponent(id)}/account/email`, {
          body: input,
          bodySchema: createAccountInputSchema,
          schema: employeeAccountSchema,
        }),
      importTemplate: () => requestText('GET', '/employees/imports/template'),
      import: (input: EmployeeImportRequest) =>
        request('POST', '/employees/imports', {
          body: input,
          bodySchema: employeeImportRequestSchema,
          schema: employeeImportReportSchema,
        }),
    },
    platform: {
      companies: () =>
        request('GET', '/platform/companies', { schema: z.array(platformCompanySchema) }),
      createCompany: (input: PlatformCompanyInput) =>
        request('POST', '/platform/companies', {
          body: input,
          bodySchema: platformCompanyInputSchema,
          schema: platformCompanyCreatedSchema,
        }),
    },
    auth: {
      login: (input: LoginRequest) =>
        request('POST', '/auth/login', {
          body: input,
          bodySchema: loginRequestSchema,
          schema: loginResponseSchema,
          ...noRetry,
        }),
      verifyMfa: (mfaToken: string, input: MfaCodeRequest) =>
        request('POST', '/auth/mfa/verify', {
          body: input,
          bodySchema: mfaCodeRequestSchema,
          schema: authenticatedResponseSchema,
          token: mfaToken,
        }),
      /** Sem `token`, usa o access token (ativação voluntária). */
      setupMfa: (token?: string) =>
        request('POST', '/auth/mfa/setup', {
          schema: mfaSetupResponseSchema,
          ...(token ? { token } : {}),
        }),
      activateMfa: (input: MfaCodeRequest, token?: string) =>
        request('POST', '/auth/mfa/activate', {
          body: input,
          bodySchema: mfaCodeRequestSchema,
          schema: mfaActivateResponseSchema,
          ...(token ? { token } : {}),
        }),
      refresh: (input: RefreshRequest = {}) =>
        request('POST', '/auth/refresh', {
          body: input,
          bodySchema: refreshRequestSchema,
          schema: authenticatedResponseSchema,
          ...noRetry,
        }),
      logout: (input: RefreshRequest = {}) =>
        request('POST', '/auth/logout', {
          body: input,
          bodySchema: refreshRequestSchema,
          ...noRetry,
        }),
      me: () => request('GET', '/auth/me', { schema: authUserSchema }),
      /** Super admin: troca a sessão para outra empresa (suporte). */
      switchCompany: (input: SwitchCompanyInput) =>
        request('POST', '/auth/switch-company', {
          body: input,
          bodySchema: switchCompanyInputSchema,
          schema: authenticatedResponseSchema,
        }),
      changePassword: (input: ChangePasswordInput) =>
        request('POST', '/auth/password', { body: input, bodySchema: changePasswordInputSchema }),
      /** Envia o link de redefinição (se o e-mail existir; a resposta é sempre a mesma). */
      forgotPassword: (input: ForgotPasswordInput) =>
        request('POST', '/auth/password/forgot', {
          body: input,
          bodySchema: forgotPasswordInputSchema,
          ...noRetry,
        }),
      resetPassword: (input: ResetPasswordInput) =>
        request('POST', '/auth/password/reset', {
          body: input,
          bodySchema: resetPasswordInputSchema,
          ...noRetry,
        }),
      /** Troca o próprio nome e e-mail de login. */
      updateAccount: (input: AccountInput) =>
        request('PUT', '/auth/account', {
          body: input,
          bodySchema: accountInputSchema,
          schema: authUserSchema,
        }),
    },
    access: {
      mine: () => request('GET', '/me/access', { schema: myAccessSchema }),
      permissions: () => request('GET', '/permissions', { schema: z.array(permissionInfoSchema) }),
      roles: {
        list: () => request('GET', '/roles', { schema: z.array(roleSchema) }),
        get: (id: string) =>
          request('GET', `/roles/${encodeURIComponent(id)}`, { schema: roleSchema }),
        create: (input: RoleInput) =>
          request('POST', '/roles', {
            body: input,
            bodySchema: roleInputSchema,
            schema: roleSchema,
          }),
        update: (id: string, input: RoleInput) =>
          request('PUT', `/roles/${encodeURIComponent(id)}`, {
            body: input,
            bodySchema: roleInputSchema,
            schema: roleSchema,
          }),
        remove: (id: string) => request('DELETE', `/roles/${encodeURIComponent(id)}`),
      },
      users: {
        list: () => request('GET', '/users', { schema: z.array(userWithRolesSchema) }),
        /** Apaga o MFA do usuário e encerra as sessões: no próximo login ele cadastra de novo. */
        resetMfa: (userId: string) =>
          request('POST', `/users/${encodeURIComponent(userId)}/mfa/reset`, {
            schema: userWithRolesSchema,
          }),
        assignRoles: (userId: string, input: AssignRolesInput) =>
          request('PUT', `/users/${encodeURIComponent(userId)}/roles`, {
            body: input,
            bodySchema: assignRolesInputSchema,
            schema: userWithRolesSchema,
          }),
      },
    },
    audit: {
      list: async (query: AuditLogQuery = {}) => {
        const { limit, ...rest } = auditLogQuerySchema.parse(query);
        return request('GET', '/audit-logs', {
          query: { ...rest, limit },
          schema: auditLogPageSchema,
        });
      },
    },
    files: {
      createUpload: (input: UploadRequest) =>
        request('POST', '/files/uploads', {
          body: input,
          bodySchema: uploadRequestSchema,
          schema: uploadTicketSchema,
        }),
      confirm: (fileId: string) =>
        request('POST', `/files/${encodeURIComponent(fileId)}/confirm`, {
          schema: storedFileSchema,
        }),
      get: (fileId: string) =>
        request('GET', `/files/${encodeURIComponent(fileId)}`, { schema: storedFileSchema }),
      downloadLink: (fileId: string) =>
        request('GET', `/files/${encodeURIComponent(fileId)}/download-link`, {
          schema: downloadLinkSchema,
        }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

async function readProblem(response: Response): Promise<ProblemDetails> {
  try {
    const parsed = problemDetailsSchema.safeParse(await response.json());
    if (parsed.success) return parsed.data;
  } catch {
    // corpo não é JSON
  }
  return {
    type: ProblemType.Default,
    title: response.statusText || 'Erro',
    status: response.status,
  };
}

async function isUnauthenticated(response: Response): Promise<boolean> {
  const problem = await readProblem(response);
  return problem.type === ProblemType.Unauthenticated;
}
