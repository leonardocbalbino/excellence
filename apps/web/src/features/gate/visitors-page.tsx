import { zodResolver } from '@hookform/resolvers/zod';
import {
  FACE_STATUS_LABELS,
  type Residence,
  type Visitor,
  type VisitorInput,
  visitorInputSchema,
  VISITOR_KIND_LABELS,
  VISITOR_KINDS,
  VISITOR_STATUS_LABELS,
  type VisitorStatus,
} from '@excellence/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BanIcon, PencilIcon, PlusIcon, ScanFaceIcon } from 'lucide-react';
import { useState } from 'react';
import { type Resolver, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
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
import { fromLocalInput, nextQuarterHour, toLocalInput } from '@/lib/datetime-local';
import { applyFieldErrors } from '@/lib/form-errors';
import { emptyToNull } from '@/lib/form-values';
import { formatDateTime } from '@/lib/format';
import { errorMessage, useApi } from '@/lib/services';
import { FaceCard } from './face-card';
import { GatePageHeader, GateUnitBody } from './gate-unit';
import { residencesQueryKey, visitorsQueryKey } from './query-keys';
import { useGateUnit } from './use-gate-unit';

type Period = 'current' | 'past';

const STATUS_VARIANT: Record<VisitorStatus, 'soft' | 'outline' | 'secondary' | 'warning'> = {
  active: 'soft',
  scheduled: 'outline',
  ended: 'secondary',
  cancelled: 'warning',
};

/**
 * Visitantes (ADR 0028): convite com período de validade. Com a selfie enviada pelo link, o
 * visitante entra pelo leitor facial só no período combinado; depois o rosto é apagado.
 */
export function VisitorsPage() {
  const gate = useGateUnit();
  return (
    <div className="space-y-6">
      <GatePageHeader
        title="Visitantes"
        description="Convites com validade. Com a selfie, o visitante entra pelo leitor só no período combinado."
        gate={gate}
      />
      <GateUnitBody gate={gate} feature="visitors">
        {(unit) => (
          <UnitVisitors
            key={unit.id}
            unitId={unit.id}
            unitName={unit.name}
            faceEnabled={unit.enabled.includes('face')}
          />
        )}
      </GateUnitBody>
    </div>
  );
}

function UnitVisitors({
  unitId,
  unitName,
  faceEnabled,
}: {
  unitId: string;
  unitName: string;
  faceEnabled: boolean;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState<Period>('current');
  const [editing, setEditing] = useState<Visitor | 'new' | null>(null);
  const [facingId, setFacingId] = useState<string | null>(null);
  const listKey = [...visitorsQueryKey, unitId] as const;
  const residences = useQuery({
    queryKey: [...residencesQueryKey, unitId],
    queryFn: () => api.gate.residences(unitId),
  });
  const visitors = useQuery({
    queryKey: [...listKey, period],
    queryFn: () => api.gate.visitors({ unitId, period }),
    // A situação (agendada, liberada, encerrada) muda com o relógio.
    refetchInterval: 60_000,
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api.gate.cancelVisitor(id),
    onSuccess: (visitor) => {
      toast.success(`Visita de ${visitor.name} cancelada.`);
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
  const facing = visitors.data?.find((v) => v.id === facingId) ?? null;

  return (
    <div className="space-y-6">
      {editing ? (
        <VisitorForm
          key={editing === 'new' ? 'new' : editing.id}
          unitId={unitId}
          unitName={unitName}
          visitor={editing === 'new' ? undefined : editing}
          residences={residences.data ?? []}
          onDone={(saved) => {
            setEditing(null);
            void queryClient.invalidateQueries({ queryKey: listKey });
            // Recém-cadastrado: já abre o convite com o link da selfie.
            if (saved && faceEnabled && editing === 'new') {
              setPeriod('current');
              setFacingId(saved.id);
            }
          }}
        />
      ) : null}
      {facing ? (
        <FaceCard
          key={facing.id}
          subject={{ ...facing, type: 'visitor' }}
          queryKey={listKey}
          onClose={() => setFacingId(null)}
        />
      ) : null}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Visitas</CardTitle>
            <CardDescription>
              {period === 'current'
                ? 'Agendadas e liberadas agora.'
                : 'As últimas encerradas e canceladas.'}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="flex rounded-lg border p-0.5" role="group" aria-label="Período">
              {(['current', 'past'] as const).map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={period === value ? 'secondary' : 'ghost'}
                  aria-pressed={period === value}
                  onClick={() => setPeriod(value)}
                >
                  {value === 'current' ? 'Atuais e próximas' : 'Encerradas'}
                </Button>
              ))}
            </div>
            {!editing ? (
              <Button onClick={() => setEditing('new')}>
                <PlusIcon />
                Novo visitante
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {visitors.isError ? (
            <Alert variant="destructive">{errorMessage(visitors.error)}</Alert>
          ) : null}
          {cancel.isError ? (
            <Alert variant="destructive">{errorMessage(cancel.error)}</Alert>
          ) : null}
          {visitors.isPending ? (
            <Skeleton className="h-32 w-full" />
          ) : visitors.data?.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Visitante</TableHead>
                  <TableHead>Unidade</TableHead>
                  <TableHead>Período</TableHead>
                  <TableHead>Situação</TableHead>
                  {faceEnabled ? <TableHead>Facial</TableHead> : null}
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visitors.data.map((visitor) => {
                  const open = visitor.status === 'active' || visitor.status === 'scheduled';
                  return (
                    <TableRow key={visitor.id}>
                      <TableCell>
                        <p className="font-medium">{visitor.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {VISITOR_KIND_LABELS[visitor.kind]}
                          {visitor.invitedBy ? ` · por ${visitor.invitedBy.name}` : ''}
                        </p>
                      </TableCell>
                      <TableCell>{visitor.residence?.label ?? 'Condomínio'}</TableCell>
                      <TableCell className="text-sm">
                        {formatDateTime(visitor.validFrom)}
                        <span className="text-muted-foreground"> até </span>
                        {formatDateTime(visitor.validUntil)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS_VARIANT[visitor.status]}>
                          {VISITOR_STATUS_LABELS[visitor.status]}
                        </Badge>
                      </TableCell>
                      {faceEnabled ? (
                        <TableCell>
                          <Badge variant={visitor.faceStatus === 'active' ? 'soft' : 'outline'}>
                            {FACE_STATUS_LABELS[visitor.faceStatus]}
                          </Badge>
                        </TableCell>
                      ) : null}
                      <TableCell className="text-right">
                        {open ? (
                          <div className="flex justify-end gap-1">
                            {faceEnabled ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setFacingId(visitor.id)}
                                aria-label={`Selfie de ${visitor.name}`}
                              >
                                <ScanFaceIcon />
                              </Button>
                            ) : null}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditing(visitor)}
                              aria-label={`Editar visita de ${visitor.name}`}
                            >
                              <PencilIcon />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Cancelar a visita de ${visitor.name}? O acesso pelo leitor deixa de valer.`,
                                  )
                                ) {
                                  cancel.mutate(visitor.id);
                                }
                              }}
                              aria-label={`Cancelar visita de ${visitor.name}`}
                            >
                              <BanIcon />
                            </Button>
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">
              {period === 'current' ? 'Nenhuma visita agendada.' : 'Nenhuma visita encerrada.'}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Formulário com as datas na hora local do navegador (o campo `datetime-local`). */
type VisitorForm = Omit<VisitorInput, 'validFrom' | 'validUntil'> & {
  validFrom: string;
  validUntil: string;
};

const schemaResolver = zodResolver(visitorInputSchema);

const resolver: Resolver<VisitorForm, unknown, VisitorInput> = (values, context, options) =>
  schemaResolver(
    {
      ...values,
      validFrom: fromLocalInput(values.validFrom),
      validUntil: fromLocalInput(values.validUntil),
    },
    context,
    options,
  );

function VisitorForm({
  unitId,
  unitName,
  visitor,
  residences,
  onDone,
}: {
  unitId: string;
  unitName: string;
  visitor: Visitor | undefined;
  residences: Residence[];
  onDone: (saved: Visitor | null) => void;
}) {
  const api = useApi();
  const start = nextQuarterHour();
  const form = useForm<VisitorForm, unknown, VisitorInput>({
    resolver,
    defaultValues: {
      unitId,
      residenceId: visitor?.residence?.id ?? null,
      name: visitor?.name ?? '',
      kind: visitor?.kind ?? 'guest',
      document: visitor?.document ?? null,
      phone: visitor?.phone ?? null,
      email: visitor?.email ?? null,
      notes: visitor?.notes ?? null,
      validFrom: toLocalInput(visitor?.validFrom ?? start),
      validUntil: toLocalInput(visitor?.validUntil ?? new Date(start.getTime() + 4 * 3600_000)),
    },
  });
  const errors = form.formState.errors;
  const save = useMutation({
    mutationFn: (values: VisitorInput) =>
      visitor ? api.gate.updateVisitor(visitor.id, values) : api.gate.createVisitor(values),
    onSuccess: (saved) => {
      toast.success(visitor ? 'Visita atualizada.' : `Visita de ${saved.name} cadastrada.`);
      onDone(saved);
    },
    onError: (error) => applyFieldErrors(error, form.setError),
  });
  const submit = form.handleSubmit((values) => save.mutate(values));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{visitor ? `Editar visita de ${visitor.name}` : 'Novo visitante'}</CardTitle>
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
                {VISITOR_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {VISITOR_KIND_LABELS[kind]}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField
            label="Unidade visitada"
            error={errors.residenceId?.message}
            hint="Vazio quando a visita é para o condomínio (administração, obra)."
          >
            {(props) => (
              <Select {...props} {...form.register('residenceId', { setValueAs: emptyToNull })}>
                <option value="">Condomínio</option>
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
          <FormField label="Início" error={errors.validFrom?.message}>
            {(props) => <Input {...props} type="datetime-local" {...form.register('validFrom')} />}
          </FormField>
          <FormField label="Fim" error={errors.validUntil?.message}>
            {(props) => <Input {...props} type="datetime-local" {...form.register('validUntil')} />}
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
            <Button type="button" variant="outline" onClick={() => onDone(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {visitor ? 'Salvar' : 'Cadastrar'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
