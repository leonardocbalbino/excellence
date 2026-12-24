import { ApiError, ProblemType } from '@excellence/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CameraIcon, CheckCircle2Icon, RotateCcwIcon, ScanFaceIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { BrandLogo } from '@/components/brand';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton, Spinner } from '@/components/ui/feedback';
import { Label } from '@/components/ui/label';
import { formatDateTime } from '@/lib/format';
import { errorMessage, useApi } from '@/lib/services';
import { prepareSelfie } from './selfie';

/**
 * Página pública do cadastro facial (ADR 0026), aberta pelo link enviado pela portaria. Sem
 * login: o código do link é a credencial. A pessoa aceita o termo e tira a selfie.
 */
export function FaceEnrollmentPage() {
  const { code = '' } = useParams();
  const api = useApi();
  const fileInput = useRef<HTMLInputElement>(null);
  const [consent, setConsent] = useState(false);
  const [selfie, setSelfie] = useState<{ blob: Blob; url: string } | null>(null);
  const previewUrl = useRef<string | null>(null);
  const [prepareError, setPrepareError] = useState<string | null>(null);
  const info = useQuery({
    queryKey: ['public-enrollment', code],
    queryFn: () => api.enrollment.get(code),
    retry: false,
  });

  // Libera a prévia ao sair da página.
  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );

  const send = useMutation({
    mutationFn: async (blob: Blob) => {
      const ticket = await api.enrollment.faceUpload(code, {
        contentType: 'image/jpeg',
        sizeBytes: blob.size,
      });
      const form = new FormData();
      for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value);
      form.append('file', blob, 'selfie.jpg');
      const response = await fetch(ticket.url, { method: 'POST', body: form });
      if (!response.ok) throw new Error('Não foi possível enviar a foto. Tente de novo.');
      await api.enrollment.submitFace(code, { fileId: ticket.fileId, consent: true });
    },
  });

  const choose = async (file: File | undefined) => {
    setPrepareError(null);
    if (!file) return;
    try {
      const blob = await prepareSelfie(file);
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = URL.createObjectURL(blob);
      setSelfie({ blob, url: previewUrl.current });
      send.reset();
    } catch (error) {
      setPrepareError(error instanceof Error ? error.message : 'Não foi possível abrir a foto.');
    }
  };

  const invalid =
    info.error instanceof ApiError &&
    (info.error.problem.type === ProblemType.EnrollmentLinkInvalid ||
      info.error.problem.status === 404);

  return (
    <div className="min-h-svh bg-background">
      <header className="flex items-center justify-center rounded-b-3xl bg-sidebar px-6 py-6">
        <BrandLogo className="h-14 w-auto" />
      </header>
      <main className="mx-auto w-full max-w-md space-y-6 px-5 py-8">
        {info.isPending ? <Skeleton className="h-72 w-full" /> : null}

        {info.isError ? (
          <div className="space-y-3 text-center">
            <ScanFaceIcon className="mx-auto size-12 text-muted-foreground" aria-hidden="true" />
            <h1 className="text-2xl font-bold">Link indisponível</h1>
            <p className="text-muted-foreground">
              {invalid
                ? 'Este link já foi usado, venceu ou foi trocado por outro. Peça um link novo à portaria do condomínio.'
                : errorMessage(info.error)}
            </p>
          </div>
        ) : null}

        {send.isSuccess ? (
          <div className="space-y-3 text-center">
            <CheckCircle2Icon className="mx-auto size-14 text-primary" aria-hidden="true" />
            <h1 className="text-2xl font-bold">Cadastro enviado!</h1>
            <p className="text-muted-foreground">
              O seu rosto vai para os leitores do condomínio em alguns minutos. Você já pode fechar
              esta página.
            </p>
          </div>
        ) : null}

        {info.data && !send.isSuccess ? (
          <>
            <div>
              <p className="text-sm text-muted-foreground">{info.data.companyName}</p>
              <h1 className="text-2xl font-bold">Cadastro facial</h1>
              <p className="mt-1 text-muted-foreground">
                Olá, {info.data.firstName}! O condomínio <strong>{info.data.unitName}</strong>
                {info.data.residenceLabel ? ` (unidade ${info.data.residenceLabel})` : ''} pediu o
                cadastro do seu rosto para liberar a sua entrada.
              </p>
              {info.data.visit ? (
                <p className="mt-2 rounded-lg bg-muted/60 p-3 text-sm">
                  Sua visita: de <strong>{formatDateTime(info.data.visit.validFrom)}</strong> até{' '}
                  <strong>{formatDateTime(info.data.visit.validUntil)}</strong>. O rosto só libera a
                  entrada nesse período e é apagado depois.
                </p>
              ) : null}
            </div>

            <section className="space-y-3 rounded-xl border p-4 text-sm">
              <h2 className="font-semibold">Termo de uso da sua foto</h2>
              {info.data.consentText.map((paragraph) => (
                <p key={paragraph} className="text-muted-foreground">
                  {paragraph}
                </p>
              ))}
              <div className="flex items-start gap-2 pt-1">
                <Checkbox
                  id="face-consent"
                  checked={consent}
                  onCheckedChange={(checked) => setConsent(checked === true)}
                />
                <Label htmlFor="face-consent" className="leading-snug">
                  Li e autorizo o uso da minha foto para a entrada no condomínio.
                </Label>
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="font-semibold">Como tirar a selfie</h2>
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                <li>De frente, com o rosto inteiro aparecendo.</li>
                <li>Em lugar claro, sem luz forte atrás de você.</li>
                <li>Sem boné, óculos escuros ou máscara.</li>
              </ul>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={(e) => {
                  void choose(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {selfie ? (
                <img
                  src={selfie.url}
                  alt="Sua selfie"
                  className="mx-auto aspect-[3/4] w-56 rounded-2xl border object-cover"
                />
              ) : null}
              <Button
                type="button"
                variant={selfie ? 'outline' : 'default'}
                className="w-full"
                disabled={!consent || send.isPending}
                onClick={() => fileInput.current?.click()}
              >
                {selfie ? <RotateCcwIcon /> : <CameraIcon />}
                {selfie ? 'Tirar outra' : 'Tirar a selfie'}
              </Button>
              {!consent ? (
                <p className="text-center text-xs text-muted-foreground">
                  Aceite o termo para tirar a selfie.
                </p>
              ) : null}
            </section>

            {prepareError ? <Alert variant="destructive">{prepareError}</Alert> : null}
            {send.isError ? <Alert variant="destructive">{errorMessage(send.error)}</Alert> : null}

            {selfie ? (
              <Button
                type="button"
                className="w-full"
                size="lg"
                disabled={!consent || send.isPending}
                onClick={() => send.mutate(selfie.blob)}
              >
                {send.isPending ? <Spinner /> : null}
                Enviar cadastro
              </Button>
            ) : null}
          </>
        ) : null}
      </main>
    </div>
  );
}
