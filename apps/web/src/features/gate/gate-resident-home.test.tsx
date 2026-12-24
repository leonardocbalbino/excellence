import type { GateUnit, Residence, Resident, Vehicle } from '@excellence/shared';
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render-app';
import { API, server, sessionHandlers } from '@/test/server';

const UNIT_ID = '01900000-0000-7000-8000-000000000a01';
const RESIDENCE_ID = '01900000-0000-7000-8000-000000000b01';

const gateUnit: GateUnit = {
  id: UNIT_ID,
  name: 'Residencial Bela Vista',
  enabled: ['face', 'vehicle_tags', 'visitors', 'resident_app'],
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
  id: '01900000-0000-7000-8000-000000000c01',
  unit: { id: UNIT_ID, name: gateUnit.name },
  residence: { id: RESIDENCE_ID, label: residence.label },
  name: 'Maria Souza',
  kind: 'owner',
  document: null,
  phone: null,
  email: null,
  birthDate: null,
  notes: null,
  isActive: true,
  faceStatus: 'active',
  faceUpdatedAt: '2026-12-24T10:00:00.000Z',
  account: null,
  createdAt: '2026-12-24T09:00:00.000Z',
};
const vehicle: Vehicle = {
  id: '01900000-0000-7000-8000-000000000f31',
  unit: { id: UNIT_ID, name: gateUnit.name },
  residence: { id: RESIDENCE_ID, label: residence.label },
  resident: null,
  plate: 'BRA2E19',
  brand: 'Fiat',
  model: 'Argo',
  color: null,
  notes: null,
  isActive: true,
  tag: '0012AB34',
  tagActivatedAt: '2026-12-24T11:00:00.000Z',
  createdAt: '2026-12-24T09:00:00.000Z',
};

const RESIDENT_PERMISSIONS = [
  'residents:read',
  'gate:read',
  'visitors:manage',
  'vehicles:manage',
] as const;

function handlers() {
  return [
    ...sessionHandlers([...RESIDENT_PERMISSIONS], { residentOnly: true }),
    http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
    http.get(`${API}/units/:id/residences`, () => HttpResponse.json([residence])),
    http.get(`${API}/residents`, () => HttpResponse.json([resident])),
    http.get(`${API}/vehicles`, () => HttpResponse.json([vehicle])),
  ];
}

describe('Portaria: início do morador (ADR 0033)', () => {
  it('mostra a própria unidade e só o menu do morador', async () => {
    server.use(...handlers());
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Minha unidade' })).toBeInTheDocument();
    expect(await screen.findByText('Maria Souza')).toBeInTheDocument();
    expect(screen.getByText('Unidade Bloco A · 101')).toBeInTheDocument();
    expect(screen.getByText('Tag ativa')).toBeInTheDocument();

    const nav = screen.getAllByRole('navigation', { name: 'Menu principal' })[0];
    if (!nav) throw new Error('menu ausente');
    expect(within(nav).getByRole('link', { name: 'Acessos' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Visitantes' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Veículos e tags' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Ao vivo' })).not.toBeInTheDocument();
    expect(
      within(nav).queryByRole('link', { name: 'Moradores e unidades' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Área de gestão/ })).not.toBeInTheDocument();
  });

  it('não abre as telas de gestão pelo endereço', async () => {
    server.use(...handlers());
    renderApp('/portaria/moradores');
    expect(await screen.findByRole('heading', { name: 'Acesso negado' })).toBeInTheDocument();
  });

  it('edita o veículo, mas não mexe na tag', async () => {
    server.use(...handlers());
    renderApp('/portaria/veiculos');
    expect(await screen.findByText('0012AB34')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar BRA-2E19' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tag de/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Desativar tag/ })).not.toBeInTheDocument();
  });
});
