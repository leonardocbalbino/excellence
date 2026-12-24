import { zodResolver } from '@hookform/resolvers/zod';
import {
  type PlatformCompanyCreated,
  type PlatformCompanyInput,
  platformCompanyInputSchema,
} from '@excellence/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2Icon, CopyIcon, LogInIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { applyFieldErrors } from '@/lib/form-errors';
import { emptyToNull } from '@/lib/form-values';
import { formatDate } from '@/lib/format';
import { errorMessage, useApi, useSession } from '@/lib/services';
import { platformCompaniesQueryKey } from './query-keys';
import { useSwitchCompany } from './use-switch-company';

/**
 * Empresas da plataforma (ADR 0030): o super admin vê todas as empresas clientes, cria uma
 * nova com o primeiro administrador e entra numa empresa para dar suporte.
 */
export function CompaniesPage() {
  const session = useSession();
  const user = session.status === 'authenticated' ? session.user : null;
  if (!user?.platformAdmin) {
    return <Alert>Esta área é só do super admin da plataforma.</Alert>;
  }
  return <Companies currentCompanyId={user.companyId} homeCompanyId={user.homeCompanyId} />;
}

function Companies({
  currentCompanyId,
  homeCompanyId,
}: {
  currentCompanyId: string;
  homeCompanyId: string | undefined;
}) {
  const api = useApi();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<PlatformCompanyCreated | null>(null);
  const companies = useQuery({
    queryKey: platformCompaniesQueryKey,
    queryFn: () => api.platform.companies(),
  });
  const enter = useSwitchCompany();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">Plataforma</p>
          <h1 className="text-2xl font-bold">Empresas</h1>
          <p className="text-muted-foreground">
            Todas as empresas clientes. Entrar numa empresa abre o sistema dela para suporte; tudo
            fica na auditoria.
          </p>
        </div>
        {!creating ? (
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            Nova empresa
          </Button>
        ) : null}
      </div>

      {creating ? (
        <CompanyForm
          onDone={(result) => {
            setCreating(false);
            if (result) setCreated(result);
          }}
        />
      ) : null}
      {created ? <CreatedCard created={created} onClose={() => setCreated(null)} /> : null}
      {enter.isError ? <Alert variant="destructive">{errorMessage(enter.error)}</Alert> : null}

      <Card>
        <CardContent className="pt-6">
          {companies.isError ? (
            <Alert variant="destructive">{errorMessage(companies.error)}</Alert>
          ) : companies.isPending ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead className="text-right">Usuários</TableHead>
                  <TableHead className="text-right">Funcionários</TableHead>
                  <TableHead className="text-right">Postos</TableHead>
                  <TableHead>Desde</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companies.data.map((company) => (
                  <TableRow key={company.id}>
                    <TableCell>
                      <p className="font-medium">
                        {company.name}
                        {company.id === homeCompanyId ? (
                          <Badge variant="outline" className="ml-2">
                            Sua empresa
                          </Badge>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {company.legalName ?? ''}
                        {company.cnpj ? ` · CNPJ ${company.cnpj}` : ''}
                      </p>
                    </TableCell>
                    <TableCell className="text-right">{company.users}</TableCell>
                    <TableCell className="text-right">{company.employees}</TableCell>
                    <TableCell className="text-right">{company.units}</TableCell>
                    <TableCell>{formatDate(company.createdAt.slice(0, 10))}</TableCell>
                    <TableCell className="text-right">
                      {company.id === currentCompanyId ? (
                        <Badge variant="soft">Você está aqui</Badge>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={enter.isPending}
                          onClick={() => enter.mutate(company.id)}
                        >
                          <LogInIcon />
                          Entrar
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function CompanyForm({ onDone }: { onDone: (created: PlatformCompanyCreated | null) => void }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const form = useForm<PlatformCompanyInput>({
    resolver: zodResolver(platformCompanyInputSchema),
    defaultValues: { name: '', legalName: null, cnpj: null, adminName: '', adminEmail: '' },
  });
  const errors = form.formState.errors;
  const save = useMutation({
    mutationFn: (values: PlatformCompanyInput) => api.platform.createCompany(values),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: platformCompaniesQueryKey });
      toast.success(`${result.company.name} criada.`);
      onDone(result);
    },
    onError: (error) => applyFieldErrors(error, form.setError),
  });
  const submit = form.handleSubmit((values) => save.mutate(values));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nova empresa</CardTitle>
        <CardDescription>
          Cria a empresa com os perfis padrão e o primeiro administrador, que entra com uma senha
          temporária e troca no primeiro acesso.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => void submit(e)} noValidate>
          <FormField label="Nome da empresa" error={errors.name?.message}>
            {(props) => <Input {...props} {...form.register('name')} autoComplete="off" />}
          </FormField>
          <FormField label="Razão social (opcional)" error={errors.legalName?.message}>
            {(props) => (
              <Input {...props} {...form.register('legalName', { setValueAs: emptyToNull })} />
            )}
          </FormField>
          <FormField label="CNPJ (opcional)" error={errors.cnpj?.message}>
            {(props) => (
              <Input {...props} {...form.register('cnpj', { setValueAs: emptyToNull })} />
            )}
          </FormField>
          <div className="hidden sm:block" />
          <FormField label="Nome do administrador" error={errors.adminName?.message}>
            {(props) => <Input {...props} {...form.register('adminName')} autoComplete="off" />}
          </FormField>
          <FormField label="E-mail do administrador" error={errors.adminEmail?.message}>
            {(props) => (
              <Input {...props} type="email" {...form.register('adminEmail')} autoComplete="off" />
            )}
          </FormField>
          {save.isError ? (
            <Alert variant="destructive" className="sm:col-span-2">
              {errorMessage(save.error)}
            </Alert>
          ) : null}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onDone(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Criar empresa
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function CreatedCard({
  created,
  onClose,
}: {
  created: PlatformCompanyCreated;
  onClose: () => void;
}) {
  return (
    <Card className="border-primary">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Building2Icon className="size-5 text-primary" aria-hidden="true" />
          {created.company.name} criada
        </CardTitle>
        <CardDescription>
          Envie o acesso ao administrador. A senha temporária aparece só agora.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p>
          Login: <strong>{created.admin.email}</strong>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span>Senha temporária:</span>
          <code className="rounded bg-muted px-2 py-1 font-mono">
            {created.admin.temporaryPassword}
          </code>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void navigator.clipboard
                .writeText(created.admin.temporaryPassword)
                .then(() => toast.success('Senha copiada.'))
                .catch(() => toast.error('Não foi possível copiar.'));
            }}
          >
            <CopyIcon />
            Copiar
          </Button>
        </div>
        <Button variant="outline" onClick={onClose}>
          Fechar
        </Button>
      </CardContent>
    </Card>
  );
}
