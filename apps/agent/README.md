# Agente local da portaria

O agente é um programa pequeno que roda **dentro do condomínio**, na mesma rede dos leitores
faciais. Ele faz a ponte entre os equipamentos e o Excellence (ADR 0026). Veio do projeto
stream-camera e usa o mesmo protocolo.

```
            Condomínio (rede local)                         Excellence (VPS)
 ┌──────────────────────────────────────────┐        ┌────────────────────────────┐
 │ Leitor facial ◀─HTTP─┐                   │        │                            │
 │ Leitor facial ◀─HTTP─┼─ AGENTE (mini PC) ─┼─wss──▶ │ /api/v1/gate/agent/ws      │
 │ Leitor da garagem ◀──┘   state.json      │ saída  │ moradores, rostos, acessos │
 │                          outbox.json     │        │                            │
 └──────────────────────────────────────────┘        └────────────────────────────┘
```

## O que ele faz

- **Grava pessoas, rostos e tags nos leitores.** A nuvem manda a lista de quem pode entrar
  (o "estado desejado"). O agente compara com o que já gravou e aplica **só a diferença**:
  cria, atualiza ou remove.
- **Remove acessos vencidos.** Quando o morador sai, o rosto é apagado ou o visitante
  expira, a nuvem tira a pessoa da lista e o agente apaga do leitor.
- **Envia os acessos em tempo real.** Escuta os eventos do leitor, junta a foto do momento e
  manda para a nuvem.
- **Abre portas pela portaria remota.** O porteiro clica em "Abrir", a nuvem manda o comando
  e o agente aciona o leitor.
- **Continua funcionando sem internet.** O leitor segue liberando com o que já tem gravado.
  Os eventos ficam numa fila em disco e saem quando a internet voltar.
- **Percebe a troca de equipamento.** Se o número de série do leitor mudar, o agente regrava
  todas as pessoas.

**Segurança**

- O agente só abre conexões **de saída**: nenhuma porta é aberta no condomínio.
- Ele se autentica com um token próprio. Trocar o token no site desconecta o agente na hora.
- As fotos de rosto **não ficam no disco** do agente: ele baixa, grava no leitor e descarta.

## Hardware

- **Computador:** mini PC (Intel N100 ou parecido, 4 GB de RAM) ou Raspberry Pi 4/5. Um agente
  atende vários leitores.
- **Rede:** cabo na mesma rede dos leitores, com **IP fixo nos leitores**.
- **Energia:** nobreak recomendado. O agente volta sozinho depois de uma queda de energia, tanto
  no Docker quanto no systemd.

## Instalação

### 1. Gere o token no site

Em **Portaria › Equipamentos**, escolha o condomínio e vá em **Agentes › Novo agente**. Copie o
token: ele aparece uma vez só.

### 2a. Docker (recomendado)

```bash
cd apps/agent
docker build -t excellence-agent .
docker run -d --name portaria-agent --restart unless-stopped \
  -e CLOUD_URL=https://gestaoexcellence.com.br \
  -e AGENT_TOKEN=agt_... \
  -v portaria-agent:/app/data \
  excellence-agent
docker logs -f portaria-agent
```

### 2b. Node direto (Linux, com systemd)

```bash
cd /opt/excellence-agent && npm ci --omit=dev
cp .env.example .env && nano .env      # CLOUD_URL e AGENT_TOKEN
sudo tee /etc/systemd/system/portaria-agent.service >/dev/null <<'EOF'
[Unit]
Description=Agente da portaria (Excellence)
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=/opt/excellence-agent
ExecStart=/usr/bin/node --env-file=.env src/main.ts
Restart=always
RestartSec=5
User=nobody

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now portaria-agent
journalctl -u portaria-agent -f
```

Requer Node 24 ou mais novo, que roda TypeScript direto.

### 2c. Windows (teste)

```powershell
cd apps/agent; npm install; copy .env.example .env   # edite CLOUD_URL e AGENT_TOKEN
npm start
```

### 3. Cadastre os leitores no site

Em **Portaria › Equipamentos › Leitores › Novo leitor**, preencha:

- nome;
- agente;
- equipamento **Intelbras**;
- IP, usuário e senha do leitor;
- número da porta.

Em até 1 minuto a tela mostra o leitor online e quantas pessoas já foram gravadas nele.

## Testar sem equipamento

- **Simulador:** cadastre um leitor com o equipamento "Simulador". Ele gera acessos aleatórios.
- **Leitor Intelbras falso:** imita a API HTTP do leitor (pessoas, rostos e tags), para testar o
  driver de verdade.

  ```bash
  node tools/mock-intelbras.ts      # porta 8099, admin / admin123
  ```

  Depois cadastre um leitor Intelbras com IP `127.0.0.1` e porta `8099`.

## Compatibilidade

O driver `intelbras` usa a API HTTP CGI dos controladores faciais Intelbras de base Dahua, com
autenticação Digest. As rotas são `AccessUser.cgi`, `AccessFace.cgi`, `AccessCard.cgi`,
`accessControl.cgi`, `eventManager.cgi` e `snapshot.cgi`.

> ⚠ Ainda **não foi testado com equipamento físico**. Firmwares mais antigos usam outra API
> (`recordUpdater.cgi`/`FaceInfoManager.cgi`). No primeiro teste com o leitor real, acompanhe os
> logs: cada falha mostra a rota e a resposta exata do equipamento. O ajuste costuma ser pequeno e
> fica só em `src/drivers/intelbras.ts`.

**Outra marca ou modelo?** Implemente a interface `AccessDriver` (`src/drivers/types.ts`) e
registre em `src/drivers/index.ts`. Nada mais muda, nem no agente nem na nuvem.

## Estrutura

```
src/
  main.ts          liga tudo
  cloud.ts         WebSocket com a nuvem (reconexão, fila offline, download de rostos)
  reconciler.ts    estado desejado × gravado em cada leitor
  store.ts         estado local (data/state.json) e fila (data/outbox.json)
  protocol.ts      mensagens nuvem ⇄ agente (igual a apps/api/src/modules/gate/domain/agent-protocol.ts)
  drivers/
    types.ts       interface comum dos equipamentos
    intelbras.ts   leitores Intelbras (HTTP CGI + Digest)
    digest.ts      autenticação HTTP Digest
    simulator.ts   leitor simulado
tools/
  mock-intelbras.ts  leitor Intelbras falso para testes
```

O agente fica fora do workspace do pnpm (tem `package-lock.json` próprio): ele é instalado
sozinho no mini PC do condomínio.
