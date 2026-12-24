import { zodResolver } from '@hookform/resolvers/zod';
import {
  ACCESS_DRIVER_LABELS,
  ACCESS_DRIVERS,
  type AccessPoint,
  type AccessPointInput,
  accessPointInputSchema,
  type GateAgent,
  type GateAgentToken,
} from '@excellence/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CopyIcon,
  KeyRoundIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  ServerIcon,
  Trash2Icon,
} from 'lucide-react';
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
import { applyFieldErrors } from '@/lib/form-errors';
import { emptyToNull } from '@/lib/form-values';
import { formatDateTime } from '@/lib/format';
import { errorMessage, useApi } from '@/lib/services';
import { CamerasCard } from './cameras-card';
import { GatePageHeader, GateUnitBody } from './gate-unit';
import { useGateUnit } from './use-gate-unit';
import { accessPointsQueryKey, gateAgentsQueryKey } from './query-keys';

/**
 * Equipamentos da portaria (ADR 0026): o agente local de cada condomínio e os leitores ligados
 * a ele. O agente roda num mini PC no condomínio e conecta para fora; o token fica no .env dele.
 */
export function EquipmentPage() {
  const gate = useGateUnit();
  return (
    <div className="space-y-6">
      <GatePageHeader
        title="Equipamentos"
        description="Agentes locais, leitores faciais e câmeras de cada condomínio."
        gate={gate}
      />
      <GateUnitBody gate={gate}>
        {(unit) => (
          <UnitEquipment
            key={unit.id}
            unitId={unit.id}
            camerasEnabled={unit.enabled.includes('cameras')}
          />
        )}
      </GateUnitBody>
    </div>
  );
}

function UnitEquipment({ unitId, camerasEnabled }: { unitId: string; camerasEnabled: boolean }) {
  const api = useApi();
  const agents = useQuery({
    queryKey: [...gateAgentsQueryKey, unitId],
    queryFn: () => api.gate.agents(unitId),
    refetchInterval: 15_000,
  });
  return (
    <div className="space-y-6">
      <AgentsCard unitId={unitId} agents={agents.data} loading={agents.isPending} />
      {agents.isError ? <Alert variant="destructive">{errorMessage(agents.error)}</Alert> : null}
      <AccessPointsCard unitId={unitId} agents={agents.data ?? []} />
      <CamerasCard unitId={unitId} enabled={camerasEnabled} />
    </div>
  );
}

function AgentsCard({
  unitId,
  agents,
  loading,
}: {
  unitId: string;
  agents: GateAgent[] | undefined;
  loading: boolean;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [token, setToken] = useState<GateAgentToken | null>(null);
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: [...gateAgentsQueryKey, unitId] });
  const create = useMutation({
    mutationFn: () => api.gate.createAgent(unitId, { name }),
    onSuccess: (created) => {
      setName('');
      setToken(created);
      refresh();
    },
  });
  const rotate = useMutation({
    mutationFn: (id: string) => api.gate.rotateAgentToken(id),
    onSuccess: (created) => {
      setToken(created);
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.gate.removeAgent(id),
    onSuccess: refresh,
  });
  const error = create.error ?? rotate.error ?? remove.error;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Agentes</CardTitle>
        <CardDescription>
          Programa que roda num mini PC no condomínio, na rede dos leitores. Ele grava as pessoas
          nos leitores e continua funcionando sem internet.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <div className="grid min-w-56 flex-1 gap-1.5">
            <Label htmlFor="agent-name">Novo agente</Label>
            <Input
              id="agent-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mini PC da guarita"
            />
          </div>
          <Button type="submit" disabled={name.trim().length < 2 || create.isPending}>
            <PlusIcon />
            Cadastrar
          </Button>
        </form>

        {token ? <TokenBox token={token} onClose={() => setToken(null)} /> : null}
        {error ? <Alert variant="destructive">{errorMessage(error)}</Alert> : null}

        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : agents?.length ? (
          <ul className="divide-y">
            {agents.map((agent) => (
              <li key={agent.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <ServerIcon className="size-5 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-48 flex-1">
                  <p className="font-semibold">{agent.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {agent.hostname ? `${agent.hostname} · ` : ''}
                    {agent.version ? `versão ${agent.version} · ` : ''}
                    {agent.lastSeenAt
                      ? `visto em ${formatDateTime(agent.lastSeenAt)}`
                      : 'nunca conectou'}
                    {` · ${String(agent.accessPoints)} leitor(es)`}
                  </p>
                </div>
                <Badge variant={agent.online ? 'soft' : 'outline'}>
                  {agent.online ? 'Conectado' : 'Desconectado'}
                </Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (window.confirm('Gerar um token novo? O agente atual desconecta.')) {
                      rotate.mutate(agent.id);
                    }
                  }}
                  aria-label={`Novo token de ${agent.name}`}
                >
                  <KeyRoundIcon />
                </Button>
                {agent.accessPoints === 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => remove.mutate(agent.id)}
                    aria-label={`Excluir ${agent.name}`}
                  >
                    <Trash2Icon />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhum agente cadastrado.</p>
        )}
      </CardContent>
    </Card>
  );
}

function TokenBox({ token, onClose }: { token: GateAgentToken; onClose: () => void }) {
  const env = `CLOUD_URL=${window.location.origin}\nAGENT_TOKEN=${token.token}`;
  return (
    <div className="space-y-2 rounded-lg border border-primary/40 bg-primary-soft/40 p-3 text-sm">
      <p className="font-semibold">Token de {token.agent.name}</p>
      <p className="text-muted-foreground">
        Copie agora: ele não aparece de novo. Coloque no arquivo .env do agente (veja
        apps/agent/README.md).
      </p>
      <pre className="overflow-x-auto rounded bg-background p-2 font-mono text-xs">{env}</pre>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void navigator.clipboard
              .writeText(env)
              .then(() => toast.success('Copiado.'))
              .catch(() => toast.error('Não foi possível copiar.'));
          }}
        >
          <CopyIcon />
          Copiar
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Já copiei
        </Button>
      </div>
    </div>
  );
}

function AccessPointsCard({ unitId, agents }: { unitId: string; agents: GateAgent[] }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AccessPoint | 'new' | null>(null);
  const points = useQuery({
    queryKey: [...accessPointsQueryKey, unitId],
    queryFn: () => api.gate.accessPoints(unitId),
    refetchInterval: 15_000,
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: [...accessPointsQueryKey, unitId] });
  const resync = useMutation({
    mutationFn: (id: string) => api.gate.resyncAccessPoint(id),
    onSuccess: () => {
      toast.success('O agente está regravando as pessoas no leitor.');
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.gate.removeAccessPoint(id),
    onSuccess: refresh,
  });
  const error = points.error ?? resync.error ?? remove.error;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Leitores</CardTitle>
          <CardDescription>
            Leitores faciais e controladoras na rede do condomínio, ligados a um agente.
          </CardDescription>
        </div>
        {!editing ? (
          <Button onClick={() => setEditing('new')} disabled={agents.length === 0}>
            <PlusIcon />
            Novo leitor
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {agents.length === 0 ? (
          <p className="text-sm text-muted-foreground">Cadastre um agente antes dos leitores.</p>
        ) : null}
        {editing ? (
          <AccessPointForm
            key={editing === 'new' ? 'new' : editing.id}
            unitId={unitId}
            agents={agents}
            point={editing === 'new' ? undefined : editing}
            onDone={() => {
              setEditing(null);
              refresh();
            }}
          />
        ) : null}
        {error ? <Alert variant="destructive">{errorMessage(error)}</Alert> : null}
        {points.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : points.data?.length ? (
          <ul className="divide-y">
            {points.data.map((point) => (
              <li key={point.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <div className="min-w-48 flex-1">
                  <p className="font-semibold">
                    {point.name}
                    {point.enabled ? null : (
                      <Badge variant="secondary" className="ml-2">
                        Desativado
                      </Badge>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {ACCESS_DRIVER_LABELS[point.driver]}
                    {point.host ? ` · ${point.host}:${String(point.port)}` : ''}
                    {` · porta ${String(point.door)} · agente ${point.agent.name}`}
                  </p>
                  {point.status.error ? (
                    <p className="text-xs text-destructive">{point.status.error}</p>
                  ) : null}
                </div>
                <StatusBadge point={point} />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => resync.mutate(point.id)}
                  disabled={!point.status.agentOnline || resync.isPending}
                  aria-label={`Regravar pessoas em ${point.name}`}
                >
                  <RefreshCwIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditing(point)}
                  aria-label={`Editar ${point.name}`}
                >
                  <PencilIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (window.confirm(`Excluir ${point.name}? O histórico de acessos fica.`)) {
                      remove.mutate(point.id);
                    }
                  }}
                  aria-label={`Excluir ${point.name}`}
                >
                  <Trash2Icon />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhum leitor cadastrado.</p>
        )}
      </CardContent>
    </Card>
  );
}

function StatusBadge({ point }: { point: AccessPoint }) {
  if (!point.status.agentOnline) return <Badge variant="outline">Agente desconectado</Badge>;
  if (!point.status.online) return <Badge variant="warning">Leitor sem resposta</Badge>;
  return (
    <Badge variant="soft">
      Online · {point.status.synced} gravada(s)
      {point.status.pending ? ` · ${String(point.status.pending)} pendente(s)` : ''}
    </Badge>
  );
}

function AccessPointForm({
  unitId,
  agents,
  point,
  onDone,
}: {
  unitId: string;
  agents: GateAgent[];
  point: AccessPoint | undefined;
  onDone: () => void;
}) {
  const api = useApi();
  const form = useForm<AccessPointInput>({
    resolver: zodResolver(accessPointInputSchema),
    defaultValues: {
      agentId: point?.agent.id ?? agents[0]?.id ?? '',
      name: point?.name ?? '',
      driver: point?.driver ?? 'intelbras',
      host: point?.host ?? null,
      port: point?.port ?? 80,
      username: point?.username ?? 'admin',
      password: '',
      door: point?.door ?? 1,
      enabled: point?.enabled ?? true,
    },
  });
  const errors = form.formState.errors;
  const driver = useWatch({ control: form.control, name: 'driver' });
  const enabled = useWatch({ control: form.control, name: 'enabled' });
  const save = useMutation({
    mutationFn: (values: AccessPointInput) =>
      point
        ? api.gate.updateAccessPoint(point.id, values)
        : api.gate.createAccessPoint(unitId, values),
    onSuccess: (saved) => {
      toast.success(point ? 'Leitor atualizado.' : `${saved.name} cadastrado.`);
      onDone();
    },
    onError: (error) => applyFieldErrors(error, form.setError),
  });
  const submit = form.handleSubmit((values) => save.mutate(values));

  return (
    <form
      className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2"
      onSubmit={(e) => void submit(e)}
      noValidate
    >
      <FormField label="Nome" error={errors.name?.message}>
        {(props) => <Input {...props} {...form.register('name')} placeholder="Portão social" />}
      </FormField>
      <FormField label="Agente" error={errors.agentId?.message}>
        {(props) => (
          <Select {...props} {...form.register('agentId')}>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <FormField label="Equipamento" error={errors.driver?.message}>
        {(props) => (
          <Select {...props} {...form.register('driver')}>
            {ACCESS_DRIVERS.map((value) => (
              <option key={value} value={value}>
                {ACCESS_DRIVER_LABELS[value]}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <FormField
        label="Porta do controlador"
        error={errors.door?.message}
        hint="1 = primeira porta ou relé."
      >
        {(props) => <Input {...props} type="number" min={1} max={8} {...form.register('door')} />}
      </FormField>
      {driver === 'intelbras' ? (
        <>
          <FormField label="IP do leitor" error={errors.host?.message}>
            {(props) => (
              <Input
                {...props}
                {...form.register('host', { setValueAs: emptyToNull })}
                placeholder="192.168.1.50"
              />
            )}
          </FormField>
          <FormField label="Porta HTTP" error={errors.port?.message}>
            {(props) => <Input {...props} type="number" {...form.register('port')} />}
          </FormField>
          <FormField label="Usuário do leitor" error={errors.username?.message}>
            {(props) => (
              <Input
                {...props}
                {...form.register('username', { setValueAs: emptyToNull })}
                autoComplete="off"
              />
            )}
          </FormField>
          <FormField
            label="Senha do leitor"
            error={errors.password?.message}
            {...(point?.hasPassword ? { hint: 'Deixe vazio para manter a senha gravada.' } : {})}
          >
            {(props) => (
              <Input
                {...props}
                type="password"
                {...form.register('password')}
                autoComplete="new-password"
              />
            )}
          </FormField>
        </>
      ) : null}
      <div className="flex items-center gap-2">
        <Checkbox
          id="point-enabled"
          checked={enabled ?? true}
          onCheckedChange={(checked) => form.setValue('enabled', checked === true)}
        />
        <Label htmlFor="point-enabled">Leitor ativo</Label>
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
          {point ? 'Salvar' : 'Cadastrar'}
        </Button>
      </div>
    </form>
  );
}
