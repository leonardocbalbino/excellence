import {
  type Resident,
  type ResidentAccountCreated,
  type ResidentAccountRole,
  RESIDENT_ACCOUNT_ROLE_LABELS,
  RESIDENT_ACCOUNT_ROLES,
} from '@excellence/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CopyIcon, KeyRoundIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { errorMessage, useApi } from '@/lib/services';
import { residentsQueryKey } from './query-keys';

const ROLE_HINTS: Record<ResidentAccountRole, string> = {
  resident: 'Convida visitantes, cadastra os veículos e vê os acessos da própria unidade.',
  syndic: 'Acompanha a portaria do condomínio inteiro: pessoas, visitantes, veículos e acessos.',
};

/**
 * Acesso ao sistema para quem mora (ADR 0031): morador ou síndico, com senha temporária
 * trocada no primeiro acesso. O login é o e-mail do cadastro.
 */
export function AccountCard({
  unitId,
  resident,
  onClose,
}: {
  unitId: string;
  resident: Resident;
  onClose: () => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [role, setRole] = useState<ResidentAccountRole>(resident.residence ? 'resident' : 'syndic');
  const [created, setCreated] = useState<ResidentAccountCreated | null>(null);
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: [...residentsQueryKey, unitId] });
  const create = useMutation({
    mutationFn: () => api.gate.createResidentAccount(resident.id, { role }),
    onSuccess: (result) => {
      setCreated(result);
      refresh();
    },
  });
  const disable = useMutation({
    mutationFn: () => api.gate.disableResidentAccount(resident.id),
    onSuccess: () => {
      toast.success(`Acesso de ${resident.name} desativado.`);
      refresh();
      onClose();
    },
  });
  const account = resident.account;
  const error = create.error ?? disable.error;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Acesso ao sistema · {resident.name}</CardTitle>
          <CardDescription>
            O login é o e-mail do cadastro{resident.email ? ` (${resident.email})` : ''}. A pessoa
            entra com uma senha temporária e troca no primeiro acesso.
          </CardDescription>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Fechar acesso ao sistema">
          <XIcon />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {created ? (
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
            <p>
              Login: <strong>{created.email}</strong>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span>Senha temporária:</span>
              <code className="rounded bg-background px-2 py-1 font-mono">
                {created.temporaryPassword}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(created.temporaryPassword)
                    .then(() => toast.success('Senha copiada.'))
                    .catch(() => toast.error('Não foi possível copiar.'));
                }}
              >
                <CopyIcon />
                Copiar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Envie à pessoa por um canal seguro. A senha aparece só agora.
            </p>
          </div>
        ) : account?.isActive ? (
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="soft">Acesso ativo</Badge>
            <span className="text-muted-foreground">{account.roles.join(', ')}</span>
            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              disabled={disable.isPending}
              onClick={() => {
                if (window.confirm(`Desativar o acesso de ${resident.name}?`)) disable.mutate();
              }}
            >
              Desativar acesso
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {account ? <Badge variant="outline">Acesso desativado</Badge> : null}
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Perfil">
              {RESIDENT_ACCOUNT_ROLES.map((value) => (
                <label
                  key={value}
                  className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${role === value ? 'border-primary bg-primary-soft/40' : ''}`}
                >
                  <input
                    type="radio"
                    name="account-role"
                    value={value}
                    checked={role === value}
                    onChange={() => setRole(value)}
                    className="mt-1"
                  />
                  <span>
                    <span className="font-semibold">{RESIDENT_ACCOUNT_ROLE_LABELS[value]}</span>
                    <span className="block text-xs text-muted-foreground">{ROLE_HINTS[value]}</span>
                  </span>
                </label>
              ))}
            </div>
            <Button onClick={() => create.mutate()} disabled={create.isPending || !resident.email}>
              <KeyRoundIcon />
              {account ? 'Reativar com senha nova' : 'Dar acesso'}
            </Button>
            {!resident.email ? (
              <p className="text-xs text-muted-foreground">
                Cadastre o e-mail da pessoa antes: ele será o login.
              </p>
            ) : null}
          </div>
        )}
        {error ? <Alert variant="destructive">{errorMessage(error)}</Alert> : null}
      </CardContent>
    </Card>
  );
}
