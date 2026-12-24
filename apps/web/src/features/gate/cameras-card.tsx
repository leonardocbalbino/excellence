import { zodResolver } from '@hookform/resolvers/zod';
import {
  type Camera,
  CAMERA_MODE_LABELS,
  CAMERA_MODES,
  type CameraInput,
  cameraInputSchema,
} from '@excellence/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CopyIcon, KeyRoundIcon, PencilIcon, PlusIcon, Trash2Icon, VideoIcon } from 'lucide-react';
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
import { errorMessage, useApi } from '@/lib/services';
import { camerasQueryKey } from './query-keys';

/**
 * Câmeras do condomínio (ADR 0027). No modo push o DVR envia o vídeo para a nuvem (nenhuma
 * porta aberta no condomínio); a tela mostra o endereço e a chave para configurar no DVR.
 */
export function CamerasCard({ unitId, enabled }: { unitId: string; enabled: boolean }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Camera | 'new' | null>(null);
  const cameras = useQuery({
    queryKey: [...camerasQueryKey, unitId],
    queryFn: () => api.gate.cameras(unitId),
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: [...camerasQueryKey, unitId] });
  const rotate = useMutation({
    mutationFn: (id: string) => api.gate.rotateCameraKey(id),
    onSuccess: () => {
      toast.success('Chave nova gerada. Configure o DVR de novo.');
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.gate.removeCamera(id),
    onSuccess: refresh,
  });
  const error = cameras.error ?? rotate.error ?? remove.error;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Câmeras</CardTitle>
          <CardDescription>
            Câmeras do DVR para a Portaria ao vivo.
            {enabled ? '' : ' A função "Câmeras ao vivo" está desligada neste condomínio.'}
          </CardDescription>
        </div>
        {!editing ? (
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            Nova câmera
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {editing ? (
          <CameraForm
            key={editing === 'new' ? 'new' : editing.id}
            unitId={unitId}
            camera={editing === 'new' ? undefined : editing}
            onDone={() => {
              setEditing(null);
              refresh();
            }}
          />
        ) : null}
        {error ? <Alert variant="destructive">{errorMessage(error)}</Alert> : null}
        {cameras.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : cameras.data?.length ? (
          <ul className="divide-y">
            {cameras.data.map((camera) => (
              <li key={camera.id} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <VideoIcon className="size-5 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-48 flex-1">
                    <p className="font-semibold">
                      {camera.name}
                      {camera.enabled ? null : (
                        <Badge variant="secondary" className="ml-2">
                          Desativada
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {CAMERA_MODE_LABELS[camera.mode]}
                      {camera.sourceUrl ? ` · ${camera.sourceUrl}` : ''}
                    </p>
                  </div>
                  {camera.mode === 'push' ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (
                          window.confirm(
                            'Gerar chave nova? O DVR para de enviar até ser reconfigurado.',
                          )
                        ) {
                          rotate.mutate(camera.id);
                        }
                      }}
                      aria-label={`Nova chave de ${camera.name}`}
                    >
                      <KeyRoundIcon />
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(camera)}
                    aria-label={`Editar ${camera.name}`}
                  >
                    <PencilIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (window.confirm(`Excluir a câmera ${camera.name}?`))
                        remove.mutate(camera.id);
                    }}
                    aria-label={`Excluir ${camera.name}`}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
                {camera.publish ? <PublishInfo publish={camera.publish} /> : null}
                {camera.mode === 'push' && !camera.publish ? (
                  <p className="text-xs text-muted-foreground">
                    O endereço de envio aparece aqui quando o servidor de vídeo estiver configurado.
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma câmera cadastrada.</p>
        )}
      </CardContent>
    </Card>
  );
}

function PublishInfo({ publish }: { publish: NonNullable<Camera['publish']> }) {
  return (
    <div className="grid gap-1 rounded-lg bg-muted/50 p-3 font-mono text-xs">
      <span className="font-sans text-muted-foreground">
        No DVR (RTMP): servidor e chave, ou o endereço completo.
      </span>
      <CopyLine label="Servidor" value={publish.server} />
      <CopyLine label="Chave" value={publish.key} />
      <CopyLine label="Completo" value={publish.url} />
    </div>
  );
}

function CopyLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 font-sans text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate">{value}</span>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          void navigator.clipboard
            .writeText(value)
            .then(() => toast.success(`${label} copiado.`))
            .catch(() => toast.error('Não foi possível copiar.'));
        }}
        aria-label={`Copiar ${label.toLowerCase()}`}
      >
        <CopyIcon />
      </Button>
    </div>
  );
}

function CameraForm({
  unitId,
  camera,
  onDone,
}: {
  unitId: string;
  camera: Camera | undefined;
  onDone: () => void;
}) {
  const api = useApi();
  const form = useForm<CameraInput>({
    resolver: zodResolver(cameraInputSchema),
    defaultValues: {
      name: camera?.name ?? '',
      mode: camera?.mode ?? 'push',
      sourceUrl: '',
      rtspTransport: camera?.rtspTransport ?? 'tcp',
      onDemand: camera?.onDemand ?? true,
      enabled: camera?.enabled ?? true,
      position: camera?.position ?? 0,
    },
  });
  const errors = form.formState.errors;
  const mode = useWatch({ control: form.control, name: 'mode' });
  const enabled = useWatch({ control: form.control, name: 'enabled' });
  const onDemand = useWatch({ control: form.control, name: 'onDemand' });
  const save = useMutation({
    mutationFn: (values: CameraInput) =>
      camera ? api.gate.updateCamera(camera.id, values) : api.gate.createCamera(unitId, values),
    onSuccess: (saved) => {
      toast.success(camera ? 'Câmera atualizada.' : `${saved.name} cadastrada.`);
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
        {(props) => <Input {...props} {...form.register('name')} placeholder="Portaria" />}
      </FormField>
      <FormField label="Como o vídeo chega" error={errors.mode?.message}>
        {(props) => (
          <Select {...props} {...form.register('mode')}>
            {CAMERA_MODES.map((value) => (
              <option key={value} value={value}>
                {CAMERA_MODE_LABELS[value]}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      {mode === 'pull' ? (
        <>
          <div className="sm:col-span-2">
            <FormField
              label="Endereço RTSP do DVR"
              error={errors.sourceUrl?.message}
              {...(camera?.sourceUrl
                ? { hint: `Gravado: ${camera.sourceUrl}. Deixe vazio para manter.` }
                : {})}
            >
              {(props) => (
                <Input
                  {...props}
                  {...form.register('sourceUrl')}
                  placeholder="rtsp://usuario:senha@IP:554/cam/realmonitor?channel=1&subtype=1"
                  autoComplete="off"
                />
              )}
            </FormField>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="camera-on-demand"
              checked={onDemand ?? true}
              onCheckedChange={(checked) => form.setValue('onDemand', checked === true)}
            />
            <Label htmlFor="camera-on-demand">Só buscar quando alguém estiver assistindo</Label>
          </div>
        </>
      ) : null}
      <FormField label="Ordem na tela" error={errors.position?.message}>
        {(props) => <Input {...props} type="number" min={0} {...form.register('position')} />}
      </FormField>
      <div className="flex items-center gap-2">
        <Checkbox
          id="camera-enabled"
          checked={enabled ?? true}
          onCheckedChange={(checked) => form.setValue('enabled', checked === true)}
        />
        <Label htmlFor="camera-enabled">Câmera ativa</Label>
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
          {camera ? 'Salvar' : 'Cadastrar'}
        </Button>
      </div>
    </form>
  );
}
