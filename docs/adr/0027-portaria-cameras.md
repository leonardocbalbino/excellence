# 0027 — Portaria: câmeras ao vivo

- **Status:** aceito
- **Data:** 2026-12-24

## Contexto

A portaria é remota (ADR 0025): o porteiro precisa ver as câmeras do condomínio para abrir o
portão com segurança. Os condomínios têm DVRs Intelbras e Hikvision atrás de internet comum,
quase sempre sem IP fixo e sem porta aberta.

O projeto stream-camera já resolvia isso com o MediaMTX. O servidor recebe o vídeo do DVR e
entrega ao navegador por WebRTC, com menos de 1 s de atraso, ou por HLS quando o WebRTC não
passa.

## Decisão

- **MediaMTX na VPS**, ao lado da API (`deploy/mediamtx/`). O controle e a entrega ficam só em
  127.0.0.1. O nginx publica `/media/webrtc/` e `/media/hls/`. Só o RTMP (1935) e as portas
  de mídia do WebRTC (8189/udp e 8190/tcp) ficam abertos.
- **Dois modos por câmera:**
  - `push` (padrão): o DVR envia RTMP para a VPS com uma chave por câmera. Nada é aberto no
    condomínio. A chave pode ser trocada; a antiga deixa de valer na hora.
  - `pull`: a VPS busca o RTSP do DVR, para quem tem IP fixo ou VPN. O endereço com a senha
    fica selado com o `SecretBox`. Só aparece mascarado, e só para quem cuida dos
    equipamentos.
- **A API é a dona da configuração.** O `CameraSync` cria e remove os caminhos do MediaMTX pela
  API de controle. Faz isso a cada mudança e também a cada 60 s, o que cobre um reinício do
  MediaMTX. Só entram câmeras ativas de condomínios ativos com a função `cameras` ligada.
- **Toda leitura passa pela API.** O MediaMTX chama `POST /api/v1/gate/media/auth` (autenticação
  HTTP) a cada conexão. A rota só aceita chamada direta da própria máquina.
  - Para publicar, vale a chave da câmera.
  - Para assistir, vale um token curto (`MEDIA_TOKEN_TTL_SECONDS`, 30 min), emitido por
    `POST /cameras/:id/stream` a quem tem `gate:read` no condomínio. O token é assinado com
    uma chave derivada do `JWT_SECRET` e serve para uma câmera só. A API confere de novo se o
    usuário ainda está ativo.
- **Player do site** (`camera-player.tsx`):
  - tenta WebRTC (WHEP) e cai para HLS (hls.js, carregado só quando precisa);
  - no Safari do iPhone usa o HLS nativo, com o token na URL;
  - pede um token novo a cada conexão;
  - só toca com a câmera visível na tela e pode ser pausado, para poupar banda do condomínio
    e da VPS.
- **Tela "Portaria ao vivo"** (`/portaria/ao-vivo`, `gate:read`): câmeras, portões e os últimos
  acessos do condomínio. O cadastro das câmeras fica em Portaria › Equipamentos.

## Consequências

- Sem as variáveis `MEDIAMTX_API_URL` e `MEDIA_PUBLIC_URL`, as câmeras continuam cadastráveis,
  mas não tocam: a API responde 503 com `VideoServerUnavailable`.
- Não há gravação. O MediaMTX só retransmite; gravar fica para quando o cliente pedir, porque
  pesa em disco.
- Vídeo consome banda da VPS. Como só toca o que está na tela e o modo `onDemand` só busca o
  RTSP quando alguém assiste, o custo acompanha o uso.
- O app do porteiro (fase 4) usa o mesmo token com HLS.
