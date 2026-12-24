import { useQuery } from '@tanstack/react-query';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/feedback';
import { errorMessage, useApi } from '@/lib/services';
import { AccessEventList, OpenGatePanel } from './access-page';
import { CameraPlayer } from './camera-player';
import { GatePageHeader, GateUnitBody } from './gate-unit';
import { camerasQueryKey } from './query-keys';
import { useGateUnit } from './use-gate-unit';

/**
 * Portaria ao vivo (ADR 0027): câmeras, abertura de portões e os últimos acessos do
 * condomínio numa tela só. Cada portaria opera o próprio condomínio.
 */
export function LivePage() {
  const gate = useGateUnit();
  return (
    <div className="space-y-6">
      <GatePageHeader
        title="Portaria ao vivo"
        description="Câmeras, portões e acessos do condomínio."
        gate={gate}
      />
      <GateUnitBody gate={gate}>
        {(unit) => (
          <div key={unit.id} className="grid gap-6 2xl:grid-cols-[1fr_26rem]">
            <div className="space-y-6">
              {unit.enabled.includes('cameras') ? <CameraGrid unitId={unit.id} /> : null}
              <OpenGatePanel unitId={unit.id} />
            </div>
            <AccessEventList unitId={unit.id} compact />
          </div>
        )}
      </GateUnitBody>
    </div>
  );
}

function CameraGrid({ unitId }: { unitId: string }) {
  const api = useApi();
  const cameras = useQuery({
    queryKey: [...camerasQueryKey, unitId],
    queryFn: () => api.gate.cameras(unitId),
  });
  const enabled = (cameras.data ?? []).filter((camera) => camera.enabled);
  if (cameras.isPending) return <Skeleton className="aspect-video w-full" />;
  if (cameras.isError) return <Alert variant="destructive">{errorMessage(cameras.error)}</Alert>;
  if (enabled.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Câmeras</CardTitle>
          <CardDescription>
            Nenhuma câmera cadastrada. Quem cuida dos equipamentos cadastra em Portaria ›
            Equipamentos.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Câmeras</CardTitle>
        <CardDescription>O vídeo só carrega com a câmera na tela.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        {enabled.map((camera) => (
          <CameraPlayer key={camera.id} camera={camera} />
        ))}
      </CardContent>
    </Card>
  );
}
