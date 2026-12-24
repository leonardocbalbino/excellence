import type { GateUnit, Residence, Resident, Unit, UnitGateFeatures } from '@excellence/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderApp } from '@/test/render-app';
import { API, server, sessionHandlers } from '@/test/server';

const UNIT_ID = '01900000-0000-7000-8000-000000000a01';
const RESIDENCE_ID = '01900000-0000-7000-8000-000000000e01';

const unit: Unit = {
  id: UNIT_ID,
  name: 'Residencial Bela Vista',
  code: null,
  cnpj: null,
  street: null,
  number: null,
  complement: null,
  district: null,
  city: null,
  state: null,
  postalCode: null,
  latitude: null,
  longitude: null,
  geofenceRadiusMeters: null,
  timezone: null,
  occurrenceEmails: [],
  isActive: true,
};

const gateUnit: GateUnit = {
  id: UNIT_ID,
  name: 'Residencial Bela Vista',
  enabled: ['face'],
  residences: 1,
  residents: 0,
};

const residence: Residence = {
  id: RESIDENCE_ID,
  unitId: UNIT_ID,
  block: 'A',
  number: '101',
  label: 'Bloco A · 101',
  residents: 0,
};

describe('Portaria', () => {
  it('na pasta do posto, o administrador liga as funções da portaria', async () => {
    let features: UnitGateFeatures = { unitId: UNIT_ID, enabled: [] };
    let sent: unknown;
    server.use(
      ...sessionHandlers(['units:read', 'gate_features:manage', 'residents:read']),
      http.get(`${API}/units/:id`, () => HttpResponse.json(unit)),
      http.get(`${API}/units/:id/gate-features`, () => HttpResponse.json(features)),
      http.put(`${API}/units/:id/gate-features`, async ({ request }) => {
        sent = await request.json();
        features = { unitId: UNIT_ID, enabled: ['face', 'visitors'] };
        return HttpResponse.json(features);
      }),
    );

    renderApp(`/cadastros/postos/${UNIT_ID}?aba=portaria`);
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('Reconhecimento facial'));
    await user.click(screen.getByLabelText('Visitantes e convites'));
    await user.click(screen.getByRole('button', { name: 'Salvar funções' }));
    await waitFor(() => expect(sent).toEqual({ enabled: ['face', 'visitors'] }));
    // Com a portaria ligada, a aba leva aos moradores deste condomínio.
    const links = await screen.findAllByRole('link', { name: 'Moradores e unidades' });
    expect(links.map((a) => a.getAttribute('href'))).toContain(
      `/portaria/moradores?posto=${UNIT_ID}`,
    );
  });

  it('quem não administra vê as funções, mas não muda', async () => {
    server.use(
      ...sessionHandlers(['units:read', 'residents:read']),
      http.get(`${API}/units/:id`, () => HttpResponse.json(unit)),
      http.get(`${API}/units/:id/gate-features`, () =>
        HttpResponse.json({ unitId: UNIT_ID, enabled: ['face'] }),
      ),
    );

    renderApp(`/cadastros/postos/${UNIT_ID}?aba=portaria`);
    expect(await screen.findByLabelText('Reconhecimento facial')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Salvar funções' })).not.toBeInTheDocument();
  });

  it('cadastra unidade e morador do condomínio', async () => {
    let residences: Residence[] = [];
    let residents: Resident[] = [];
    let sentResidence: unknown;
    let sentResident: unknown;
    server.use(
      ...sessionHandlers(['residents:read', 'residents:manage']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/residences`, () => HttpResponse.json(residences)),
      http.post(`${API}/units/:id/residences`, async ({ request }) => {
        sentResidence = await request.json();
        residences = [residence];
        return HttpResponse.json(residence, { status: 201 });
      }),
      http.get(`${API}/residents`, ({ request }) => {
        expect(new URL(request.url).searchParams.get('unitId')).toBe(UNIT_ID);
        return HttpResponse.json(residents);
      }),
      http.post(`${API}/residents`, async ({ request }) => {
        sentResident = await request.json();
        const created: Resident = {
          id: '01900000-0000-7000-8000-000000000e11',
          unit: { id: UNIT_ID, name: 'Residencial Bela Vista' },
          residence: { id: RESIDENCE_ID, label: 'Bloco A · 101' },
          name: 'Maria Souza',
          kind: 'owner',
          document: null,
          phone: '(11) 98765-4321',
          email: null,
          birthDate: null,
          notes: null,
          isActive: true,
          faceStatus: 'none',
          faceUpdatedAt: null,
          account: null,
          createdAt: '2026-12-23T12:00:00.000Z',
        };
        residents = [created];
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    renderApp('/portaria/moradores');
    const user = userEvent.setup();
    expect(await screen.findByText('Nenhuma unidade cadastrada.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Bloco'), 'A');
    await user.type(screen.getByLabelText('Número'), '101');
    await user.click(screen.getByRole('button', { name: 'Adicionar unidade' }));
    await waitFor(() => expect(sentResidence).toEqual({ block: 'A', number: '101' }));
    expect(await screen.findByText('Bloco A · 101', { selector: 'li span' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Nova pessoa' }));
    await user.type(screen.getByLabelText('Nome'), 'Maria Souza');
    await user.selectOptions(
      screen.getByLabelText(/^Unidade/, { selector: 'select[name]' }),
      RESIDENCE_ID,
    );
    await user.type(screen.getByLabelText('Celular (opcional)'), '(11) 98765-4321');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    await waitFor(() =>
      expect(sentResident).toMatchObject({
        unitId: UNIT_ID,
        residenceId: RESIDENCE_ID,
        name: 'Maria Souza',
        kind: 'owner',
        phone: '(11) 98765-4321',
        isActive: true,
      }),
    );
    expect(await screen.findByText('Maria Souza')).toBeInTheDocument();
    expect(screen.getByText('Sem facial')).toBeInTheDocument();
  });

  it('sem condomínio com portaria ligada, orienta a ligar na pasta do posto', async () => {
    server.use(
      ...sessionHandlers(['residents:read']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([])),
    );
    renderApp('/portaria/moradores');
    expect(await screen.findByText('Nenhum condomínio com a portaria ligada')).toBeInTheDocument();
  });
});
