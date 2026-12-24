import { zodResolver } from '@hookform/resolvers/zod';
import {
  formatPlate,
  type Residence,
  type Resident,
  type Vehicle,
  type VehicleInput,
  vehicleInputSchema,
  type VehicleTagInput,
  vehicleTagInputSchema,
} from '@excellence/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CarIcon, PencilIcon, PlusIcon, TagIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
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
import { applyFieldErrors } from '@/lib/form-errors';
import { emptyToNull } from '@/lib/form-values';
import { formatDateTime } from '@/lib/format';
import { errorMessage, useApi } from '@/lib/services';
import { useCan, useMyAccess } from '../access/access';
import { GatePageHeader, GateUnitBody } from './gate-unit';
import { residencesQueryKey, residentsQueryKey, vehiclesQueryKey } from './query-keys';
import { useGateUnit } from './use-gate-unit';

/**
 * Veículos e tags (ADR 0029): quem cuida da portaria cadastra o veículo e ativa a tag; a tag
 * vai para os leitores do condomínio e abre o portão de veículos.
 */
export function VehiclesPage() {
  const gate = useGateUnit();
  return (
    <div className="space-y-6">
      <GatePageHeader
        title="Veículos e tags"
        description="Veículos do condomínio. Com a tag ativada, o portão de veículos abre sozinho."
        gate={gate}
      />
      <GateUnitBody gate={gate} feature="vehicle_tags">
        {(unit) => <UnitVehicles key={unit.id} unitId={unit.id} unitName={unit.name} />}
      </GateUnitBody>
    </div>
  );
}

function vehicleLabel(vehicle: Vehicle): string {
  return [vehicle.brand, vehicle.model, vehicle.color].filter(Boolean).join(' · ');
}

function UnitVehicles({ unitId, unitName }: { unitId: string; unitName: string }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const canManage = useCan('vehicles:manage');
  // Tag é com a portaria: o morador vê, mas não ativa nem desativa (ADR 0033).
  const residentOnly = useMyAccess().data?.residentOnly ?? false;
  const canTag = canManage && !residentOnly;
  const [editing, setEditing] = useState<Vehicle | 'new' | null>(null);
  const [taggingId, setTaggingId] = useState<string | null>(null);
  const listKey = [...vehiclesQueryKey, unitId] as const;
  const residences = useQuery({
    queryKey: [...residencesQueryKey, unitId],
    queryFn: () => api.gate.residences(unitId),
  });
  const residents = useQuery({
    queryKey: [...residentsQueryKey, unitId],
    queryFn: () => api.gate.residents({ unitId, includeInactive: 'true' }),
    enabled: canManage,
  });
  const vehicles = useQuery({
    queryKey: listKey,
    queryFn: () => api.gate.vehicles({ unitId, includeInactive: 'true' }),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: listKey });
  const removeTag = useMutation({
    mutationFn: (id: string) => api.gate.removeVehicleTag(id),
    onSuccess: (vehicle) => {
      toast.success(`Tag de ${formatPlate(vehicle.plate)} desativada.`);
      refresh();
    },
  });
  const tagging = vehicles.data?.find((v) => v.id === taggingId) ?? null;

  return (
    <div className="space-y-6">
      {editing ? (
        <VehicleForm
          key={editing === 'new' ? 'new' : editing.id}
          unitId={unitId}
          unitName={unitName}
          vehicle={editing === 'new' ? undefined : editing}
          residences={residences.data ?? []}
          residents={(residents.data ?? []).filter((r) => r.isActive)}
          onDone={(saved) => {
            setEditing(null);
            refresh();
            // Veículo novo: já pede a tag.
            if (canTag && saved && !saved.tag && editing === 'new') setTaggingId(saved.id);
          }}
        />
      ) : null}
      {tagging && canTag ? (
        <TagCard
          key={tagging.id}
          vehicle={tagging}
          onDone={() => {
            setTaggingId(null);
            refresh();
          }}
        />
      ) : null}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Veículos</CardTitle>
            <CardDescription>{unitName}</CardDescription>
          </div>
          {canManage && !editing ? (
            <Button onClick={() => setEditing('new')}>
              <PlusIcon />
              Novo veículo
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {vehicles.isError ? (
            <Alert variant="destructive">{errorMessage(vehicles.error)}</Alert>
          ) : null}
          {removeTag.isError ? (
            <Alert variant="destructive">{errorMessage(removeTag.error)}</Alert>
          ) : null}
          {vehicles.isPending ? (
            <Skeleton className="h-32 w-full" />
          ) : vehicles.data?.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Placa</TableHead>
                  <TableHead>Unidade</TableHead>
                  <TableHead>Tag</TableHead>
                  {canManage ? <TableHead className="text-right">Ações</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {vehicles.data.map((vehicle) => (
                  <TableRow key={vehicle.id} className={vehicle.isActive ? '' : 'opacity-60'}>
                    <TableCell>
                      <p className="font-mono font-semibold">{formatPlate(vehicle.plate)}</p>
                      <p className="text-xs text-muted-foreground">
                        {vehicleLabel(vehicle) || 'Sem descrição'}
                        {vehicle.resident ? ` · ${vehicle.resident.name}` : ''}
                        {vehicle.isActive ? '' : ' · inativo'}
                      </p>
                    </TableCell>
                    <TableCell>{vehicle.residence?.label ?? 'Condomínio'}</TableCell>
                    <TableCell>
                      {vehicle.tag ? (
                        <div>
                          <Badge variant="soft">Ativa</Badge>
                          <p className="mt-1 font-mono text-xs text-muted-foreground">
                            {vehicle.tag}
                          </p>
                        </div>
                      ) : (
                        <Badge variant="outline">Sem tag</Badge>
                      )}
                    </TableCell>
                    {canManage ? (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {canTag ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setTaggingId(vehicle.id)}
                              aria-label={`Tag de ${formatPlate(vehicle.plate)}`}
                            >
                              <TagIcon />
                            </Button>
                          ) : null}
                          {canTag && vehicle.tag ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Desativar a tag de ${formatPlate(vehicle.plate)}? O portão deixa de abrir para ela.`,
                                  )
                                ) {
                                  removeTag.mutate(vehicle.id);
                                }
                              }}
                              aria-label={`Desativar tag de ${formatPlate(vehicle.plate)}`}
                            >
                              <XIcon />
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditing(vehicle)}
                            aria-label={`Editar ${formatPlate(vehicle.plate)}`}
                          >
                            <PencilIcon />
                          </Button>
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
              <CarIcon className="size-8" aria-hidden="true" />
              Nenhum veículo cadastrado.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function TagCard({ vehicle, onDone }: { vehicle: Vehicle; onDone: () => void }) {
  const api = useApi();
  const form = useForm<VehicleTagInput>({
    resolver: zodResolver(vehicleTagInputSchema),
    defaultValues: { tag: vehicle.tag ?? '' },
  });
  const save = useMutation({
    mutationFn: (values: VehicleTagInput) => api.gate.activateVehicleTag(vehicle.id, values),
    onSuccess: () => {
      toast.success(`Tag ativada em ${formatPlate(vehicle.plate)}. Vai para os leitores agora.`);
      onDone();
    },
    onError: (error) => applyFieldErrors(error, form.setError),
  });
  const submit = form.handleSubmit((values) => save.mutate(values));

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Tag · {formatPlate(vehicle.plate)}</CardTitle>
          <CardDescription>
            Digite o número impresso na tag (ou lido pelo leitor).
            {vehicle.tagActivatedAt
              ? ` A atual foi ativada em ${formatDateTime(vehicle.tagActivatedAt)}; trocar desativa a antiga.`
              : ''}
          </CardDescription>
        </div>
        <Button variant="ghost" size="sm" onClick={onDone} aria-label="Fechar tag">
          <XIcon />
        </Button>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => void submit(e)}
          noValidate
        >
          <div className="min-w-56 flex-1">
            <FormField label="Número da tag" error={form.formState.errors.tag?.message}>
              {(props) => (
                <Input
                  {...props}
                  {...form.register('tag')}
                  className="font-mono"
                  autoComplete="off"
                />
              )}
            </FormField>
          </div>
          <Button type="submit" disabled={save.isPending}>
            <TagIcon />
            Ativar tag
          </Button>
        </form>
        {save.isError ? (
          <Alert variant="destructive" className="mt-3">
            {errorMessage(save.error)}
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}

function VehicleForm({
  unitId,
  unitName,
  vehicle,
  residences,
  residents,
  onDone,
}: {
  unitId: string;
  unitName: string;
  vehicle: Vehicle | undefined;
  residences: Residence[];
  residents: Resident[];
  onDone: (saved: Vehicle | null) => void;
}) {
  const api = useApi();
  const form = useForm<VehicleInput>({
    resolver: zodResolver(vehicleInputSchema),
    defaultValues: {
      unitId,
      residenceId: vehicle?.residence?.id ?? null,
      residentId: vehicle?.resident?.id ?? null,
      plate: vehicle ? formatPlate(vehicle.plate) : '',
      brand: vehicle?.brand ?? null,
      model: vehicle?.model ?? null,
      color: vehicle?.color ?? null,
      notes: vehicle?.notes ?? null,
      isActive: vehicle?.isActive ?? true,
    },
  });
  const errors = form.formState.errors;
  const residenceId = useWatch({ control: form.control, name: 'residenceId' });
  const isActive = useWatch({ control: form.control, name: 'isActive' });
  // Donos possíveis: as pessoas da unidade escolhida (ou todas, sem unidade).
  const owners = residenceId ? residents.filter((r) => r.residence?.id === residenceId) : residents;
  const save = useMutation({
    mutationFn: (values: VehicleInput) =>
      vehicle ? api.gate.updateVehicle(vehicle.id, values) : api.gate.createVehicle(values),
    onSuccess: (saved) => {
      toast.success(
        vehicle ? 'Veículo atualizado.' : `Veículo ${formatPlate(saved.plate)} cadastrado.`,
      );
      onDone(saved);
    },
    onError: (error) => applyFieldErrors(error, form.setError),
  });
  const submit = form.handleSubmit((values) => save.mutate(values));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{vehicle ? `Editar ${formatPlate(vehicle.plate)}` : 'Novo veículo'}</CardTitle>
        <CardDescription>{unitName}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => void submit(e)} noValidate>
          <FormField label="Placa" error={errors.plate?.message}>
            {(props) => (
              <Input
                {...props}
                {...form.register('plate')}
                className="font-mono uppercase"
                placeholder="ABC1D23"
                autoComplete="off"
              />
            )}
          </FormField>
          <FormField label="Unidade" error={errors.residenceId?.message}>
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
          <FormField label="Dono (opcional)" error={errors.residentId?.message}>
            {(props) => (
              <Select {...props} {...form.register('residentId', { setValueAs: emptyToNull })}>
                <option value="">Sem dono definido</option>
                {owners.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField label="Marca (opcional)" error={errors.brand?.message}>
            {(props) => (
              <Input {...props} {...form.register('brand', { setValueAs: emptyToNull })} />
            )}
          </FormField>
          <FormField label="Modelo (opcional)" error={errors.model?.message}>
            {(props) => (
              <Input {...props} {...form.register('model', { setValueAs: emptyToNull })} />
            )}
          </FormField>
          <FormField label="Cor (opcional)" error={errors.color?.message}>
            {(props) => (
              <Input {...props} {...form.register('color', { setValueAs: emptyToNull })} />
            )}
          </FormField>
          <div className="flex items-center gap-2 self-end pb-2">
            <Checkbox
              id="vehicle-active"
              checked={isActive ?? true}
              onCheckedChange={(checked) => form.setValue('isActive', checked === true)}
            />
            <Label htmlFor="vehicle-active">Veículo ativo (inativo sai dos leitores)</Label>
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
              {vehicle ? 'Salvar' : 'Cadastrar'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
