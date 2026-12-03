import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreatedAccount,
  createAccountInputSchema,
  type Employee,
  type EmployeeInput,
  employeeInputSchema,
  formatCpf,
} from '@excellence/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftIcon, CopyIcon, KeyRoundIcon, MailIcon, PencilIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Tabs } from 'radix-ui';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton, Spinner } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { applyFieldErrors } from '@/lib/form-errors';
import { emptyToNull } from '@/lib/form-values';
import { errorMessage, useApi } from '@/lib/services';
import { useCan } from '../access/access';
import { EmployeeBenefitsPanel } from '../benefits/employee-benefits-panel';
import {
  departmentsQueryKey,
  positionsQueryKey,
  unionsQueryKey,
  unitsQueryKey,
} from '../organization/query-keys';
import { EmployeeSchedulePanel } from '../scheduling/employee-schedule-panel';
import { EmployeeHistory } from './employee-history';
import { employeesQueryKey } from './query-keys';

type Tab = 'dados' | 'escala' | 'beneficios' | 'ponto' | 'acesso' | 'historico';

const TAB_CLASS =
  'shrink-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:border-primary data-[state=active]:font-semibold data-[state=active]:text-primary';

/**
 * Funcionário: cadastro e tudo o que se liga a ele, em abas. A aba fica no endereço
 * (`?aba=historico`) para dar para compartilhar o link. Novo funcionário: só o formulário.
 */
export function EmployeeEditorPage() {
  const { id } = useParams();
  const api = useApi();
  const [params, setParams] = useSearchParams();
  const canManage = useCan('employees:manage');
  const canReadTime = useCan('time_entries:read');
  const canRegisterCertificate = useCan('medical_certificates:manage');
  const canManageBenefits = useCan('benefits:manage');
  const employee = useQuery({
    queryKey: [...employeesQueryKey, id],
    queryFn: () => api.employees.get(id ?? ''),
    enabled: id !== undefined,
  });
  const data = employee.data;
  const title = id ? (data ? (data.socialName ?? data.name) : 'Funcionário') : 'Novo funcionário';

  const tabs: { value: Tab; label: string; show: boolean }[] = [
    { value: 'dados', label: 'Dados', show: true },
    { value: 'escala', label: 'Escala', show: true },
    { value: 'beneficios', label: 'Benefícios', show: canManageBenefits },
    { value: 'ponto', label: 'Ponto e atestados', show: canReadTime || canRegisterCertificate },
    { value: 'acesso', label: 'Acesso ao sistema', show: true },
    { value: 'historico', label: 'Histórico', show: true },
  ];
  const visible = tabs.filter((t) => t.show);
  const tab: Tab = visible.find((t) => t.value === params.get('aba'))?.value ?? 'dados';

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/pessoas">
          <ArrowLeftIcon />
          Funcionários
        </Link>
      </Button>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {data?.status === 'terminated' ? <Badge variant="secondary">Desligado</Badge> : null}
        </div>
        {data ? (
          <p className="text-sm text-muted-foreground">
            Matrícula {data.registrationNumber}
            {data.position ? ` · ${data.position.name}` : ''} · {data.unit.name}
          </p>
        ) : null}
      </div>
      {employee.isError ? (
        <Alert variant="destructive">{errorMessage(employee.error)}</Alert>
      ) : null}

      {id === undefined ? (
        <Card>
          <CardContent className="pt-6">
            <EmployeeForm employee={undefined} />
          </CardContent>
        </Card>
      ) : employee.isPending ? (
        <Skeleton className="h-96 w-full" />
      ) : data ? (
        <Tabs.Root
          value={tab}
          onValueChange={(value) =>
            setParams(value === 'dados' ? {} : { aba: value }, { replace: true })
          }
        >
          <Tabs.List aria-label="Seções do funcionário" className="flex overflow-x-auto border-b">
            {visible.map((t) => (
              <Tabs.Trigger key={t.value} value={t.value} className={TAB_CLASS}>
                {t.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>

          <Tabs.Content value="dados" className="pt-6 outline-none">
            {canManage ? null : (
              <Alert className="mb-4">
                Seu perfil só consulta o cadastro. Alterações são feitas pelo RH.
              </Alert>
            )}
            <Card>
              <CardContent className="pt-6">
                <EmployeeForm key={data.id} employee={data} />
              </CardContent>
            </Card>
          </Tabs.Content>
          <Tabs.Content value="escala" className="pt-6 outline-none">
            <EmployeeSchedulePanel employeeId={data.id} unitId={data.unit.id} />
          </Tabs.Content>
          {canManageBenefits ? (
            <Tabs.Content value="beneficios" className="pt-6 outline-none">
              <EmployeeBenefitsPanel employeeId={data.id} />
            </Tabs.Content>
          ) : null}
          {canReadTime || canRegisterCertificate ? (
            <Tabs.Content value="ponto" className="pt-6 outline-none">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Ponto e atestados</CardTitle>
                  <CardDescription>
                    O espelho mostra as marcações e os ajustes do mês. Atestados enviados e
                    analisados também aparecem no histórico.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {canReadTime ? (
                    <Button asChild variant="outline">
                      <Link to={`/pessoas/${data.id}/espelho`}>Ver espelho de ponto</Link>
                    </Button>
                  ) : null}
                  {canRegisterCertificate ? (
                    <Button asChild variant="outline">
                      <Link to={`/pessoas/${data.id}/atestado`}>Anexar atestado</Link>
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            </Tabs.Content>
          ) : null}
          <Tabs.Content value="acesso" className="pt-6 outline-none">
            <AccountPanel employee={data} />
          </Tabs.Content>
          <Tabs.Content value="historico" className="pt-6 outline-none">
            <Card>
              <CardContent className="pt-6">
                <EmployeeHistory employeeId={data.id} />
              </CardContent>
            </Card>
          </Tabs.Content>
        </Tabs.Root>
      ) : null}
    </div>
  );
}

/**
 * Carrega as opções dos selects antes de montar o formulário: um select renderizado sem a
 * opção do valor atual perde esse valor, e salvar apagaria o dado (ex.: o gestor).
 */
function EmployeeForm({ employee }: { employee: Employee | undefined }) {
  const api = useApi();
  const options = {
    units: useQuery({ queryKey: [...unitsQueryKey, 'options'], queryFn: () => api.units.list() }),
    departments: useQuery({
      queryKey: [...departmentsQueryKey, 'options'],
      queryFn: () => api.departments.list(),
    }),
    positions: useQuery({
      queryKey: [...positionsQueryKey, 'options'],
      queryFn: () => api.positions.list(),
    }),
    unions: useQuery({
      queryKey: [...unionsQueryKey, 'options'],
      queryFn: () => api.unions.list(),
    }),
    // Gestores possíveis: funcionários ativos no escopo (até 100).
    managers: useQuery({
      queryKey: [...employeesQueryKey, 'managers'],
      queryFn: () => api.employees.list({ pageSize: 100 }),
    }),
  };
  const queries = Object.values(options);
  if (queries.some((query) => query.isError)) {
    return <Alert variant="destructive">Não foi possível carregar as opções do cadastro.</Alert>;
  }
  if (queries.some((query) => query.isPending)) return <Skeleton className="h-96 w-full" />;

  // O gestor atual sempre aparece, mesmo fora dos 100 primeiros da lista.
  const managers = (options.managers.data?.items ?? [])
    .filter((m) => m.id !== employee?.id)
    .map((m) => ({ id: m.id, label: `${m.socialName ?? m.name} (${m.registrationNumber})` }));
  if (employee?.manager && !managers.some((m) => m.id === employee.manager?.id)) {
    managers.unshift({ id: employee.manager.id, label: employee.manager.name });
  }

  return (
    <EmployeeFormFields
      employee={employee}
      units={options.units.data ?? []}
      departments={options.departments.data ?? []}
      positions={options.positions.data ?? []}
      unions={options.unions.data ?? []}
      managers={managers}
    />
  );
}

interface Option {
  id: string;
  name: string;
}

function EmployeeFormFields({
  employee,
  units,
  departments: allDepartments,
  positions,
  unions,
  managers,
}: {
  employee: Employee | undefined;
  units: Option[];
  departments: (Option & { unitId: string | null })[];
  positions: Option[];
  unions: Option[];
  managers: { id: string; label: string }[];
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const canManage = useCan('employees:manage');
  const [submitError, setSubmitError] = useState<unknown>(null);
  // Novo funcionário a partir da pasta do posto (`?posto=`): já vem com o posto.
  const [params] = useSearchParams();
  const posto = params.get('posto');
  const initialUnit = units.some((unit) => unit.id === posto) ? (posto ?? '') : '';

  const form = useForm<EmployeeInput>({
    resolver: zodResolver(employeeInputSchema),
    defaultValues: {
      registrationNumber: employee?.registrationNumber ?? '',
      name: employee?.name ?? '',
      socialName: employee?.socialName ?? null,
      cpf: employee ? formatCpf(employee.cpf) : '',
      pis: employee?.pis ?? null,
      birthDate: employee?.birthDate ?? null,
      email: employee?.email ?? null,
      phone: employee?.phone ?? null,
      hireDate: employee?.hireDate ?? '',
      terminationDate: employee?.terminationDate ?? null,
      unitId: employee?.unit.id ?? initialUnit,
      departmentId: employee?.department?.id ?? null,
      positionId: employee?.position?.id ?? null,
      unionId: employee?.union?.id ?? null,
      managerId: employee?.manager?.id ?? null,
    },
  });
  const unitId = useWatch({ control: form.control, name: 'unitId' });
  const { errors, isSubmitting } = form.formState;
  // Só departamentos gerais ou da unidade escolhida.
  const departments = allDepartments.filter((d) => !d.unitId || d.unitId === unitId);

  const submit = form.handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      const saved = employee
        ? await api.employees.update(employee.id, values)
        : await api.employees.create(values);
      await queryClient.invalidateQueries({ queryKey: employeesQueryKey });
      toast.success('Cadastro salvo.');
      if (!employee) void navigate(`/pessoas/${saved.id}`, { replace: true });
    } catch (error) {
      applyFieldErrors(error, form.setError);
      setSubmitError(error);
    }
  });

  const optional = { setValueAs: emptyToNull };

  return (
    <form className="grid gap-6" noValidate onSubmit={(event) => void submit(event)}>
      <fieldset disabled={!canManage} className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Dados pessoais</legend>
        <FormField label="Nome completo" error={errors.name?.message}>
          {(field) => <Input {...field} {...form.register('name')} autoComplete="off" />}
        </FormField>
        <FormField
          label="Nome social"
          error={errors.socialName?.message}
          hint="Quando informado, é o nome exibido."
        >
          {(field) => <Input {...field} {...form.register('socialName', optional)} />}
        </FormField>
        <FormField label="Matrícula" error={errors.registrationNumber?.message}>
          {(field) => <Input {...field} {...form.register('registrationNumber')} />}
        </FormField>
        <FormField label="CPF" error={errors.cpf?.message}>
          {(field) => <Input {...field} {...form.register('cpf')} inputMode="numeric" />}
        </FormField>
        <FormField label="PIS/NIS" error={errors.pis?.message}>
          {(field) => <Input {...field} {...form.register('pis', optional)} inputMode="numeric" />}
        </FormField>
        <FormField label="Data de nascimento" error={errors.birthDate?.message}>
          {(field) => <Input {...field} {...form.register('birthDate', optional)} type="date" />}
        </FormField>
        <FormField label="E-mail" error={errors.email?.message}>
          {(field) => <Input {...field} {...form.register('email', optional)} type="email" />}
        </FormField>
        <FormField label="Telefone" error={errors.phone?.message}>
          {(field) => <Input {...field} {...form.register('phone', optional)} type="tel" />}
        </FormField>
      </fieldset>

      <fieldset disabled={!canManage} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">Vínculo</legend>
        <FormField label="Admissão" error={errors.hireDate?.message}>
          {(field) => <Input {...field} {...form.register('hireDate')} type="date" />}
        </FormField>
        <FormField
          label="Desligamento"
          error={errors.terminationDate?.message}
          hint="Último dia de trabalho. Vazio = ativo."
        >
          {(field) => (
            <Input {...field} {...form.register('terminationDate', optional)} type="date" />
          )}
        </FormField>
        <FormField label="Posto de trabalho" error={errors.unitId?.message}>
          {(field) => (
            <Select {...field} {...form.register('unitId')}>
              <option value="">Selecione</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField label="Departamento" error={errors.departmentId?.message}>
          {(field) => (
            <Select {...field} {...form.register('departmentId', optional)}>
              <option value="">—</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField label="Cargo" error={errors.positionId?.message}>
          {(field) => (
            <Select {...field} {...form.register('positionId', optional)}>
              <option value="">—</option>
              {positions.map((position) => (
                <option key={position.id} value={position.id}>
                  {position.name}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField label="Sindicato" error={errors.unionId?.message}>
          {(field) => (
            <Select {...field} {...form.register('unionId', optional)}>
              <option value="">—</option>
              {unions.map((union) => (
                <option key={union.id} value={union.id}>
                  {union.name}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <div className="sm:col-span-2">
          <FormField
            label="Gestor direto"
            error={errors.managerId?.message}
            hint="Define a equipe que o gestor acompanha e aprova."
          >
            {(field) => (
              <Select {...field} {...form.register('managerId', optional)}>
                <option value="">Sem gestor</option>
                {managers.map((manager) => (
                  <option key={manager.id} value={manager.id}>
                    {manager.label}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
        </div>
      </fieldset>

      {submitError ? <Alert variant="destructive">{errorMessage(submitError)}</Alert> : null}
      {canManage ? (
        <div>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? <Spinner /> : null}
            Salvar cadastro
          </Button>
        </div>
      ) : null}
    </form>
  );
}

type AccountValues = z.input<typeof createAccountInputSchema>;

/** E-mail de login da conta, com a troca feita pelo RH (fica no histórico). */
function LoginEmail({ employeeId }: { employeeId: string }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const account = useQuery({
    queryKey: [...employeesQueryKey, employeeId, 'account'],
    queryFn: () => api.employees.account(employeeId),
  });
  const form = useForm<AccountValues>({
    resolver: zodResolver(createAccountInputSchema),
    defaultValues: { email: '' },
  });
  const change = useMutation({
    mutationFn: (values: AccountValues) => api.employees.changeAccountEmail(employeeId, values),
    onSuccess: async (result) => {
      setEditing(false);
      toast.success(`E-mail de login alterado para ${result.email}.`);
      await queryClient.invalidateQueries({ queryKey: employeesQueryKey });
    },
    onError: (error) => applyFieldErrors(error, form.setError),
  });

  if (account.isPending) return <Skeleton className="h-9 w-72" />;
  if (account.isError) return <Alert variant="destructive">{errorMessage(account.error)}</Alert>;

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Login:</span>
        <span className="font-medium">{account.data.email}</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            form.reset({ email: account.data.email });
            setEditing(true);
          }}
        >
          <PencilIcon />
          Alterar e-mail
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      noValidate
      onSubmit={(event) => void form.handleSubmit((values) => change.mutate(values))(event)}
    >
      <div className="w-full sm:w-80">
        <FormField label="Novo e-mail de login" error={form.formState.errors.email?.message}>
          {(field) => <Input {...field} {...form.register('email')} type="email" />}
        </FormField>
      </div>
      <Button type="submit" disabled={change.isPending}>
        {change.isPending ? <Spinner /> : null}
        Salvar e-mail
      </Button>
      <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
        Cancelar
      </Button>
      {change.isError && !form.formState.errors.email ? (
        <Alert variant="destructive" className="w-full">
          {errorMessage(change.error)}
        </Alert>
      ) : null}
      <p className="w-full text-xs text-muted-foreground">
        O funcionário passa a entrar com o e-mail novo. Links de senha já enviados deixam de valer.
      </p>
    </form>
  );
}

function AccountPanel({ employee }: { employee: Employee }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const canManage = useCan('employees:manage');
  const [created, setCreated] = useState<CreatedAccount | null>(null);
  const form = useForm<AccountValues>({
    resolver: zodResolver(createAccountInputSchema),
    defaultValues: { email: employee.email ?? '' },
  });
  const create = useMutation({
    mutationFn: (values: AccountValues) => api.employees.createAccount(employee.id, values),
    onSuccess: async (account) => {
      setCreated(account);
      await queryClient.invalidateQueries({ queryKey: employeesQueryKey });
    },
    onError: (error) => applyFieldErrors(error, form.setError),
  });
  // Conta já criada: o RH gera nova senha temporária ou reenvia o link por e-mail.
  const refreshHistory = () =>
    queryClient.invalidateQueries({ queryKey: [...employeesQueryKey, employee.id] });
  const resetPassword = useMutation({
    mutationFn: () => api.employees.resetAccountPassword(employee.id),
    onSuccess: async (account) => {
      setCreated(account);
      await refreshHistory();
    },
  });
  const sendLink = useMutation({
    mutationFn: () => api.employees.sendAccountResetLink(employee.id),
    onSuccess: refreshHistory,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRoundIcon className="size-4" aria-hidden="true" />
          Acesso ao sistema
        </CardTitle>
        <CardDescription>
          {employee.userId && !created
            ? 'Este funcionário já tem conta de acesso.'
            : 'Crie o login para o funcionário bater ponto, fazer rondas e consultar documentos.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {created ? (
          <div className="grid gap-3">
            <Alert variant="warning">
              Anote e entregue a senha temporária agora: ela não será exibida de novo. No próximo
              acesso, o funcionário cria a própria senha.
            </Alert>
            <dl className="grid gap-1 text-sm">
              <dt className="text-muted-foreground">Login</dt>
              <dd className="font-medium">{created.email}</dd>
              <dt className="text-muted-foreground">Senha temporária</dt>
              <dd className="flex items-center gap-2">
                <code className="rounded bg-muted px-2 py-1 font-mono text-base">
                  {created.temporaryPassword}
                </code>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Copiar senha temporária"
                  onClick={() => {
                    void navigator.clipboard.writeText(created.temporaryPassword).then(() => {
                      toast.success('Senha copiada.');
                    });
                  }}
                >
                  <CopyIcon />
                </Button>
              </dd>
            </dl>
          </div>
        ) : employee.userId && canManage ? (
          <div className="grid gap-3">
            <LoginEmail employeeId={employee.id} />
            <p className="text-sm text-muted-foreground">
              Funcionário sem conseguir entrar? Mande um link novo por e-mail (vale 24 horas) ou
              gere uma senha temporária para entregar a ele.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={sendLink.isPending}
                onClick={() => sendLink.mutate()}
              >
                {sendLink.isPending ? <Spinner /> : <MailIcon />}
                Reenviar link por e-mail
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={resetPassword.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      'Gerar uma senha temporária? A senha atual deixa de valer e o funcionário sai do app e do site até entrar com a nova.',
                    )
                  ) {
                    resetPassword.mutate();
                  }
                }}
              >
                {resetPassword.isPending ? <Spinner /> : <KeyRoundIcon />}
                Gerar senha temporária
              </Button>
            </div>
            {sendLink.isSuccess ? (
              <Alert>
                Link enviado para <strong>{sendLink.data.email}</strong>. Vale 24 horas e uma vez
                só. Peça para olhar também a caixa de spam.
              </Alert>
            ) : null}
            {sendLink.isError ? (
              <Alert variant="destructive">{errorMessage(sendLink.error)}</Alert>
            ) : null}
            {resetPassword.isError ? (
              <Alert variant="destructive">{errorMessage(resetPassword.error)}</Alert>
            ) : null}
          </div>
        ) : employee.userId || !canManage ? null : (
          <form
            className="flex flex-wrap items-end gap-3"
            noValidate
            onSubmit={(event) => void form.handleSubmit((values) => create.mutate(values))(event)}
          >
            <div className="w-full sm:w-80">
              <FormField label="E-mail de login" error={form.formState.errors.email?.message}>
                {(field) => <Input {...field} {...form.register('email')} type="email" />}
              </FormField>
            </div>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? <Spinner /> : null}
              Criar acesso
            </Button>
            {create.isError && !form.formState.errors.email ? (
              <Alert variant="destructive" className="w-full">
                {errorMessage(create.error)}
              </Alert>
            ) : null}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
