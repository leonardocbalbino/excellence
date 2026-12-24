import { zodResolver } from '@hookform/resolvers/zod';
import {
  type Resident,
  type ResidentInput,
  residentInputSchema,
  RESIDENT_KIND_LABELS,
  RESIDENT_KINDS,
  type Residence,
  FACE_STATUS_LABELS,
} from '@excellence/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DoorOpenIcon,
  KeyRoundIcon,
  PencilIcon,
  PlusIcon,
  ScanFaceIcon,
  Trash2Icon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { applyFieldErrors } from '@/lib/form-errors';
import { emptyToNull } from '@/lib/form-values';
import { errorMessage, useApi } from '@/lib/services';
import { useCan } from '../access/access';
import { AccountCard } from './account-card';
import { FaceCard } from './face-card';
import { gateUnitsQueryKey, residencesQueryKey, residentsQueryKey } from './query-keys';

/**
 * Moradores e unidades (ADR 0025): as unidades residenciais de cada condomínio com portaria
 * e as pessoas que moram, prestam serviço ou trabalham nele. O condomínio fica no endereço
 * (`?posto=`); o porteiro só vê o condomínio onde trabalha.
 */
export function ResidentsPage() {
  const api = useApi();
  const [params, setParams] = useSearchParams();
  const units = useQuery({ queryKey: gateUnitsQueryKey, queryFn: () => api.gate.units() });
  const list = units.data ?? [];
  const unitId = list.find((u) => u.id === params.get('posto'))?.id ?? list[0]?.id ?? null;
  const unit = list.find((u) => u.id === unitId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">Portaria</p>
          <h1 className="text-3xl font-bold">Moradores e unidades</h1>
          <p className="text-muted-foreground">
            Quem mora, presta serviço ou trabalha no condomínio.
          </p>
        </div>
        {list.length > 1 ? (
          <div className="grid gap-1.5">
            <Label htmlFor="gate-unit">Condomínio</Label>
            <Select
              id="gate-unit"
              value={unitId ?? ''}
              onChange={(e) => setParams({ posto: e.target.value }, { replace: true })}
              className="min-w-60"
            >
              {list.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
      </div>

      {units.isError ? <Alert variant="destructive">{errorMessage(units.error)}</Alert> : null}
      {units.isPending ? <Skeleton className="h-64 w-full" /> : null}
      {units.isSuccess && !unit ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <DoorOpenIcon className="size-10 text-primary" aria-hidden="true" />
            <p className="font-semibold">Nenhum condomínio com a portaria ligada</p>
            <p className="max-w-md text-sm text-muted-foreground">
              O administrador liga as funções da portaria na pasta do posto de trabalho, aba
              Portaria.
            </p>
            <Button asChild variant="outline">
              <Link to="/cadastros/postos">Postos de trabalho</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
      {unit ? (
        <UnitResidents
          key={unit.id}
          unitId={unit.id}
          unitName={unit.name}
          faceEnabled={unit.enabled.includes('face')}
          accountsEnabled={unit.enabled.includes('resident_app')}
        />
      ) : null}
    </div>
  );
}

function UnitResidents({
  unitId,
  unitName,
  faceEnabled,
  accountsEnabled,
}: {
  unitId: string;
  unitName: string;
  faceEnabled: boolean;
  /** "App do morador" ligado: dá para criar o login de morador ou síndico. */
  accountsEnabled: boolean;
}) {
  const api = useApi();
  const canManage = useCan('residents:manage');
  const [residenceFilter, setResidenceFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Resident | 'new' | null>(null);
  const [facingId, setFacingId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const residences = useQuery({
    queryKey: [...residencesQueryKey, unitId],
    queryFn: () => api.gate.residences(unitId),
  });
  const residents = useQuery({
    queryKey: [...residentsQueryKey, unitId],
    queryFn: () => api.gate.residents({ unitId, includeInactive: 'true' }),
  });
  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (residents.data ?? []).filter(
      (r) =>
        (!residenceFilter || r.residence?.id === residenceFilter) &&
        (!term ||
          r.name.toLowerCase().includes(term) ||
          (r.residence?.label.toLowerCase().includes(term) ?? false)),
    );
  }, [residents.data, residenceFilter, search]);
  // Sempre o cadastro atualizado (a situação muda depois de gerar o link).
  const facing = residents.data?.find((r) => r.id === facingId) ?? null;
  const accountFor = residents.data?.find((r) => r.id === accountId) ?? null;

  return (
    <div className="grid gap-6 xl:grid-cols-[22rem_1fr]">
      <ResidencesCard unitId={unitId} residences={residences.data} loading={residences.isPending} />

      <div className="space-y-6">
        {editing ? (
          <ResidentForm
            key={editing === 'new' ? 'new' : editing.id}
            unitId={unitId}
            unitName={unitName}
            resident={editing === 'new' ? undefined : editing}
            residences={residences.data ?? []}
            onDone={() => setEditing(null)}
          />
        ) : null}
        {facing ? (
          <FaceCard
            key={facing.id}
            subject={{ ...facing, type: 'resident' }}
            queryKey={[...residentsQueryKey, unitId]}
            onClose={() => setFacingId(null)}
          />
        ) : null}
        {accountFor ? (
          <AccountCard
            key={accountFor.id}
            unitId={unitId}
            resident={accountFor}
            onClose={() => setAccountId(null)}
          />
        ) : null}

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Pessoas</CardTitle>
              <CardDescription>
                {residents.data
                  ? `${String(residents.data.filter((r) => r.isActive).length)} ativa(s)`
                  : ' '}
              </CardDescription>
            </div>
            {canManage && !editing ? (
              <Button onClick={() => setEditing('new')}>
                <PlusIcon />
                Nova pessoa
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-3">
              <div className="grid min-w-56 flex-1 gap-1.5">
                <Label htmlFor="resident-search">Buscar</Label>
                <Input
                  id="resident-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Nome ou unidade"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="resident-residence">Unidade</Label>
                <Select
                  id="resident-residence"
                  value={residenceFilter}
                  onChange={(e) => setResidenceFilter(e.target.value)}
                  className="min-w-44"
                >
                  <option value="">Todas</option>
                  {(residences.data ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            {residents.isError ? (
              <Alert variant="destructive">{errorMessage(residents.error)}</Alert>
            ) : null}
            {residents.isPending ? (
              <Skeleton className="h-40 w-full" />
            ) : shown.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {residents.data?.length ? 'Ninguém encontrado.' : 'Nenhuma pessoa cadastrada.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Unidade</TableHead>
                      <TableHead>Pessoa</TableHead>
                      {faceEnabled ? <TableHead>Facial</TableHead> : null}
                      <TableHead>
                        <span className="sr-only">Ações</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-mono text-sm">
                          {r.residence?.label ?? '—'}
                        </TableCell>
                        <TableCell>
                          <span className="font-semibold">{r.name}</span>
                          {r.isActive ? null : (
                            <Badge variant="secondary" className="ml-2">
                              Inativa
                            </Badge>
                          )}
                          <span className="block text-xs text-muted-foreground">
                            {RESIDENT_KIND_LABELS[r.kind]}
                            {r.phone ? ` · ${r.phone}` : ''}
                          </span>
                        </TableCell>
                        {faceEnabled ? (
                          <TableCell>
                            <Badge variant={r.faceStatus === 'active' ? 'soft' : 'outline'}>
                              {FACE_STATUS_LABELS[r.faceStatus]}
                            </Badge>
                          </TableCell>
                        ) : null}
                        <TableCell className="text-right">
                          {canManage && faceEnabled && r.isActive ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditing(null);
                                setFacingId(r.id);
                              }}
                              aria-label={`Cadastro facial de ${r.name}`}
                            >
                              <ScanFaceIcon />
                            </Button>
                          ) : null}
                          {canManage && accountsEnabled && r.isActive ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditing(null);
                                setFacingId(null);
                                setAccountId(r.id);
                              }}
                              aria-label={`Acesso ao sistema de ${r.name}`}
                            >
                              <KeyRoundIcon className={r.account?.isActive ? 'text-primary' : ''} />
                            </Button>
                          ) : null}
                          {canManage ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setFacingId(null);
                                setEditing(r);
                              }}
                              aria-label={`Editar ${r.name}`}
                            >
                              <PencilIcon />
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ResidencesCard({
  unitId,
  residences,
  loading,
}: {
  unitId: string;
  residences: Residence[] | undefined;
  loading: boolean;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const canManage = useCan('residents:manage');
  const [block, setBlock] = useState('');
  const [number, setNumber] = useState('');
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: [...residencesQueryKey, unitId] });
    void queryClient.invalidateQueries({ queryKey: gateUnitsQueryKey });
  };
  const add = useMutation({
    mutationFn: () => api.gate.createResidence(unitId, { block: block || null, number }),
    onSuccess: (created) => {
      setNumber('');
      refresh();
      toast.success(`Unidade ${created.label} cadastrada.`);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.gate.removeResidence(unitId, id),
    onSuccess: refresh,
  });

  return (
    <Card className="self-start">
      <CardHeader>
        <CardTitle>Unidades</CardTitle>
        <CardDescription>Bloco e número de cada apartamento ou casa.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {canManage ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (number.trim()) add.mutate();
            }}
          >
            <div className="grid w-24 gap-1.5">
              <Label htmlFor="residence-block">Bloco</Label>
              <Input
                id="residence-block"
                value={block}
                onChange={(e) => setBlock(e.target.value)}
                placeholder="A"
              />
            </div>
            <div className="grid flex-1 gap-1.5">
              <Label htmlFor="residence-number">Número</Label>
              <Input
                id="residence-number"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="101"
              />
            </div>
            <Button
              type="submit"
              disabled={!number.trim() || add.isPending}
              aria-label="Adicionar unidade"
            >
              <PlusIcon />
            </Button>
          </form>
        ) : null}
        {add.isError ? <Alert variant="destructive">{errorMessage(add.error)}</Alert> : null}
        {remove.isError ? <Alert variant="destructive">{errorMessage(remove.error)}</Alert> : null}
        {loading ? (
          <Skeleton className="h-32 w-full" />
        ) : residences?.length ? (
          <ul className="max-h-[28rem] divide-y overflow-y-auto">
            {residences.map((r) => (
              <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="flex-1 font-medium">{r.label}</span>
                <span className="text-muted-foreground">
                  {r.residents} pessoa{r.residents === 1 ? '' : 's'}
                </span>
                {canManage && r.residents === 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => remove.mutate(r.id)}
                    aria-label={`Excluir unidade ${r.label}`}
                  >
                    <Trash2Icon />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma unidade cadastrada.</p>
        )}
      </CardContent>
    </Card>
  );
}

function ResidentForm({
  unitId,
  unitName,
  resident,
  residences,
  onDone,
}: {
  unitId: string;
  unitName: string;
  resident: Resident | undefined;
  residences: Residence[];
  onDone: () => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const form = useForm<ResidentInput>({
    resolver: zodResolver(residentInputSchema),
    defaultValues: {
      unitId,
      residenceId: resident?.residence?.id ?? null,
      name: resident?.name ?? '',
      kind: resident?.kind ?? 'owner',
      document: resident?.document ?? null,
      phone: resident?.phone ?? null,
      email: resident?.email ?? null,
      birthDate: resident?.birthDate ?? null,
      notes: resident?.notes ?? null,
      isActive: resident?.isActive ?? true,
    },
  });
  const errors = form.formState.errors;
  const isActive = useWatch({ control: form.control, name: 'isActive' });
  const submit = form.handleSubmit((values) => save.mutate(values));
  const save = useMutation({
    mutationFn: (values: ResidentInput) =>
      resident ? api.gate.updateResident(resident.id, values) : api.gate.createResident(values),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: [...residentsQueryKey, unitId] });
      void queryClient.invalidateQueries({ queryKey: [...residencesQueryKey, unitId] });
      void queryClient.invalidateQueries({ queryKey: gateUnitsQueryKey });
      toast.success(resident ? 'Cadastro atualizado.' : `${saved.name} cadastrado(a).`);
      onDone();
    },
    onError: (error) => applyFieldErrors(error, form.setError),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{resident ? `Editar ${resident.name}` : 'Nova pessoa'}</CardTitle>
        <CardDescription>{unitName}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => void submit(e)} noValidate>
          <FormField label="Nome" error={errors.name?.message}>
            {(props) => <Input {...props} {...form.register('name')} autoComplete="off" />}
          </FormField>
          <FormField label="Tipo" error={errors.kind?.message}>
            {(props) => (
              <Select {...props} {...form.register('kind')}>
                {RESIDENT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {RESIDENT_KIND_LABELS[kind]}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField
            label="Unidade"
            error={errors.residenceId?.message}
            hint="Vazio para prestador ou funcionário do condomínio."
          >
            {(props) => (
              <Select {...props} {...form.register('residenceId', { setValueAs: emptyToNull })}>
                <option value="">Sem unidade</option>
                {residences.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField label="Celular (opcional)" error={errors.phone?.message}>
            {(props) => (
              <Input
                {...props}
                {...form.register('phone', { setValueAs: emptyToNull })}
                inputMode="tel"
                autoComplete="off"
              />
            )}
          </FormField>
          <FormField label="E-mail (opcional)" error={errors.email?.message}>
            {(props) => (
              <Input
                {...props}
                {...form.register('email', { setValueAs: emptyToNull })}
                type="email"
                autoComplete="off"
              />
            )}
          </FormField>
          <FormField label="Documento (opcional)" error={errors.document?.message}>
            {(props) => (
              <Input {...props} {...form.register('document', { setValueAs: emptyToNull })} />
            )}
          </FormField>
          <FormField label="Data de nascimento (opcional)" error={errors.birthDate?.message}>
            {(props) => (
              <Input
                {...props}
                type="date"
                {...form.register('birthDate', { setValueAs: emptyToNull })}
              />
            )}
          </FormField>
          <div className="flex items-center gap-2 self-end pb-2">
            <Checkbox
              id="resident-active"
              checked={isActive ?? true}
              onCheckedChange={(checked) => form.setValue('isActive', checked === true)}
            />
            <Label htmlFor="resident-active">Cadastro ativo</Label>
          </div>
          <div className="sm:col-span-2">
            <FormField label="Observações (opcional)" error={errors.notes?.message}>
              {(props) => (
                <Textarea
                  {...props}
                  rows={2}
                  {...form.register('notes', { setValueAs: emptyToNull })}
                />
              )}
            </FormField>
          </div>
          {save.isError ? (
            <Alert variant="destructive" className="sm:col-span-2">
              {errorMessage(save.error)}
            </Alert>
          ) : null}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={onDone}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {resident ? 'Salvar' : 'Cadastrar'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
