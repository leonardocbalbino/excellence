import type { AccessPoint, Camera, CameraInput, GateUnit } from '@excellence/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderApp } from '@/test/render-app';
import { API, server, sessionHandlers } from '@/test/server';

const UNIT_ID = '01900000-0000-7000-8000-000000000a01';
const CAMERA_ID = '01900000-0000-7000-8000-000000000c11';

const gateUnit: GateUnit = {
  id: UNIT_ID,
  name: 'Residencial Bela Vista',
  enabled: ['cameras'],
  residences: 1,
  residents: 1,
};

const camera: Camera = {
  id: CAMERA_ID,
  unitId: UNIT_ID,
  name: 'Guarita',
  mode: 'push',
  sourceUrl: null,
  rtspTransport: 'tcp',
  onDemand: true,
  enabled: true,
  position: 0,
  publish: {
    url: 'rtmp://video.example.com:1935/cam-key',
    server: 'rtmp://video.example.com:1935',
    key: 'cam-key',
  },
};

const point: AccessPoint = {
  id: '01900000-0000-7000-8000-000000000c01',
  unitId: UNIT_ID,
  agent: { id: '01900000-0000-7000-8000-000000000b01', name: 'Mini PC' },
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
    synced: 0,
    pending: 0,
    error: null,
    lastSyncAt: null,
  },
};

describe('Portaria: câmeras', () => {
  it('quem cuida dos equipamentos cadastra a câmera e vê como configurar o DVR', async () => {
    let cameras: Camera[] = [];
    let sent: CameraInput | undefined;
    server.use(
      ...sessionHandlers(['gate_devices:manage']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/gate-agents`, () => HttpResponse.json([])),
      http.get(`${API}/units/:id/access-points`, () => HttpResponse.json([])),
      http.get(`${API}/units/:id/cameras`, () => HttpResponse.json(cameras)),
      http.post(`${API}/units/:id/cameras`, async ({ request }) => {
        sent = (await request.json()) as CameraInput;
        cameras = [camera];
        return HttpResponse.json(camera, { status: 201 });
      }),
    );

    renderApp('/portaria/equipamentos');
    const user = userEvent.setup();
    expect(await screen.findByText('Nenhuma câmera cadastrada.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nova câmera' }));
    const name = screen.getByLabelText('Nome');
    await user.type(name, 'Guarita');
    const form = name.closest('form');
    if (!form) throw new Error('Formulário da câmera não encontrado');
    await user.click(within(form).getByRole('button', { name: 'Cadastrar' }));

    await waitFor(() => expect(sent).toMatchObject({ name: 'Guarita', mode: 'push' }));
    expect(await screen.findByText('cam-key')).toBeInTheDocument();
    expect(screen.getByText('rtmp://video.example.com:1935')).toBeInTheDocument();
  });

  it('a portaria ao vivo mostra as câmeras e os portões do condomínio', async () => {
    let streams = 0;
    server.use(
      ...sessionHandlers(['gate:read', 'gate:open']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([gateUnit])),
      http.get(`${API}/units/:id/cameras`, () => HttpResponse.json([{ ...camera, publish: null }])),
      http.get(`${API}/units/:id/access-points`, () => HttpResponse.json([point])),
      http.get(`${API}/access-events`, () => HttpResponse.json([])),
      http.post(`${API}/cameras/:id/stream`, () => {
        streams += 1;
        return HttpResponse.json(
          {
            token: 'token',
            expiresAt: '2026-12-24T11:00:00.000Z',
            webrtc: 'https://video.example.com/media/webrtc/x/whep',
            hls: 'https://video.example.com/media/hls/x/index.m3u8',
          },
          { status: 201 },
        );
      }),
    );

    renderApp('/portaria/ao-vivo');
    expect(await screen.findByRole('heading', { name: 'Portaria ao vivo' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Câmera Guarita')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Abrir' })).toBeInTheDocument();
    // Sem WebRTC nem HLS no ambiente de teste: a câmera pede o token e fica sem sinal.
    await waitFor(() => expect(streams).toBeGreaterThan(0));
    expect(await screen.findAllByText('Sem sinal')).not.toHaveLength(0);
  });

  it('sem a função de câmeras, a tela ao vivo mostra só portões e acessos', async () => {
    server.use(
      ...sessionHandlers(['gate:read']),
      http.get(`${API}/gate/units`, () => HttpResponse.json([{ ...gateUnit, enabled: [] }])),
      http.get(`${API}/units/:id/access-points`, () => HttpResponse.json([point])),
      http.get(`${API}/access-events`, () => HttpResponse.json([])),
    );

    renderApp('/portaria/ao-vivo');
    expect(await screen.findByText('Nenhum acesso registrado ainda.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Câmera Guarita')).not.toBeInTheDocument();
  });
});
