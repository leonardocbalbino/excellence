import type { PlatformCompany, PlatformCompanyInput } from '@excellence/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderApp } from '@/test/render-app';
import { API, authenticated, server, sessionHandlers, TEST_USER } from '@/test/server';

const OTHER = '01900000-0000-7000-8000-0000000000c2';

const home: PlatformCompany = {
  id: TEST_USER.companyId,
  name: 'Excellence',
  legalName: null,
  cnpj: null,
  users: 12,
  employees: 40,
  units: 5,
  createdAt: '2026-01-10T12:00:00.000Z',
};
const other: PlatformCompany = { ...home, id: OTHER, name: 'Condomínios Aurora', users: 2 };

const admin = { ...TEST_USER, platformAdmin: true, homeCompanyId: TEST_USER.companyId };

describe('Plataforma: empresas', () => {
  it('o super admin cria uma empresa e vê a senha temporária do administrador', async () => {
    let companies = [home];
    let sent: PlatformCompanyInput | undefined;
    server.use(
      http.post(`${API}/auth/refresh`, () => HttpResponse.json(authenticated(admin))),
      ...sessionHandlers(['company:manage']),
      http.get(`${API}/platform/companies`, () => HttpResponse.json(companies)),
      http.post(`${API}/platform/companies`, async ({ request }) => {
        sent = (await request.json()) as PlatformCompanyInput;
        companies = [home, other];
        return HttpResponse.json(
          { company: other, admin: { email: 'ana@aurora.com', temporaryPassword: 'Tmp-12345678' } },
          { status: 201 },
        );
      }),
    );

    renderApp('/plataforma/empresas');
    const user = userEvent.setup();
    expect(await screen.findByText('Sua empresa')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nova empresa' }));
    await user.type(screen.getByLabelText('Nome da empresa'), 'Condomínios Aurora');
    await user.type(screen.getByLabelText('Nome do administrador'), 'Ana Souza');
    await user.type(screen.getByLabelText('E-mail do administrador'), 'ana@aurora.com');
    await user.click(screen.getByRole('button', { name: 'Criar empresa' }));

    await waitFor(() =>
      expect(sent).toMatchObject({ name: 'Condomínios Aurora', adminEmail: 'ana@aurora.com' }),
    );
    expect(await screen.findByText('Tmp-12345678')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('quem não é super admin não vê a área', async () => {
    server.use(...sessionHandlers(['company:manage']));
    renderApp('/plataforma/empresas');
    expect(await screen.findByText(/só do super admin/)).toBeInTheDocument();
  });

  it('dentro de outra empresa aparece o aviso do modo suporte', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json(authenticated({ ...admin, companyId: OTHER })),
      ),
      ...sessionHandlers(['company:manage']),
      http.get(`${API}/platform/companies`, () => HttpResponse.json([home, other])),
    );
    renderApp('/plataforma/empresas');
    expect(await screen.findByText(/Modo suporte/)).toBeInTheDocument();
    expect(
      await screen.findByText('Condomínios Aurora', { selector: 'strong' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voltar para a minha empresa' })).toBeInTheDocument();
  });
});
