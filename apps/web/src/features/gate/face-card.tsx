import {
  FACE_LINK_TTL_HOURS,
  FACE_STATUS_LABELS,
  type FaceLink,
  type FaceLinkInput,
  type FaceStatus,
} from '@excellence/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CopyIcon, ImageIcon, MailIcon, Share2Icon, Trash2Icon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDateTime } from '@/lib/format';
import { errorMessage, useApi } from '@/lib/services';

/** Dono do rosto: pessoa do condomínio ou visitante (ADR 0028). */
export interface FaceSubject {
  type: 'resident' | 'visitor';
  id: string;
  name: string;
  email: string | null;
  faceStatus: FaceStatus;
  faceUpdatedAt: string | null;
}

/** Endereço completo do link: o da API, ou o deste site quando a API não sabe o próprio. */
function linkUrl(link: FaceLink): string {
  return link.url ?? `${window.location.origin}${link.path}`;
}

/**
 * Cadastro facial por link (ADR 0026). Gera o link de uso único e manda pelo botão de
 * compartilhar do celular (WhatsApp, SMS…) ou por e-mail. A selfie entra sem aprovação.
 */
export function FaceCard({
  subject,
  queryKey,
  onClose,
}: {
  subject: FaceSubject;
  /** Lista que mostra a situação do rosto (atualizada a cada mudança). */
  queryKey: readonly unknown[];
  onClose: () => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState(subject.email ?? '');
  const [link, setLink] = useState<FaceLink | null>(null);
  const visitor = subject.type === 'visitor';
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey });
  };
  const createLink = (input: FaceLinkInput) =>
    visitor ? api.gate.visitorFaceLink(subject.id, input) : api.gate.faceLink(subject.id, input);

  const share = useMutation({
    mutationFn: () => createLink({ channel: 'share' }),
    onSuccess: async (created) => {
      setLink(created);
      refresh();
      const url = linkUrl(created);
      const firstName = subject.name.split(' ')[0] ?? '';
      const text = visitor
        ? `Olá, ${firstName}! Para entrar no condomínio pelo leitor facial, envie a sua selfie por este link (vale até ${formatDateTime(created.expiresAt)}):`
        : `Olá, ${firstName}! Faça o seu cadastro facial do condomínio por este link (vale ${String(FACE_LINK_TTL_HOURS)} horas):`;
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Cadastro facial', text, url }).catch(() => undefined);
      } else {
        await copy(url);
      }
    },
  });
  const sendEmail = useMutation({
    mutationFn: () => createLink({ channel: 'email', email }),
    onSuccess: (created) => {
      setLink(created);
      refresh();
      if (created.emailSent) toast.success(`Link enviado para ${email}.`);
      else toast.error(created.emailError ?? 'O e-mail não foi enviado.');
    },
  });
  const photo = useMutation({
    mutationFn: () =>
      visitor ? api.gate.visitorFacePhoto(subject.id) : api.gate.facePhoto(subject.id),
    onSuccess: (download) => window.open(download.url, '_blank', 'noopener'),
  });
  const remove = useMutation({
    mutationFn: () =>
      visitor ? api.gate.removeVisitorFace(subject.id) : api.gate.removeFace(subject.id),
    onSuccess: () => {
      refresh();
      toast.success('Rosto apagado. Ele sai dos leitores na próxima sincronização.');
      onClose();
    },
  });
  const error = share.error ?? sendEmail.error ?? photo.error ?? remove.error;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Cadastro facial · {subject.name}</CardTitle>
          <CardDescription>
            {visitor
              ? 'O visitante abre o link no celular, aceita o termo e tira uma selfie. O rosto só vale durante a visita e é apagado depois.'
              : 'A pessoa abre o link no celular, aceita o termo e tira uma selfie. O rosto vai para os leitores do condomínio sem precisar de aprovação.'}
          </CardDescription>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Fechar cadastro facial">
          <XIcon />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={subject.faceStatus === 'active' ? 'soft' : 'outline'}>
            {FACE_STATUS_LABELS[subject.faceStatus]}
          </Badge>
          {subject.faceUpdatedAt ? (
            <span className="text-muted-foreground">
              Enviado em {formatDateTime(subject.faceUpdatedAt)}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <Button onClick={() => share.mutate()} disabled={share.isPending}>
            <Share2Icon />
            {subject.faceStatus === 'active' ? 'Novo link (trocar foto)' : 'Gerar e compartilhar'}
          </Button>
          <div className="grid min-w-56 flex-1 gap-1.5">
            <Label htmlFor="face-email">Ou por e-mail</Label>
            <div className="flex gap-2">
              <Input
                id="face-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@exemplo.com"
              />
              <Button
                variant="outline"
                onClick={() => sendEmail.mutate()}
                disabled={!email.trim() || sendEmail.isPending}
              >
                <MailIcon />
                Enviar
              </Button>
            </div>
          </div>
        </div>

        {link ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
            <span className="min-w-0 flex-1 truncate font-mono">{linkUrl(link)}</span>
            <Button variant="outline" size="sm" onClick={() => void copy(linkUrl(link))}>
              <CopyIcon />
              Copiar
            </Button>
            <span className="w-full text-xs text-muted-foreground">
              Vale até {formatDateTime(link.expiresAt)} e só pode ser usado uma vez. Gerar outro
              link invalida este.
            </span>
          </div>
        ) : null}

        {subject.faceStatus === 'active' ? (
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => photo.mutate()} disabled={photo.isPending}>
              <ImageIcon />
              Ver foto
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (window.confirm(`Apagar o rosto de ${subject.name}? Ele sai dos leitores.`)) {
                  remove.mutate();
                }
              }}
              disabled={remove.isPending}
            >
              <Trash2Icon />
              Apagar rosto
            </Button>
          </div>
        ) : null}

        {error ? <Alert variant="destructive">{errorMessage(error)}</Alert> : null}
      </CardContent>
    </Card>
  );
}

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Link copiado.');
  } catch {
    toast.error('Não foi possível copiar. Selecione o link e copie.');
  }
}
