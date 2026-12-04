import { type ApiClient, ApiError, ApiUnavailableError, createApiClient } from '@excellence/shared';
import Constants from 'expo-constants';
import { createContext, type ReactNode, useContext, useSyncExternalStore } from 'react';
import { MobileSession, type SessionState } from './session';

export interface Services {
  api: ApiClient;
  session: MobileSession;
}

/**
 * Endereço da API gravado no build (app.config.ts): o de produção no app oficial, ou o de
 * EXPO_PUBLIC_API_URL em desenvolvimento.
 */
export function apiUrl(): string {
  const url = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;
  if (!url) throw new Error('Endereço da API ausente no app.config.ts.');
  return url.replace(/\/$/, '');
}

/** Endereço do site (o da API sem o /api/v1), para abrir páginas como "esqueci minha senha". */
export function siteUrl(): string {
  return apiUrl().replace(/\/api\/v\d+$/, '');
}

/** Client HTTP e sessão ligados entre si: o client renova a sessão ao receber 401. */
export function createServices(): Services {
  const holder: { session?: MobileSession } = {};
  const api = createApiClient({
    baseUrl: apiUrl(),
    clientName: 'mobile',
    clientVersion: Constants.expoConfig?.version,
    getAccessToken: () => holder.session?.accessToken() ?? null,
    refreshSession: () => holder.session?.refresh() ?? Promise.resolve(false),
  });
  holder.session = new MobileSession({
    refresh: (refreshToken) => api.auth.refresh({ refreshToken, client: 'mobile' }),
    logout: (refreshToken) => api.auth.logout({ refreshToken, client: 'mobile' }),
  });
  return { api, session: holder.session };
}

const ServicesContext = createContext<Services | null>(null);

export function ServicesProvider({
  services,
  children,
}: {
  services: Services;
  children: ReactNode;
}) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices fora do ServicesProvider');
  return services;
}

export function useApi(): ApiClient {
  return useServices().api;
}

export function useSession(): SessionState {
  const { session } = useServices();
  return useSyncExternalStore(session.subscribe, session.getState);
}

/**
 * Falha que vale tentar de novo depois (vai para a fila offline): sem conexão ou servidor fora
 * do ar (5xx). Resposta fora do contrato e erros 4xx não melhoram tentando de novo.
 */
export function isRetryable(error: unknown): boolean {
  if (error instanceof ApiError) return error.status >= 500;
  if (error instanceof ApiUnavailableError) {
    return !error.message.startsWith('Resposta fora do contrato');
  }
  return error instanceof TypeError;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.problem.detail ?? error.problem.title;
  if (isRetryable(error)) return 'Sem conexão com o servidor.';
  return error instanceof Error ? error.message : 'Algo deu errado.';
}
