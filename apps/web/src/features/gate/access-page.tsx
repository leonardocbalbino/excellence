import {
  ACCESS_EVENT_RESULT_LABELS,
  ACCESS_EVENT_RESULTS,
  ACCESS_METHOD_LABELS,
  type AccessEvent,
  type AccessEventResult,
  type AccessPoint,
} from '@excellence/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DoorOpenIcon, ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton, Spinner } from '@/components/ui/feedback';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { formatDateTime } from '@/lib/format';
import { errorMessage, useApi } from '@/lib/services';
import { useCan } from '../access/access';
import { GatePageHeader, GateUnitBody } from './gate-unit';
import { isOutOfScope, useAccessPoints, useGateUnit } from './use-gate-unit';
import { accessEventsQueryKey } from './query-keys';

const PAGE = 50;

/** Acessos do condomínio (ADR 0026): abertura remota e o histórico, atualizado sozinho. */
export function AccessPage() {
  const gate = useGateUnit();
  return (
    <div className="space-y-6">
      <GatePageHeader
        title="Acessos"
        description="Quem entrou, quem foi barrado e as aberturas pela portaria."
        gate={gate}
      />
      <GateUnitBody gate={gate}>
        {(unit) => (
          <div key={unit.id} className="space-y-6">
            <OpenGatePanel unitId={unit.id} />
            <AccessEventList unitId={unit.id} />
          </div>
        )}
      </GateUnitBody>
    </div>
  );
}

/** Botões de abrir cada porta ou portão (só para quem tem `gate:open`). */
export function OpenGatePanel({ unitId }: { unitId: string }) {
  const points = useAccessPoints(unitId);
  const canOpen = useCan('gate:open');
  const active = (points.data ?? []).filter((point) => point.enabled);
  if (points.isPending) return <Skeleton className="h-24 w-full" />;
  // Fora do escopo (morador, ADR 0031): os portões são da portaria; a tela mostra só os acessos.
  if (points.isError && isOutOfScope(points.error)) return null;
  if (points.isError) return <Alert variant="destructive">{errorMessage(points.error)}</Alert>;
  if (active.length === 0) {
    return (
      <Alert>
        Nenhum leitor cadastrado neste condomínio. Quem cuida dos equipamentos cadastra em Portaria
        › Equipamentos.
      </Alert>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Portas e portões</CardTitle>
        <CardDescription>
          {canOpen
            ? 'A abertura fica no histórico com o seu nome e a foto do momento.'
            : 'Situação dos leitores do condomínio.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {active.map((point) => (
          <OpenButton key={point.id} unitId={unitId} point={point} canOpen={canOpen} />
        ))}
      </CardContent>
    </Card>
  );
}

function OpenButton({
  unitId,
  point,
  canOpen,
}: {
  unitId: string;
  point: AccessPoint;
  canOpen: boolean;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const open = useMutation({
    mutationFn: () => api.gate.openAccessPoint(point.id),
    onSuccess: () => {
      toast.success(`${point.name} aberto.`);
      void queryClient.invalidateQueries({ queryKey: [...accessEventsQueryKey, unitId] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const ready = point.status.agentOnline && point.status.online;
  return (
    <div className="flex items-center gap-3 rounded-lg border p-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{point.name}</p>
        <p className="text-xs text-muted-foreground">
          {!point.status.agentOnline
            ? 'Agente desconectado'
            : point.status.online
              ? 'Leitor online'
              : 'Leitor sem resposta'}
        </p>
      </div>
      {canOpen ? (
        <Button
          onClick={() => {
            if (window.confirm(`Abrir ${point.name}?`)) open.mutate();
          }}
          disabled={!ready || open.isPending}
        >
          {open.isPending ? <Spinner /> : <DoorOpenIcon />}
          Abrir
        </Button>
      ) : null}
    </div>
  );
}

const RESULT_VARIANT: Record<AccessEventResult, 'soft' | 'destructive' | 'outline' | 'warning'> = {
  granted: 'soft',
  denied: 'destructive',
  info: 'outline',
  error: 'warning',
};

/** Histórico de acessos: a primeira página se atualiza a cada 5 s. */
export function AccessEventList({
  unitId,
  compact = false,
}: {
  unitId: string;
  compact?: boolean;
}) {
  const api = useApi();
  const points = useAccessPoints(unitId);
  const [result, setResult] = useState<AccessEventResult | ''>('');
  const [accessPointId, setAccessPointId] = useState('');
  const events = useInfiniteQuery({
    queryKey: [...accessEventsQueryKey, unitId, result, accessPointId],
    queryFn: ({ pageParam }) =>
      api.gate.events({
        unitId,
        limit: PAGE,
        ...(result ? { result } : {}),
        ...(accessPointId ? { accessPointId } : {}),
        ...(pageParam ? { before: pageParam } : {}),
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.length === PAGE ? (last.at(-1)?.occurredAt ?? null) : null),
    refetchInterval: 5_000,
  });
  const list = events.data?.pages.flat() ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-3">
        <div>
          <CardTitle>Histórico de acessos</CardTitle>
          <CardDescription>Atualiza sozinho a cada poucos segundos.</CardDescription>
        </div>
        {compact ? null : (
          <div className="flex flex-wrap gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="events-result">Resultado</Label>
              <Select
                id="events-result"
                value={result}
                onChange={(e) => setResult(e.target.value as AccessEventResult | '')}
              >
                <option value="">Todos</option>
                {ACCESS_EVENT_RESULTS.map((value) => (
                  <option key={value} value={value}>
                    {ACCESS_EVENT_RESULT_LABELS[value]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="events-point">Leitor</Label>
              <Select
                id="events-point"
                value={accessPointId}
                onChange={(e) => setAccessPointId(e.target.value)}
              >
                <option value="">Todos</option>
                {(points.data ?? []).map((point) => (
                  <option key={point.id} value={point.id}>
                    {point.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {events.isError ? <Alert variant="destructive">{errorMessage(events.error)}</Alert> : null}
        {events.isPending ? (
          <Skeleton className="h-48 w-full" />
        ) : list.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum acesso registrado ainda.
          </p>
        ) : (
          <ul className="divide-y">
            {list.map((event) => (
              <EventRow key={event.id} event={event} />
            ))}
          </ul>
        )}
        {events.hasNextPage && !compact ? (
          <Button
            variant="outline"
            className="w-full"
            onClick={() => void events.fetchNextPage()}
            disabled={events.isFetchingNextPage}
          >
            Carregar mais
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

function EventRow({ event }: { event: AccessEvent }) {
  const who = event.subject
    ? `${event.subject.name}${event.subject.detail ? ` · ${event.subject.detail}` : ''}`
    : event.openedBy
      ? `Aberto por ${event.openedBy.name}`
      : 'Não identificado';
  return (
    <li className="flex items-center gap-3 py-2.5 text-sm">
      {event.snapshotUrl ? (
        <a href={event.snapshotUrl} target="_blank" rel="noreferrer" className="shrink-0">
          <img
            src={event.snapshotUrl}
            alt={`Foto do acesso de ${who}`}
            className="size-12 rounded-md border object-cover"
            loading="lazy"
          />
        </a>
      ) : (
        <span className="flex size-12 shrink-0 items-center justify-center rounded-md border bg-muted">
          <ImageIcon className="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{who}</p>
        <p className="truncate text-xs text-muted-foreground">
          {formatDateTime(event.occurredAt)}
          {event.accessPoint ? ` · ${event.accessPoint.name}` : ''}
          {` · ${ACCESS_METHOD_LABELS[event.method]}`}
          {event.detail ? ` · ${event.detail}` : ''}
        </p>
      </div>
      <Badge variant={RESULT_VARIANT[event.result]}>
        {ACCESS_EVENT_RESULT_LABELS[event.result]}
      </Badge>
    </li>
  );
}
