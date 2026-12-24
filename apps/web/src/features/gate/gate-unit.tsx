import type { GateFeature, GateUnit } from '@excellence/shared';
import { DoorOpenIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/feedback';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { errorMessage } from '@/lib/services';
import { useMyAccess } from '../access/access';
import type { useGateUnit } from './use-gate-unit';

/** Cabeçalho das telas da portaria, com a escolha do condomínio quando há mais de um. */
export function GatePageHeader({
  title,
  description,
  gate,
  actions,
}: {
  title: string;
  description: string;
  gate: ReturnType<typeof useGateUnit>;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm text-muted-foreground">Portaria</p>
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {gate.list.length > 1 ? (
          <div className="grid gap-1.5">
            <Label htmlFor="gate-unit">Condomínio</Label>
            <Select
              id="gate-unit"
              value={gate.unit?.id ?? ''}
              onChange={(e) => gate.select(e.target.value)}
              className="min-w-60"
            >
              {gate.list.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        {actions}
      </div>
    </div>
  );
}

/**
 * Corpo da tela: carregando, erro, nenhum condomínio, função desligada ou o conteúdo do
 * condomínio escolhido.
 */
export function GateUnitBody({
  gate,
  feature,
  children,
}: {
  gate: ReturnType<typeof useGateUnit>;
  /** Função que a tela exige ligada no condomínio. */
  feature?: GateFeature;
  children: (unit: GateUnit) => ReactNode;
}) {
  const residentOnly = useMyAccess().data?.residentOnly ?? false;
  if (gate.units.isError) {
    return <Alert variant="destructive">{errorMessage(gate.units.error)}</Alert>;
  }
  if (gate.units.isPending) return <Skeleton className="h-64 w-full" />;
  if (!gate.unit && residentOnly) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <DoorOpenIcon className="size-10 text-primary" aria-hidden="true" />
          <p className="font-semibold">App do morador ainda não liberado</p>
          <p className="max-w-md text-sm text-muted-foreground">
            O seu condomínio ainda não ligou o app do morador. Fale com a administração.
          </p>
        </CardContent>
      </Card>
    );
  }
  if (!gate.unit) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <DoorOpenIcon className="size-10 text-primary" aria-hidden="true" />
          <p className="font-semibold">Nenhum condomínio com a portaria ligada</p>
          <p className="max-w-md text-sm text-muted-foreground">
            O administrador liga as funções da portaria na pasta do posto de trabalho, aba Portaria.
          </p>
          <Button asChild variant="outline">
            <Link to="/cadastros/postos">Postos de trabalho</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (feature && !gate.unit.enabled.includes(feature)) {
    return (
      <Alert>
        Esta função não está ligada em {gate.unit.name}. O administrador liga na pasta do posto, aba
        Portaria.
      </Alert>
    );
  }
  return <>{children(gate.unit)}</>;
}
