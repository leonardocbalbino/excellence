import type {
  AccessEvent,
  AccessPoint,
  GateAgent,
  GateUnit,
  PublicEnrollment,
  Resident,
} from '@excellence/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderApp } from '@/test/render-app';
import { API, server, sessionHandlers } from '@/test/server';

const UNIT_ID = '01900000-0000-7000-8000-000000000a01';
const AGENT_ID = '01900000-0000-7000-8000-000000000b01';
const POINT_ID = '01900000-0000-7000-8000-000000000c01';
const RESIDENT_ID = '01900000-0000-7000-8000-000000000d01';

const gateUnit: GateUnit = {
  id: UNIT_ID,
  name: 'Residencial Bela Vista',
  enabled: ['face'],
  residences: 1,
  residents: 1,
};

const agent: GateAgent = {
  id: AGENT_ID,
  unitId: UNIT_ID,
  name: 'Mini PC da guarita',
  online: true,
  version: '1.0.0',
  hostname: 'guarita',
  lastSeenAt: '2026-12-24T10:00:00.000Z',
  accessPoints: 1,
  createdAt: '2026-12-24T09:00:00.000Z',
};

const point: AccessPoint = {
  id: POINT_ID,
  unitId: UNIT_ID,
  agent: { id: AGENT_ID, name: agent.name },
  name: 'Portão social',
  driver: 'intelbras',
  host: '192.168.1.50',
  port: 80,
  username: 'admin',
  hasPassword: true,
  door: 1,
  enabled: true,
  status: {
    agentOnline: true,
    online: true,
    synced: 12,
    pending: 0,
    error: null,
    lastSyncAt: null,
  },
};

const resident: Resident = {
  id: RESIDENT_ID,
  unit: { id: UNIT_ID, name: gateUnit.name },
  residence: { id: '01900000-0000-7000-8000-000000000e01', label: 'Bloco A · 101' },
  name: 'Maria Souza',
  kind: 'owner',
  document: null,
  phone: null,
  email: 'maria@example.com',
  birthDate: null,
  notes: null,
  isActive: true,
  faceStatus: 'none',
  faceUpdatedAt: null,
  account: null,
  createdAt: '2026-12-24T09:00:00.000Z',
};

const opened: AccessEvent = {
  id: '01900000-0000-7000-8000-000000000f01',
  unit: { id: UNIT_ID, name: gateUnit.name },
  accessPoint: { id: POINT_ID, name: point.name },
  subject: null,
  result: 'granted',
  method: 'remote',
  detail: null,
  openedBy: { id: '01900000-0000-7000-8000-000000000001', name: 'Ana Porteira' },
  snapshotUrl: null,
  occurredAt: '2026-12-24T10:05:00.000Z',
};

describe('Portaria: facial e equipamentos', () => {
  it('o porteiro abre o portão e a abertura aparece no histórico', async () => {
    let events: AccessEvent[] = [];
    let openedId: string | undefined;
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    server.use(
      ...sessionHandlers(['gate:read', 'gate:open']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/access-points`, () => HttpResponse.json([point])),
      http.get(`${API}/access-events`, () => HttpResponse.json(events)),
      http.post(`${API}/access-points/:id/open`, ({ params }) => {
        openedId = String(params.id);
        events = [opened];
        return HttpResponse.json(opened, { status: 201 });
      }),
    );

    renderApp('/portaria/acessos');
    const user = userEvent.setup();
    expect(await screen.findByText('Nenhum acesso registrado ainda.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Abrir' }));
    await waitFor(() => expect(openedId).toBe(POINT_ID));
    expect(await screen.findByText('Aberto por Ana Porteira')).toBeInTheDocument();
  });

  it('quem só acompanha vê os leitores, mas não tem o botão de abrir', async () => {
    server.use(
      ...sessionHandlers(['gate:read']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/access-points`, () => HttpResponse.json([point])),
      http.get(`${API}/access-events`, () => HttpResponse.json([])),
    );

    renderApp('/portaria/acessos');
    expect(await screen.findByText('Leitor online')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir' })).not.toBeInTheDocument();
  });

  it('cadastrar um agente mostra o token uma única vez', async () => {
    let created: unknown;
    server.use(
      ...sessionHandlers(['gate_devices:manage', 'gate:read']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/gate-agents`, () => HttpResponse.json([])),
      http.get(`${API}/units/:id/access-points`, () => HttpResponse.json([])),
      http.post(`${API}/units/:id/gate-agents`, async ({ request }) => {
        created = await request.json();
        return HttpResponse.json(
          {
            agent: { ...agent, accessPoints: 0 },
            token: `agt_${AGENT_ID}.segredo-de-teste-123456`,
          },
          { status: 201 },
        );
      }),
    );

    renderApp('/portaria/equipamentos');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Novo agente'), 'Mini PC da guarita');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    await waitFor(() => expect(created).toEqual({ name: 'Mini PC da guarita' }));
    expect(await screen.findByText(/AGENT_TOKEN=agt_/)).toBeInTheDocument();
  });

  it('gera o link do cadastro facial da pessoa', async () => {
    let body: unknown;
    server.use(
      ...sessionHandlers(['residents:read', 'residents:manage']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/residences`, () => HttpResponse.json([])),
      http.get(`${API}/residents`, () => HttpResponse.json([resident])),
      http.post(`${API}/residents/:id/face-link`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          {
            path: '/f/codigo-de-teste-abcdefghijkl',
            url: null,
            expiresAt: '2026-12-26T10:00:00.000Z',
            emailSent: false,
            emailError: null,
          },
          { status: 201 },
        );
      }),
    );

    renderApp('/portaria/moradores');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cadastro facial de Maria Souza' }));
    await user.click(screen.getByRole('button', { name: 'Gerar e compartilhar' }));
    await waitFor(() => expect(body).toEqual({ channel: 'share', email: null }));
    expect(await screen.findByText(/\/f\/codigo-de-teste-abcdefghijkl$/)).toBeInTheDocument();
  });

  it('a página pública mostra o condomínio e o termo', async () => {
    const info: PublicEnrollment = {
      purpose: 'face',
      companyName: 'Excellence',
      unitName: 'Residencial Bela Vista',
      residenceLabel: 'Bloco A · 101',
      firstName: 'Maria',
      expiresAt: '2026-12-26T10:00:00.000Z',
      visit: null,
      consentVersion: '2026-12-24',
      consentText: ['Autorizo o uso da foto do meu rosto.'],
    };
    server.use(http.get(`${API}/public/enrollment/:code`, () => HttpResponse.json(info)));

    renderApp('/f/codigo-de-teste-abcdefghijkl');
    expect(await screen.findByText(/Olá, Maria!/)).toBeInTheDocument();
    expect(screen.getByText('Autorizo o uso da foto do meu rosto.')).toBeInTheDocument();
    // A selfie só libera depois do aceite.
    expect(screen.getByRole('button', { name: 'Tirar a selfie' })).toBeDisabled();
    await userEvent.setup().click(screen.getByLabelText(/Li e autorizo/));
    expect(screen.getByRole('button', { name: 'Tirar a selfie' })).toBeEnabled();
  });

  it('link usado ou vencido avisa para pedir outro', async () => {
    server.use(
      http.get(`${API}/public/enrollment/:code`, () =>
        HttpResponse.json(
          {
            type: 'urn:excellence:problem:enrollment-link-invalid',
            title: 'Gone',
            status: 410,
            detail: 'Este link não vale mais.',
          },
          { status: 410, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    renderApp('/f/codigo-de-teste-abcdefghijkl');
    expect(await screen.findByText('Link indisponível')).toBeInTheDocument();
    expect(screen.getByText(/Peça um link novo/)).toBeInTheDocument();
  });
});
