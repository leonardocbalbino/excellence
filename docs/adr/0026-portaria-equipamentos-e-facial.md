# 0026 — Portaria: agente local, leitores, acessos e cadastro facial por link

- **Status:** aceito
- **Data:** 2026-12-24

## Contexto

A fase 1 (ADR 0025) trouxe as funções por condomínio e as pessoas. Faltava ligar os leitores
faciais do condomínio e cadastrar o rosto das pessoas sem que elas fossem até a portaria.

O projeto stream-camera já tinha três peças testadas no simulador:

- um agente local;
- o protocolo de "estado desejado";
- um driver para os leitores Intelbras (base Dahua).

Faltava equipamento: os leitores ainda não foram comprados.

Decisões do usuário que valem aqui:

- O link do cadastro facial sai pelo botão de compartilhar ou por e-mail.
- A selfie **não passa por aprovação**.
- Quem pede o link é o condomínio (síndico ou administração) ou o porteiro.

## Decisão

**Agente local** (`apps/agent`, vindo do stream-camera)

- Roda num mini PC na rede do condomínio e só faz conexões **de saída**:
  - WebSocket em `/api/v1/gate/agent/ws`;
  - download dos rostos em `GET /api/v1/gate/agent/faces/:id`.
- Autentica com `agt_<id>.<segredo>`. O banco guarda só o SHA-256 do segredo. Trocar o token
  derruba a conexão na hora.
- **Estado desejado:** a nuvem manda os leitores do agente e quem pode entrar. O agente grava
  só a diferença e continua funcionando sem internet.
  - Quem pode entrar depende das funções ligadas: com `face`, as pessoas ativas que têm rosto.
  - Visitantes e veículos entram nas fases seguintes.
- O protocolo ganhou dois campos opcionais, compatíveis com o agente antigo:
  - `cards`: tags e cartões da pessoa;
  - `failures`: pessoas que o leitor recusou.
- O agente fica **fora do workspace do pnpm** (tem `package-lock.json` próprio). Ele é instalado
  sozinho no condomínio (Docker ou systemd).

**Gateway na API** (`AgentGateway`)

- Usa `ws` no `upgrade` do servidor HTTP do Nest. Fica **em memória**: a API roda num processo
  só (PM2 fork). Com mais instâncias, os comandos precisariam de um canal entre elas (Redis).
- Os cadastros avisam o `GateChanges` (pessoas, rostos, leitores, funções). O gateway reenvia o
  estado com 300 ms de espera e, de qualquer forma, a cada 5 minutos.
- Os eventos do agente são gravados no contexto da empresa do agente. O id vem do agente, então
  o reenvio da fila offline não duplica. Um leitor de outro agente é descartado, mas confirmado.
- O nginx precisa repassar o `Upgrade` em `/api/v1/gate/agent/ws` (`deploy/nginx-*.conf`).

**Leitores** (`access_points`)

- Ficam ligados a um agente do mesmo condomínio.
- A senha do equipamento é cifrada com o `SecretBox` (chave `MFA_ENCRYPTION_KEY`). Ela nunca
  volta nas respostas; só o agente do condomínio recebe a senha em claro.
- Cada pessoa tem um `device_code` gravado como UserID no leitor: 8 dígitos com prefixo por tipo
  (1 = pessoa, 2 = visitante, 3 = veículo).

**Acessos** (`access_events`)

- Cada evento guarda:
  - o leitor e a pessoa reconhecida (pelo código);
  - o resultado e o método;
  - a foto do momento (finalidade `gate_snapshot`, gravada pelo servidor);
  - na abertura remota, quem abriu.
- Excluir o leitor mantém o histórico (FK simples com `SET NULL`).
- A abertura remota (`gate:open`) manda o comando ao agente e espera a resposta (10 s). Ela é
  registrada como evento `remote` e fica na auditoria (`gate.door_opened`).
- O site atualiza a lista a cada 5 s (polling). SSE ou WebSocket para o navegador não
  compensavam agora.

**Cadastro facial por link** (`gate_enrollment_links`)

- **Gerar o link** exige `residents:manage` no escopo e a função `face` ligada.
  - O código tem 192 bits e é de uso único. Só o hash fica gravado.
  - Vale 48 horas (`FACE_LINK_TTL_HOURS`). Gerar outro invalida o anterior.
- **Envio:** pelo botão de compartilhar do celular (WhatsApp de quem envia, sem custo) ou por
  e-mail (`MailSender`).
- **Página pública `/f/:código`** (sem login):
  - mostra o condomínio e o primeiro nome da pessoa;
  - mostra o termo de uso da biometria (`FACE_CONSENT_VERSION`).
- **Selfie:**
  - O celular corta a foto em retrato 3:4 (600×800) e comprime até cerca de 200 KB.
  - A foto vai direto ao storage, pela mesma política pré-assinada dos outros uploads
    (finalidade `gate_face`, até 400 KB).
- **Checagens no servidor:**
  - tipo, tamanho e conteúdo, como nos demais uploads;
  - JPEG válido;
  - lados entre 240 e 1600 px.
- **Sem aprovação humana.** Passando nas checagens:
  - o rosto entra no estado desejado e o link é marcado como usado;
  - o aceite guarda a versão do termo, o IP e o navegador;
  - a foto anterior é apagada de vez.
- **Detecção de rosto:** fica com o leitor. Se ele recusar a foto, o agente informa a falha
  daquela pessoa.
- **Apagar o rosto e ver a foto** exigem `residents:manage`. As duas ações ficam na auditoria
  (`gate.face_removed`, `gate.face_viewed`).

**Permissões novas**

- `gate:read`: acessos e situação dos leitores.
- `gate:open`: abrir pela portaria remota.
- `gate_devices:manage`: agentes e leitores.

O perfil Porteiro ganha `gate:read` e `gate:open`.

## Consequências

- O porteiro abre o portão do condomínio onde trabalha e vê quem passou. A portaria remota
  funciona por condomínio, sem uma central única.
- Sem equipamento, o fluxo inteiro pode ser testado com o simulador ou com o leitor Intelbras
  falso (`apps/agent/tools/mock-intelbras.ts`).
- O driver Intelbras precisa ser validado no primeiro leitor real. A rota das tags
  (`AccessCard.cgi`) é a mais incerta.
- **LGPD:** o termo precisa da revisão do jurídico antes do piloto. A retenção das fotos de
  acesso (90 dias, proposta) ainda não tem a rotina de limpeza.

## Alternativas consideradas

- **Aprovar a selfie antes de mandar ao leitor:** o usuário decidiu que não haverá aprovação.
- **Mandar a foto em base64 no corpo da API:** passaria do limite de 100 KB do body parser e
  fugiria do padrão de upload pré-assinado.
- **WhatsApp automático (API oficial da Meta):** tem custo por conversa e exige modelo aprovado.
  O botão de compartilhar atende sem custo.
- **Manter o servidor do stream-camera ao lado:** seriam dois logins, dois cadastros e dois
  bancos.
