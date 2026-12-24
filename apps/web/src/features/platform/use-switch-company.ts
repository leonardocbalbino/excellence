import { useMutation } from '@tanstack/react-query';
import { useApi, useServices } from '@/lib/services';

/**
 * Super admin: troca a sessão para outra empresa (ou volta para a sua). Recarrega o site
 * para nenhum dado da empresa anterior ficar em memória.
 */
export function useSwitchCompany() {
  const api = useApi();
  const { session } = useServices();
  return useMutation({
    mutationFn: (companyId: string) => api.auth.switchCompany({ companyId }),
    onSuccess: (response) => {
      session.signIn(response);
      window.location.assign('/gestao');
    },
  });
}
