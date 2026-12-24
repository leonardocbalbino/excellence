import {
  GATE_FEATURE_DESCRIPTIONS,
  GATE_FEATURE_LABELS,
  GATE_FEATURES,
  type GateFeature,
} from '@excellence/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/feedback';
import { Label } from '@/components/ui/label';
import { errorMessage, useApi } from '@/lib/services';
import { useCan } from '../access/access';
import { gateFeaturesQueryKey, gateUnitsQueryKey } from './query-keys';

/**
 * Aba Portaria da pasta do posto (ADR 0025): as funções da portaria ligadas neste
 * condomínio. Só quem tem `gate_features:manage` muda; os demais só veem.
 */
export function UnitGateTab({ unitId }: { unitId: string }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const canManage = useCan('gate_features:manage');
  const canSeeResidents = useCan('residents:read');
  const features = useQuery({
    queryKey: [...gateFeaturesQueryKey, unitId],
    queryFn: () => api.gate.features(unitId),
  });
  // Começa no que está salvo; ao salvar, a lista nova passa a ser a referência.
  const [draft, setDraft] = useState<GateFeature[] | null>(null);
  const saved = features.data?.enabled ?? [];
  const selected = draft ?? saved;
  const setSelected = (update: (current: GateFeature[]) => GateFeature[]) =>
    setDraft(update(selected));
  const save = useMutation({
    mutationFn: () => api.gate.setFeatures(unitId, { enabled: selected }),
    onSuccess: (data) => {
      queryClient.setQueryData([...gateFeaturesQueryKey, unitId], data);
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: gateUnitsQueryKey });
      toast.success('Funções da portaria salvas.');
    },
  });
  const changed =
    selected.length !== saved.length || selected.some((feature) => !saved.includes(feature));
  const anyOn = saved.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Funções da portaria neste condomínio</CardTitle>
          <CardDescription>
            Desligada, a função some do menu e do app de quem trabalha aqui.
            {canManage ? '' : ' Só o administrador liga ou desliga.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {features.isError ? (
            <Alert variant="destructive">{errorMessage(features.error)}</Alert>
          ) : null}
          {features.isPending ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <ul className="divide-y">
              {GATE_FEATURES.map((feature) => {
                const id = `gate-${feature}`;
                const on = selected.includes(feature);
                return (
                  <li key={feature} className="flex items-start gap-3 py-3">
                    <Checkbox
                      id={id}
                      checked={on}
                      disabled={!canManage}
                      onCheckedChange={(checked) =>
                        setSelected((current) =>
                          checked === true
                            ? [...current, feature]
                            : current.filter((f) => f !== feature),
                        )
                      }
                      className="mt-0.5"
                    />
                    <div className="grid gap-0.5">
                      <Label htmlFor={id} className="font-semibold">
                        {GATE_FEATURE_LABELS[feature]}
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        {GATE_FEATURE_DESCRIPTIONS[feature]}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {save.isError ? <Alert variant="destructive">{errorMessage(save.error)}</Alert> : null}
          {canManage ? (
            <div className="flex justify-end">
              <Button onClick={() => save.mutate()} disabled={!changed || save.isPending}>
                Salvar funções
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Quem opera a portaria</CardTitle>
          <CardDescription>
            O perfil <strong>Porteiro</strong> vale só para o condomínio onde a pessoa trabalha (o
            posto do cadastro de funcionário). Dê o perfil em Usuários; as permissões ficam em
            Perfis de acesso.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {anyOn && canSeeResidents ? (
            <Button asChild variant="outline">
              <Link to={`/portaria/moradores?posto=${unitId}`}>Moradores e unidades</Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost">
            <Link to="/acesso/perfis">Perfis de acesso</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
