import type { GateUnit, Residence, Visitor, VisitorInput } from '@excellence/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderApp } from '@/test/render-app';
import { API, server, sessionHandlers } from '@/test/server';

const UNIT_ID = '01900000-0000-7000-8000-000000000a01';
const RESIDENCE_ID = '01900000-0000-7000-8000-000000000e01';
const VISITOR_ID = '01900000-0000-7000-8000-000000000f21';

const gateUnit: GateUnit = {
  id: UNIT_ID,
  name: 'Residencial Bela Vista',
  enabled: ['face', 'visitors'],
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

const visitor: Visitor = {
  id: VISITOR_ID,
  unit: { id: UNIT_ID, name: gateUnit.name },
  residence: { id: RESIDENCE_ID, label: residence.label },
  name: 'Carlos Lima',
  kind: 'guest',
  document: null,
  phone: null,
  email: null,
  notes: null,
  validFrom: '2026-12-24T13:00:00.000Z',
  validUntil: '2026-12-24T17:00:00.000Z',
  status: 'scheduled',
  faceStatus: 'none',
  faceUpdatedAt: null,
  invitedBy: { id: '01900000-0000-7000-8000-000000000001', name: 'Ana Porteira' },
  cancelledAt: null,
  createdAt: '2026-12-24T12:00:00.000Z',
};

describe('Portaria: visitantes', () => {
  it('o porteiro cadastra a visita e já abre o convite com o link da selfie', async () => {
    let visitors: Visitor[] = [];
    let sent: VisitorInput | undefined;
    server.use(
      ...sessionHandlers(['visitors:manage']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/residences`, () => HttpResponse.json([residence])),
      http.get(`${API}/visitors`, () => HttpResponse.json(visitors)),
      http.post(`${API}/visitors`, async ({ request }) => {
        sent = (await request.json()) as VisitorInput;
        visitors = [visitor];
        return HttpResponse.json(visitor, { status: 201 });
      }),
    );

    renderApp('/portaria/visitantes');
    const user = userEvent.setup();
    expect(await screen.findByText('Nenhuma visita agendada.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Novo visitante' }));
    await user.type(screen.getByLabelText('Nome'), 'Carlos Lima');
    await user.selectOptions(screen.getByLabelText(/Unidade visitada/), RESIDENCE_ID);
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

    await waitFor(() =>
      expect(sent).toMatchObject({ name: 'Carlos Lima', kind: 'guest', residenceId: RESIDENCE_ID }),
    );
    // As datas vão como instantes ISO, com o fim depois do início.
    expect(Date.parse(sent?.validUntil ?? '')).toBeGreaterThan(Date.parse(sent?.validFrom ?? ''));
    expect(await screen.findByText('Cadastro facial · Carlos Lima')).toBeInTheDocument();
    expect(await screen.findByText('Agendada')).toBeInTheDocument();
  });

  it('cancelar a visita pede confirmação e tira o visitante da lista', async () => {
    let visitors: Visitor[] = [visitor];
    let cancelled: string | undefined;
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    server.use(
      ...sessionHandlers(['visitors:manage']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/residences`, () => HttpResponse.json([residence])),
      http.get(`${API}/visitors`, () => HttpResponse.json(visitors)),
      http.post(`${API}/visitors/:id/cancel`, ({ params }) => {
        cancelled = String(params.id);
        visitors = [];
        return HttpResponse.json({
          ...visitor,
          status: 'cancelled',
          cancelledAt: visitor.createdAt,
        });
      }),
    );

    renderApp('/portaria/visitantes');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cancelar visita de Carlos Lima' }));
    await waitFor(() => expect(cancelled).toBe(VISITOR_ID));
    expect(await screen.findByText('Nenhuma visita agendada.')).toBeInTheDocument();
  });

  it('sem a função de visitantes, a tela avisa que está desligada', async () => {
    server.use(
      ...sessionHandlers(['visitors:manage']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([{ ...gateUnit, enabled: ['face'] }])),
    );

    renderApp('/portaria/visitantes');
    expect(await screen.findByText(/Esta função não está ligada/)).toBeInTheDocument();
  });
});
