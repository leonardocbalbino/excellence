import { zodResolver } from '@hookform/resolvers/zod';
import {
  BRAZILIAN_STATES,
  formatCnpj,
  GEOFENCE_RADIUS_LIMITS,
  type Unit,
  type UnitInput,
  unitInputSchema,
} from '@excellence/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftIcon, FolderOpenIcon, LocateFixedIcon, Trash2Icon } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton, Spinner } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { getCurrentPosition } from '@/lib/device/geolocation';
import { applyFieldErrors } from '@/lib/form-errors';
import { emptyToNull, numberOrNull } from '@/lib/form-values';
import { errorMessage, useApi } from '@/lib/services';
import { BRAZIL_TIMEZONES } from '@/lib/timezones';
import { useCan } from '../access/access';
import { ShiftsCatalog } from '../scheduling/shifts-page';
import { WorkSchedulesList } from '../scheduling/work-schedules-page';
import { GeofenceMap } from './geofence-map';
import { unitsQueryKey } from './query-keys';
import type { FolderTab } from './unit-folder-path';
import { UnitEmployeesTab } from './unit-folder/employees-tab';
import { PatrolPointsCatalog } from '../patrols/patrol-points-page';
import { PatrolRoutesList } from '../patrols/patrol-routes-page';
import { UnitGateTab } from '../gate/unit-gate-tab';
import { UnitPatrolsTab } from './unit-folder/patrols-tab';
import { UnitRatesTab } from './unit-folder/rates-tab';
import { UnitSummaryTab } from './unit-folder/summary-tab';

const TAB_CLASS =
  'shrink-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:border-primary data-[state=active]:font-semibold data-[state=active]:text-primary';

/**
 * Pasta do posto de trabalho (condomínio), ADR 0020: tudo o que é do posto num lugar só —
 * funcionários, escalas e turnos, valores por plantão, resumo do mês e o cadastro. A aba
 * fica no endereço (`?aba=resumo`). Novo posto: só o cadastro.
 */
export function UnitEditorPage() {
  const { id } = useParams();
  const api = useApi();
  const [params, setParams] = useSearchParams();
  const canReadEmployees = useCan('employees:read');
  const canReadSchedules = useCan('schedules:read');
  const canManagePayroll = useCan('payroll:manage');
  const canReadPatrols = useCan('patrols:read');
  const canManagePatrols = useCan('patrols:manage');
  const canManageGate = useCan('gate_features:manage');
  const canReadResidents = useCan('residents:read');
  const canSeeGate = canManageGate || canReadResidents;
  const unit = useQuery({
    queryKey: [...unitsQueryKey, id],
    queryFn: () => api.units.get(id ?? ''),
    enabled: id !== undefined,
  });
  const loading = id !== undefined && unit.isPending;

  const tabs: { value: FolderTab; label: string; show: boolean }[] = [
    { value: 'funcionarios', label: 'Funcionários', show: canReadEmployees },
    { value: 'escalas', label: 'Escalas e turnos', show: canReadSchedules },
    { value: 'valores', label: 'Valores por plantão', show: canManagePayroll },
    { value: 'resumo', label: 'Resumo mensal', show: canManagePayroll },
    { value: 'rondas', label: 'Rondas, rotas e QR codes', show: canReadPatrols },
    { value: 'portaria', label: 'Portaria', show: canSeeGate },
    { value: 'dados', label: 'Dados do posto', show: true },
  ];
  const visible = tabs.filter((t) => t.show);
  const fallback = visible[0]?.value ?? 'dados';
  const tab: FolderTab = visible.find((t) => t.value === params.get('aba'))?.value ?? fallback;

  const form = (
    <Card>
      <CardContent className="pt-6">
        {loading ? (
          <Skeleton className="h-96 w-full" />
        ) : (
          <UnitForm key={unit.data?.id ?? 'nova'} unit={unit.data} />
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className={id ? 'mx-auto max-w-5xl space-y-6' : 'mx-auto max-w-3xl space-y-6'}>
      <Button asChild variant="ghost" size="sm">
        <Link to="/cadastros/postos">
          <ArrowLeftIcon />
          Postos de trabalho
        </Link>
      </Button>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          {id ? <FolderOpenIcon className="size-6 text-primary" aria-hidden="true" /> : null}
          <h1 className="text-2xl font-semibold">
            {id ? (unit.data?.name ?? 'Posto de trabalho') : 'Novo posto de trabalho'}
          </h1>
          {unit.data && !unit.data.isActive ? <Badge variant="secondary">Inativo</Badge> : null}
        </div>
        {unit.data?.city ? (
          <p className="text-sm text-muted-foreground">
            {unit.data.city}
            {unit.data.state ? `/${unit.data.state}` : ''}
          </p>
        ) : null}
      </div>
      {unit.isError ? <Alert variant="destructive">{errorMessage(unit.error)}</Alert> : null}

      {id === undefined ? (
        form
      ) : (
        <Tabs.Root
          value={tab}
          onValueChange={(value) =>
            setParams(value === fallback ? {} : { aba: value }, { replace: true })
          }
        >
          <Tabs.List aria-label="Seções do posto" className="flex overflow-x-auto border-b">
            {visible.map((t) => (
              <Tabs.Trigger key={t.value} value={t.value} className={TAB_CLASS}>
                {t.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          {canReadEmployees ? (
            <Tabs.Content value="funcionarios" className="pt-6 outline-none">
              <UnitEmployeesTab unitId={id} />
            </Tabs.Content>
          ) : null}
          {canReadSchedules ? (
            <Tabs.Content value="escalas" className="space-y-10 pt-6 outline-none">
              <WorkSchedulesList unitId={id} />
              <ShiftsCatalog unitId={id} />
            </Tabs.Content>
          ) : null}
          {canManagePayroll ? (
            <>
              <Tabs.Content value="valores" className="pt-6 outline-none">
                <UnitRatesTab unitId={id} />
              </Tabs.Content>
              <Tabs.Content value="resumo" className="pt-6 outline-none">
                <UnitSummaryTab unitId={id} />
              </Tabs.Content>
            </>
          ) : null}
          {canReadPatrols ? (
            <Tabs.Content value="rondas" className="space-y-10 pt-6 outline-none">
              <UnitPatrolsTab unitId={id} />
              {canManagePatrols ? (
                <>
                  <PatrolRoutesList unitId={id} />
                  <PatrolPointsCatalog unitId={id} />
                </>
              ) : null}
            </Tabs.Content>
          ) : null}
          {canSeeGate ? (
            <Tabs.Content value="portaria" className="pt-6 outline-none">
              <UnitGateTab unitId={id} />
            </Tabs.Content>
          ) : null}
          <Tabs.Content value="dados" className="pt-6 outline-none">
            {form}
          </Tabs.Content>
        </Tabs.Root>
      )}
    </div>
  );
}

function UnitForm({ unit }: { unit: Unit | undefined }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const canManage = useCan('units:manage');
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [locating, setLocating] = useState(false);
  const form = useForm<UnitInput>({
    resolver: zodResolver(unitInputSchema),
    defaultValues: {
      name: unit?.name ?? '',
      code: unit?.code ?? null,
      cnpj: unit?.cnpj ? formatCnpj(unit.cnpj) : null,
      street: unit?.street ?? null,
      number: unit?.number ?? null,
      complement: unit?.complement ?? null,
      district: unit?.district ?? null,
      city: unit?.city ?? null,
      state: (unit?.state as UnitInput['state']) ?? null,
      postalCode: unit?.postalCode ?? null,
      latitude: unit?.latitude ?? null,
      longitude: unit?.longitude ?? null,
      geofenceRadiusMeters: unit?.geofenceRadiusMeters ?? null,
      timezone: unit?.timezone ?? null,
      occurrenceEmails: unit?.occurrenceEmails ?? [],
      isActive: unit?.isActive ?? true,
    },
  });
  const isActive = useWatch({ control: form.control, name: 'isActive' });
  const [latitude, longitude, radius, street, number, district, city, state] = useWatch({
    control: form.control,
    name: [
      'latitude',
      'longitude',
      'geofenceRadiusMeters',
      'street',
      'number',
      'district',
      'city',
      'state',
    ],
  });
  const address = [
    [street, number].filter(Boolean).join(', '),
    district,
    [city, state].filter(Boolean).join(' - '),
  ]
    .filter(Boolean)
    .join(', ');

  /** Ponto escolhido no mapa; sem raio ainda, sugere 100 m para a cerca valer. */
  const pickOnMap = (lat: number, lng: number) => {
    form.setValue('latitude', lat, { shouldDirty: true, shouldValidate: true });
    form.setValue('longitude', lng, { shouldDirty: true, shouldValidate: true });
    if (form.getValues('geofenceRadiusMeters') === null) {
      form.setValue('geofenceRadiusMeters', 100, { shouldDirty: true, shouldValidate: true });
    }
  };
  const { errors, isSubmitting } = form.formState;
  // Erro do primeiro e-mail inválido da lista (ou da lista toda).
  const emailErrors = errors.occurrenceEmails;
  const emailError =
    emailErrors?.message ??
    (Array.isArray(emailErrors)
      ? (emailErrors as ({ message?: string } | undefined)[]).find((e) => e?.message)?.message
      : undefined);

  const locate = async () => {
    setLocating(true);
    try {
      const position = await getCurrentPosition();
      form.setValue('latitude', Number(position.latitude.toFixed(6)), { shouldDirty: true });
      form.setValue('longitude', Number(position.longitude.toFixed(6)), { shouldDirty: true });
      if (form.getValues('geofenceRadiusMeters') === null) {
        form.setValue('geofenceRadiusMeters', 100, { shouldDirty: true });
      }
      toast.info(
        `Pino fincado onde você está (precisão de ${Math.round(position.accuracyMeters)} m).`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível obter a localização.');
    } finally {
      setLocating(false);
    }
  };

  const submit = form.handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      const saved = unit ? await api.units.update(unit.id, values) : await api.units.create(values);
      await queryClient.invalidateQueries({ queryKey: unitsQueryKey });
      toast.success('Posto de trabalho salvo.');
      if (!unit) void navigate(`/cadastros/postos/${saved.id}`, { replace: true });
    } catch (error) {
      applyFieldErrors(error, form.setError);
      setSubmitError(error);
    }
  });

  const remove = async () => {
    if (!unit || !window.confirm(`Excluir o posto "${unit.name}"?`)) return;
    try {
      await api.units.remove(unit.id);
      await queryClient.invalidateQueries({ queryKey: unitsQueryKey });
      toast.success('Posto de trabalho excluído.');
      void navigate('/cadastros/postos', { replace: true });
    } catch (error) {
      setSubmitError(error);
    }
  };

  const text = (
    name: 'code' | 'street' | 'number' | 'complement' | 'district' | 'city' | 'postalCode' | 'cnpj',
  ) => form.register(name, { setValueAs: emptyToNull });

  return (
    <form className="grid gap-6" noValidate onSubmit={(event) => void submit(event)}>
      <fieldset disabled={!canManage} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <FormField label="Nome" error={errors.name?.message}>
            {(field) => <Input {...field} {...form.register('name')} />}
          </FormField>
        </div>
        <FormField
          label="Código"
          error={errors.code?.message}
          hint="Usado na importação de funcionários."
        >
          {(field) => <Input {...field} {...text('code')} />}
        </FormField>
        <FormField label="CNPJ do posto" error={errors.cnpj?.message}>
          {(field) => <Input {...field} {...text('cnpj')} />}
        </FormField>
        <FormField label="CEP" error={errors.postalCode?.message}>
          {(field) => <Input {...field} {...text('postalCode')} inputMode="numeric" />}
        </FormField>
        <FormField label="Logradouro" error={errors.street?.message}>
          {(field) => <Input {...field} {...text('street')} />}
        </FormField>
        <FormField label="Número" error={errors.number?.message}>
          {(field) => <Input {...field} {...text('number')} />}
        </FormField>
        <FormField label="Complemento" error={errors.complement?.message}>
          {(field) => <Input {...field} {...text('complement')} />}
        </FormField>
        <FormField label="Bairro" error={errors.district?.message}>
          {(field) => <Input {...field} {...text('district')} />}
        </FormField>
        <FormField label="Cidade" error={errors.city?.message}>
          {(field) => <Input {...field} {...text('city')} />}
        </FormField>
        <FormField label="UF" error={errors.state?.message}>
          {(field) => (
            <Select {...field} {...form.register('state', { setValueAs: emptyToNull })}>
              <option value="">—</option>
              {BRAZILIAN_STATES.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField label="Fuso horário" error={errors.timezone?.message}>
          {(field) => (
            <Select {...field} {...form.register('timezone', { setValueAs: emptyToNull })}>
              <option value="">Mesmo da empresa</option>
              {BRAZIL_TIMEZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.label}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      </fieldset>

      <fieldset disabled={!canManage} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-3">
        <legend className="px-1 text-sm font-medium">Localização e cerca virtual</legend>
        <p className="text-sm text-muted-foreground sm:col-span-3">
          A cerca virtual é o raio em volta do posto usado para conferir a localização das marcações
          de ponto e dos check-ins de ronda. Com cerca, o ponto não pede foto; sem cerca (raio
          vazio), a foto é obrigatória.
        </p>
        <div className="sm:col-span-3">
          <GeofenceMap
            latitude={typeof latitude === 'number' ? latitude : null}
            longitude={typeof longitude === 'number' ? longitude : null}
            radiusMeters={typeof radius === 'number' ? radius : null}
            address={address}
            disabled={!canManage}
            onPick={pickOnMap}
          />
        </div>
        <FormField
          label="Raio da cerca (metros)"
          error={errors.geofenceRadiusMeters?.message}
          hint={`De ${GEOFENCE_RADIUS_LIMITS.min} a ${GEOFENCE_RADIUS_LIMITS.max} m. Vazio = sem cerca (o ponto pede foto).`}
        >
          {(field) => (
            <Input
              {...field}
              {...form.register('geofenceRadiusMeters', { setValueAs: numberOrNull })}
              inputMode="numeric"
            />
          )}
        </FormField>
        <div className="flex items-end sm:col-span-2">
          <Button type="button" variant="outline" onClick={() => void locate()} disabled={locating}>
            {locating ? <Spinner /> : <LocateFixedIcon />}
            Fincar onde estou agora
          </Button>
        </div>
        <details
          className="rounded-md border px-3 py-2 sm:col-span-3"
          open={errors.latitude || errors.longitude ? true : undefined}
        >
          <summary className="cursor-pointer text-sm text-muted-foreground">
            Digitar coordenadas (opcional)
          </summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <FormField label="Latitude" error={errors.latitude?.message}>
              {(field) => (
                <Input
                  {...field}
                  {...form.register('latitude', { setValueAs: numberOrNull })}
                  inputMode="decimal"
                />
              )}
            </FormField>
            <FormField label="Longitude" error={errors.longitude?.message}>
              {(field) => (
                <Input
                  {...field}
                  {...form.register('longitude', { setValueAs: numberOrNull })}
                  inputMode="decimal"
                />
              )}
            </FormField>
          </div>
        </details>
      </fieldset>

      <fieldset className="grid gap-4" disabled={!canManage}>
        <legend className="mb-2 font-semibold">Ocorrências das rondas</legend>
        <FormField
          label="E-mails que recebem as ocorrências"
          error={emailError}
          hint="Administração, síndico e quem mais precisar saber. Um por linha (ou separados por vírgula)."
        >
          {(field) => (
            <Textarea
              {...field}
              className="min-h-24"
              placeholder={'sindico@condominio.com.br\nadministracao@empresa.com.br'}
              {...form.register('occurrenceEmails', {
                setValueAs: (value: unknown) =>
                  (Array.isArray(value) ? value.join('\n') : typeof value === 'string' ? value : '')
                    .split(/[\n,;]+/)
                    .map((email) => email.trim())
                    .filter(Boolean),
              })}
            />
          )}
        </FormField>
      </fieldset>

      <div className="flex items-center gap-2">
        <Checkbox
          id="unit-active"
          checked={isActive ?? true}
          disabled={!canManage}
          onCheckedChange={(checked) =>
            form.setValue('isActive', checked === true, { shouldDirty: true })
          }
        />
        <Label htmlFor="unit-active">Posto ativo</Label>
      </div>

      {submitError ? <Alert variant="destructive">{errorMessage(submitError)}</Alert> : null}
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? <Spinner /> : null}
            Salvar posto
          </Button>
          {unit ? (
            <Button type="button" variant="outline" onClick={() => void remove()}>
              <Trash2Icon />
              Excluir
            </Button>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
