import type { GateUnit, Residence, Resident, ResidentAccountInput } from '@excellence/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderApp } from '@/test/render-app';
import { API, problem, server, sessionHandlers } from '@/test/server';

const UNIT_ID = '01900000-0000-7000-8000-000000000a01';
const RESIDENCE_ID = '01900000-0000-7000-8000-000000000e01';
const RESIDENT_ID = '01900000-0000-7000-8000-000000000d01';

const gateUnit: GateUnit = {
  id: UNIT_ID,
  name: 'Residencial Bela Vista',
  enabled: ['resident_app'],
  residences: 1,
  residents: 1,
};

const residence: Residence = {
  id: RESIDENCE_ID,
  unitId: UNIT_ID,
  block: 'A',
  number: '101',
  label: 'Bloco A · 101',
  residents: 1,
};

const resident: Resident = {
  id: RESIDENT_ID,
  unit: { id: UNIT_ID, name: gateUnit.name },
  residence: { id: RESIDENCE_ID, label: residence.label },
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

describe('Portaria: acesso de quem mora (ADR 0031)', () => {
  it('o condomínio dá acesso de morador e vê a senha temporária', async () => {
    let sent: ResidentAccountInput | undefined;
    server.use(
      ...sessionHandlers(['residents:read', 'residents:manage']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/residences`, () => HttpResponse.json([residence])),
      http.get(`${API}/residents`, () => HttpResponse.json([resident])),
      http.post(`${API}/residents/:id/account`, async ({ request }) => {
        sent = (await request.json()) as ResidentAccountInput;
        return HttpResponse.json(
          { email: 'maria@example.com', temporaryPassword: 'Tmp-87654321' },
          { status: 201 },
        );
      }),
    );

    renderApp('/portaria/moradores');
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Acesso ao sistema de Maria Souza' }),
    );
    expect(screen.getByRole('radio', { name: /Morador/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Dar acesso' }));
    await waitFor(() => expect(sent).toEqual({ role: 'resident' }));
    expect(await screen.findByText('Tmp-87654321')).toBeInTheDocument();
  });

  it('o morador vê os acessos da unidade, sem o painel dos portões', async () => {
    server.use(
      ...sessionHandlers(['residents:read', 'gate:read', 'visitors:manage']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/access-points`, () =>
        problem(403, 'urn:excellence:problem:out-of-scope', 'Fora do escopo.'),
      ),
      http.get(`${API}/access-events`, () => HttpResponse.json([])),
    );

    renderApp('/portaria/acessos');
    expect(await screen.findByText('Nenhum acesso registrado ainda.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Fora do escopo.')).not.toBeInTheDocument());
  });
});
