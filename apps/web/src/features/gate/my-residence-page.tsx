import {
  FACE_STATUS_LABELS,
  formatPlate,
  type GateUnit,
  RESIDENT_KIND_LABELS,
} from '@excellence/shared';
import { useQuery } from '@tanstack/react-query';
import { CarIcon, ScanFaceIcon, UsersIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/feedback';
import { formatDateTime } from '@/lib/format';
import { errorMessage, useApi } from '@/lib/services';
import { useCan } from '../access/access';
import { GateUnitBody } from './gate-unit';
import { residencesQueryKey, residentsQueryKey, vehiclesQueryKey } from './query-keys';
import { useGateUnit } from './use-gate-unit';

/**
 * Início do morador (ADR 0033): a própria unidade, com as pessoas cadastradas, a facial de
 * cada uma e os veículos com a tag. Só consulta; visitantes e veículos têm telas próprias.
 */
export function MyResidencePage() {
  const gate = useGateUnit();
  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">{gate.unit?.name ?? 'Portaria'}</p>
        <h1 className="text-3xl font-bold">Minha unidade</h1>
        <p className="text-muted-foreground">
          Pessoas, facial e veículos cadastrados na sua unidade.
        </p>
      </div>
      <GateUnitBody gate={gate}>{(unit) => <Residence key={unit.id} unit={unit} />}</GateUnitBody>
    </div>
  );
}

function Residence({ unit }: { unit: GateUnit }) {
  const api = useApi();
  const canVehicles = useCan('vehicles:manage');
  const faceEnabled = unit.enabled.includes('face');
  const residences = useQuery({
    queryKey: [...residencesQueryKey, unit.id],
    queryFn: () => api.gate.residences(unit.id),
  });
  const residents = useQuery({
    queryKey: [...residentsQueryKey, unit.id, 'unidade'],
    queryFn: () => api.gate.residents({ unitId: unit.id }),
  });
  const vehicles = useQuery({
    queryKey: [...vehiclesQueryKey, unit.id, 'unidade'],
    queryFn: () => api.gate.vehicles({ unitId: unit.id }),
  });
  const label = residences.data?.map((r) => r.label).join(', ');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UsersIcon className="size-5 text-primary" aria-hidden="true" />
            Pessoas cadastradas
          </CardTitle>
          <CardDescription>{label ? `Unidade ${label}` : unit.name}</CardDescription>
        </CardHeader>
        <CardContent>
          {residents.isError ? (
            <Alert variant="destructive">{errorMessage(residents.error)}</Alert>
          ) : residents.isPending ? (
            <Skeleton className="h-24 w-full" />
          ) : residents.data.length ? (
            <ul className="divide-y">
              {residents.data.map((person) => (
                <li key={person.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{person.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {RESIDENT_KIND_LABELS[person.kind]}
                    </p>
                  </div>
                  {faceEnabled ? (
                    <div className="text-right">
                      <Badge variant={person.faceStatus === 'active' ? 'soft' : 'outline'}>
                        <ScanFaceIcon aria-hidden="true" />
                        {FACE_STATUS_LABELS[person.faceStatus]}
                      </Badge>
                      {person.faceStatus === 'active' && person.faceUpdatedAt ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Enviada em {formatDateTime(person.faceUpdatedAt)}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Ninguém cadastrado na unidade ainda.</p>
          )}
          {faceEnabled ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Para cadastrar ou trocar a facial, peça o link à portaria do condomínio.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CarIcon className="size-5 text-primary" aria-hidden="true" />
              Veículos e tags
            </CardTitle>
            <CardDescription>A tag é ativada pela portaria do condomínio.</CardDescription>
          </div>
          {canVehicles ? (
            <Button asChild variant="outline">
              <Link to="/portaria/veiculos">Gerenciar veículos</Link>
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {vehicles.isError ? (
            <Alert variant="destructive">{errorMessage(vehicles.error)}</Alert>
          ) : vehicles.isPending ? (
            <Skeleton className="h-16 w-full" />
          ) : vehicles.data.length ? (
            <ul className="divide-y">
              {vehicles.data.map((vehicle) => (
                <li key={vehicle.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono font-semibold">{formatPlate(vehicle.plate)}</p>
                    <p className="text-sm text-muted-foreground">
                      {[vehicle.brand, vehicle.model, vehicle.color].filter(Boolean).join(' · ') ||
                        'Sem descrição'}
                      {vehicle.resident ? ` · ${vehicle.resident.name}` : ''}
                    </p>
                  </div>
                  {vehicle.tag ? (
                    <Badge variant="soft">Tag ativa</Badge>
                  ) : (
                    <Badge variant="outline">Sem tag</Badge>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhum veículo cadastrado.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
