import type { GateUnit, Vehicle, VehicleInput, VehicleTagInput } from '@excellence/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderApp } from '@/test/render-app';
import { API, server, sessionHandlers } from '@/test/server';

const UNIT_ID = '01900000-0000-7000-8000-000000000a01';
const VEHICLE_ID = '01900000-0000-7000-8000-000000000f31';

const gateUnit: GateUnit = {
  id: UNIT_ID,
  name: 'Residencial Bela Vista',
  enabled: ['vehicle_tags'],
  residences: 0,
  residents: 0,
};

const vehicle: Vehicle = {
  id: VEHICLE_ID,
  unit: { id: UNIT_ID, name: gateUnit.name },
  residence: null,
  resident: null,
  plate: 'BRA2E19',
  brand: 'Fiat',
  model: 'Argo',
  color: 'Prata',
  notes: null,
  isActive: true,
  tag: null,
  tagActivatedAt: null,
  createdAt: '2026-12-24T12:00:00.000Z',
};

function handlers(state: { vehicles: Vehicle[] }) {
  return [
    http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
    http.get(`${API}/units/:id/residences`, () => HttpResponse.json([])),
    http.get(`${API}/residents`, () => HttpResponse.json([])),
    http.get(`${API}/vehicles`, () => HttpResponse.json(state.vehicles)),
  ];
}

describe('Portaria: veículos e tags', () => {
  it('cadastra o veículo com a placa normalizada e já ativa a tag', async () => {
    const state = { vehicles: [] as Vehicle[] };
    let sent: VehicleInput | undefined;
    let tag: VehicleTagInput | undefined;
    server.use(
      ...sessionHandlers(['residents:read', 'vehicles:manage']),
      ...handlers(state),
      http.post(`${API}/vehicles`, async ({ request }) => {
        sent = (await request.json()) as VehicleInput;
        state.vehicles = [vehicle];
        return HttpResponse.json(vehicle, { status: 201 });
      }),
      http.put(`${API}/vehicles/:id/tag`, async ({ request }) => {
        tag = (await request.json()) as VehicleTagInput;
        const tagged = { ...vehicle, tag: '0012AB34', tagActivatedAt: vehicle.createdAt };
        state.vehicles = [tagged];
        return HttpResponse.json(tagged);
      }),
    );

    renderApp('/portaria/veiculos');
    const user = userEvent.setup();
    expect(await screen.findByText('Nenhum veículo cadastrado.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Novo veículo' }));
    await user.type(screen.getByLabelText('Placa'), 'bra-2e19');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    await waitFor(() => expect(sent?.plate).toBe('BRA2E19'));

    await user.type(await screen.findByLabelText('Número da tag'), '00 12 ab 34');
    await user.click(screen.getByRole('button', { name: 'Ativar tag' }));
    await waitFor(() => expect(tag?.tag).toBe('0012AB34'));
    expect(await screen.findByText('Ativa')).toBeInTheDocument();
  });

  it('quem só consulta vê os veículos, sem os botões de cadastro', async () => {
    server.use(
      ...sessionHandlers(['residents:read']),
      ...handlers({ vehicles: [{ ...vehicle, tag: '0012AB34' }] }),
    );

    renderApp('/portaria/veiculos');
    expect(await screen.findByText('BRA-2E19')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Novo veículo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tag de BRA-2E19' })).not.toBeInTheDocument();
  });
});
