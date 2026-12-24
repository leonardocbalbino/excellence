import { useQuery } from '@tanstack/react-query';
import { LifeBuoyIcon } from 'lucide-react';
import { platformCompaniesQueryKey } from '@/features/platform/query-keys';
import { useSwitchCompany } from '@/features/platform/use-switch-company';
import { Button } from '@/components/ui/button';
import { useApi, useSession } from '@/lib/services';

/**
 * Aviso fixo do modo suporte (ADR 0030): o super admin está dentro de outra empresa. Tudo o
 * que ele fizer fica na auditoria dela com o nome dele.
 */
export function SupportBanner() {
  const api = useApi();
  const session = useSession();
  const user = session.status === 'authenticated' ? session.user : null;
  const visiting =
    !!user?.platformAdmin && !!user.homeCompanyId && user.companyId !== user.homeCompanyId;
  const companies = useQuery({
    queryKey: platformCompaniesQueryKey,
    queryFn: () => api.platform.companies(),
    enabled: visiting,
  });
  const back = useSwitchCompany();
  if (!visiting || !user.homeCompanyId) return null;
  const homeCompanyId = user.homeCompanyId;
  const name = companies.data?.find((c) => c.id === user.companyId)?.name ?? 'outra empresa';
  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-warning bg-warning-soft px-4 py-3 text-sm text-warning print:hidden"
    >
      <LifeBuoyIcon className="size-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        Modo suporte: você está dentro de <strong>{name}</strong>. O que fizer aqui fica na
        auditoria da empresa.
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={back.isPending}
        onClick={() => back.mutate(homeCompanyId)}
      >
        Voltar para a minha empresa
      </Button>
    </div>
  );
}
