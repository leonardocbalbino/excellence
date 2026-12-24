# Plano: portaria, câmeras, facial e tags dentro do Excellence

- **Status:** em construção no branch feat/super-admin. Feitas: fases 1 a 7 (ADRs 0025 a 0029, 0031 e 0032), o super admin da plataforma (ADR 0030) e a retenção de 90 dias das fotos de evento. Câmeras no app ficaram para depois (ADR 0032). Nada foi para produção ainda.
- **Data:** 2026-12-23
- **Layout:** quadro "Excellence Portaria — layout" (site, link público e app), feito no visual atual do Excellence

## 1. Objetivo

Trazer para o Excellence o que o projeto `stream-camera` faz: câmeras do DVR ao vivo, leitores faciais,
abertura de portões e histórico de acessos. Acrescentar:

- cadastro facial **por link**: a pessoa recebe o link, aceita o termo e tira a selfie; o leitor do
  condomínio recebe a face sozinho;
- veículos e **tags veiculares**, no mesmo modelo (o morador cadastra, a portaria ativa);
- visitantes com convite e validade;
- novas personas: porteiro, síndico e morador.

O admin vê tudo. Cada função é ligada por condomínio, e quem tem o perfil certo opera aquele condomínio.

## 2. O que já existe

| Tema              | Excellence (hoje)                                               | stream-camera (protótipo)                                                                          |
| ----------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Stack             | NestJS + Prisma + Postgres, React/Vite, Expo, Zod compartilhado | Node + SQLite, painel em JS puro                                                                   |
| Condomínio        | **Posto** (`Unit`) com pasta e abas (ADR 0018/0020)             | `condominiums`                                                                                     |
| Perfis            | RBAC com permissões atômicas e escopos (ADR 0007)               | 3 papéis fixos (platform_admin, condo_admin, porter)                                               |
| Pessoas           | Funcionários                                                    | Moradores, prestadores, visitantes (`people`)                                                      |
| Arquivos          | MinIO com finalidade, auditoria (ADR 0008)                      | Pasta local `data/faces`                                                                           |
| Tempo real e push | Push no app (ADR 0022)                                          | SSE no painel                                                                                      |
| Equipamentos      | —                                                               | **Agente local** (WebSocket de saída), driver Intelbras, simulador, protocolo de "estado desejado" |
| Vídeo             | —                                                               | MediaMTX (RTMP do DVR → WebRTC/HLS), token por câmera                                              |

**Proposta:** o que se aproveita direto é o **agente**, o **protocolo**, o **driver Intelbras** e a
configuração do **MediaMTX**. O servidor do stream-camera é reescrito como módulos do Excellence:
mesmo banco, perfis, auditoria, arquivos e app. Não ficam dois sistemas, dois logins e dois cadastros.
O protocolo foi pensado para isso e não precisa mudar.

## 3. Arquitetura proposta

### 3.1 Onde cada coisa fica

- `apps/agent`: o agente local, que vem do stream-camera quase sem mudanças. Recebe da nuvem a lista
  de quem pode entrar, grava só a diferença em cada leitor, envia os eventos com foto e abre portas.
  Continua funcionando sem internet.
- `apps/api/src/modules/gate` (portaria):
  - agentes, pontos de acesso, câmeras, eventos;
  - gateway WebSocket dos agentes;
  - fluxo de eventos ao vivo para o site e push para o app.
- `apps/api/src/modules/residents` (condomínio):
  - unidades residenciais e pessoas;
  - credenciais (face, tag, cartão);
  - links de cadastro, visitantes e convites.
- `infra`: um container MediaMTX ao lado da API. A API gera o token curto de cada câmera, conferindo
  permissão e escopo.
- `apps/web`:
  - páginas da gestão;
  - página pública `/f/:código`, sem login, para o cadastro facial e de veículo.
- `apps/mobile`:
  - aba Portaria para o porteiro;
  - abas próprias para morador e síndico.

### 3.2 Modelo de dados (novo)

| Entidade                                  | Para quê                                                                                                                                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unit_features`                           | Funções ligadas em cada posto: câmeras, facial, tags, visitantes, app do morador, leitura de placas                                                                    |
| `residences`                              | Unidade residencial (bloco + número) dentro do posto. O nome evita confusão com "unidade" = posto                                                                      |
| `residents`                               | Pessoa do condomínio: titular, dependente, inquilino, prestador, funcionário do condomínio. Pode ter `user_id` (login) e `employee_id` (se for funcionário Excellence) |
| `credentials`                             | Face, tag, cartão ou QR de uma pessoa. Situação: pendente, ativa, bloqueada, vencida                                                                                   |
| `enrollment_links`                        | Link de uso único: código aleatório, finalidade (face ou veículo), validade, quem pediu, quando foi usado                                                              |
| `face_submissions`                        | Selfie enviada, checagens de qualidade, versão do termo aceito, IP, data e quem aprovou                                                                                |
| `vehicles`                                | Placa, modelo, cor e unidade residencial; tag vinculada em `credentials`                                                                                               |
| `visitors` / `visitor_invites`            | Visitante, quem convidou, janela de acesso, como entra                                                                                                                 |
| `gate_agents`, `access_points`, `cameras` | Iguais ao stream-camera, com `company_id` + `unit_id`                                                                                                                  |
| `access_events`                           | Imutável, com foto do momento. O id vem do agente (reenvio sem duplicar)                                                                                               |

Todas as tabelas novas têm `company_id`, isolamento pelo `TenantPrismaService` e FKs compostas, como as atuais.

### 3.3 Perfis, escopos e personas

- **Permissões novas:**
  - `gate:read` (portaria ao vivo e câmeras);
  - `gate:open` (abrir portão);
  - `residents:read` / `residents:manage`;
  - `faces:review` (aprovar selfie);
  - `vehicles:manage`;
  - `visitors:manage`;
  - `access_events:read`;
  - `gate_devices:manage` (agentes, leitores e câmeras);
  - `unit_features:manage` (ligar funções).
- **Escopos novos:**
  - `own_unit`: "condomínio onde trabalha", vindo do posto do funcionário. É o que o porteiro usa.
  - `own_residence`: "a própria unidade residencial", para o morador.
  - A tela de perfis também passa a mostrar o escopo `unit` (um condomínio específico). Ele já existe
    no banco, mas não aparecia na tela.
- **Perfis-modelo novos:** Porteiro, Supervisor de portaria, Síndico e Morador. Ficam editáveis como
  os atuais.
- **Função desligada no posto:** a API nega e o menu e o app escondem, mesmo que o perfil tenha a
  permissão.
- **Morador e síndico não são funcionários.** Hoje o app só aceita quem tem cadastro de funcionário
  (ADR 0019/0022). Essa regra vira: "tem cadastro de funcionário **ou** de pessoa do condomínio com
  login". As abas do app vêm do que a pessoa é e do que o perfil dela permite.

### 3.4 Fluxo do cadastro facial por link

1. Porteiro, síndico, admin ou o próprio morador (para os dependentes) escolhe a pessoa e envia o link.
2. A pessoa abre `gestaoexcellence.com.br/f/<código>`, vê o condomínio e a unidade, lê o termo e autoriza.
3. A selfie é guiada:
   - o navegador detecta o rosto e orienta luz, enquadramento e acessórios;
   - a foto é reduzida no próprio celular.
4. A API confere a foto (um rosto, nitidez, tamanho), guarda no MinIO (finalidade `face_enrollment`)
   e invalida o link.
5. Aprovação manual ou automática, conforme a resposta da pergunta F1.
6. Aprovada, a face entra no "estado desejado" do condomínio. O agente baixa, grava em cada leitor e
   descarta a cópia.
7. A pessoa recebe o aviso de que o acesso está ativo. Tudo fica na auditoria e no histórico da pessoa.

A mesma mecânica serve ao **veículo**: o link pede placa, modelo, cor e, opcionalmente, o documento.
A portaria então **ativa a tag**, digitando o número ou lendo no leitor da garagem em modo cadastro.

### 3.5 Vídeo

- O DVR envia RTMP para o MediaMTX na VPS. Nenhuma porta é aberta no condomínio.
- O site toca por WebRTC (baixa latência).
- O app começa com HLS (`expo-video`, mais simples); WebRTC no app fica para depois, se a latência
  incomodar.
- O vídeo só carrega com a tela aberta (sob demanda), para poupar banda.

## 4. Fases

| Fase   | Entrega                                                                                                                                                                                           | Depende de              |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 0      | Respostas da seção 7. Leitor facial real na bancada. Definição do condomínio piloto                                                                                                               | Vocês                   |
| 1      | **Fundação:** funções por posto, permissões, escopos e perfis novos; unidades residenciais e pessoas. Ficaram para depois: importação de planilha e o login próprio de síndico e morador (fase 7) | Respostas P1–P5         |
| 2      | **Facial:** agente, leitores, link de cadastro (sem aprovação), eventos ao vivo e abertura de portão no site                                                                                      | Fase 1 + equipamento    |
| 3      | **Câmeras:** MediaMTX, DVR, tela "Portaria ao vivo"                                                                                                                                               | Banda da VPS (E4)       |
| 4      | **App do porteiro:** aba Portaria, abrir portão, aviso de acesso negado, câmeras                                                                                                                  | Fases 2–3               |
| 5      | **Visitantes e convites:** no site, pelo porteiro e pelo morador                                                                                                                                  | Fase 2                  |
| 6      | **Veículos e tags**                                                                                                                                                                               | Equipamento de tag (E2) |
| 7      | **App do morador e do síndico**                                                                                                                                                                   | Fases 1, 5 e 6          |
| Depois | Leitura de placas, vídeo do momento do acesso, interfone/atendimento remoto, encomendas                                                                                                           | Decisões                |

Cada fase sai em produção com testes, como hoje. Uma função só aparece no condomínio onde for ligada.

## 5. Riscos

- **Driver Intelbras:** ainda não foi testado com o equipamento físico. Firmwares diferentes usam
  outra API. O primeiro passo é ter um leitor na bancada.
- **Banda e servidor:** todo vídeo passa pela VPS. Muitas câmeras abertas ao mesmo tempo pedem um
  servidor maior ou um servidor só para vídeo.
- **LGPD:** biometria é dado sensível (art. 11). Precisa de termo, base legal, retenção definida,
  apagamento real e relatório. O jurídico precisa validar antes do piloto.
- **WhatsApp:** envio automático exige a API oficial da Meta (modelo aprovado e custo por conversa).
  A alternativa sem custo é o botão "compartilhar link", que abre o WhatsApp de quem envia.
- **Segurança do link:** código longo e aleatório, uso único, validade curta e limite de tentativas.
  Nunca mostra dados de outras pessoas.

## 6. O que já fica decidido nesta proposta (mude se discordar)

- Condomínio = posto. Não haverá cadastro paralelo de condomínios.
- O admin da empresa vê e configura tudo. Só ele liga e desliga funções.
- O leitor decide a entrada no local (funciona sem internet). A nuvem só envia quem pode entrar e
  recebe os eventos.
- Toda abertura remota, envio de link, selfie recebida e ativação de tag fica na auditoria com nome e horário.
- As fotos de evento ficam 90 dias.

## 7. Respostas recebidas (2026-12-23)

- **P1.** O sistema pode ser vendido para outras empresas. Haverá um **super admin de plataforma**
  que vê todas as empresas.
- **P2.** A portaria é remota, mas **cada portaria opera só o próprio condomínio**. Não haverá uma
  fila única de vários condomínios.
- **E1/E2.** Os leitores serão **Intelbras**. O equipamento ainda não chegou.
- **F1.** A selfie **não passa por aprovação**. Entra direto quando passa nas checagens automáticas.
- **F2.** O link sai pelo **botão de compartilhar** (WhatsApp de quem envia) ou por **e-mail**.
- **F3.** Pedem o link: o **condomínio** (síndico ou administração) e os **porteiros**.

**Situação:** a fase 1 (fundação) foi feita e está descrita no ADR 0025, menos a importação de planilha e o login próprio de síndico e morador. As demais perguntas
continuam abertas.

## 8. Perguntas

### Negócio e personas

- **P1.** Quem usa a portaria: só a Excellence, vendendo para os condomínios que já atende, ou outras
  empresas também (sistema vendido como serviço)? "Admin vê tudo" é o admin da empresa ou um admin da
  plataforma acima das empresas (o super admin desta branch)?
- **P2.** "Portaria autônoma" quer dizer sem porteiro no local? Haverá uma **central remota**
  atendendo vários condomínios? Nesse caso a tela "Portaria ao vivo" precisa juntar vários condomínios
  numa fila só.
- **P3.** O porteiro é sempre funcionário da Excellence? Ou o condomínio pode ter porteiros próprios
  usando o sistema?
- **P4.** O porteiro só opera no horário do turno dele, ou a qualquer hora? E só no posto onde está
  escalado?
- **P5.** Síndico e morador entram com e-mail e senha, convidados por link? Ou login pelo telefone,
  com código por SMS ou WhatsApp?
- **P6.** Um morador pode ter mais de uma unidade, ou unidades em mais de um condomínio?
- **P7.** Há outras personas: administradora de condomínios, conselheiro, zelador, supervisor de
  portaria que vê vários condomínios?
- **P8.** Haverá cobrança por condomínio, por função ou pelo app do morador? Isso muda o que é
  ligado por condomínio.

### Equipamentos

- **E1.** Quais modelos de leitor facial e controladora vocês usam ou vão usar (ex.: Intelbras
  SS 3530/3540/5530)? Já há leitores instalados com pessoas cadastradas para importar?
- **E2.** Tags veiculares:
  - Qual tecnologia: UHF passiva de longo alcance ou cartão de proximidade?
  - Qual leitora e de qual marca?
  - A leitora fica ligada a uma controladora (qual) ou a um leitor facial?
  - Hoje a garagem abre por controle remoto?
- **E3.** Cada condomínio terá um mini PC para o agente? Quem instala e mantém? A internet do
  condomínio é estável?
- **E4.** Quantos condomínios e quantas câmeras por condomínio no primeiro ano? Os DVRs são
  Intelbras e aceitam RTMP com H.264?
- **E5.** Basta ver ao vivo, ou também querem assistir gravações (o DVR já grava) e ver o vídeo do
  momento de cada acesso?
- **E6.** Leitura de placa pela câmera, sem tag, é para agora ou para depois?

### Cadastro facial por link

- **F1.** A selfie sempre passa por aprovação humana, ou entra direto quando passa nas checagens? Se
  houver aprovação, quem aprova: porteiro, síndico ou administração?
- **F2.** Por onde o link vai:
  - WhatsApp automático (API oficial da Meta, com custo);
  - botão "compartilhar" no WhatsApp de quem envia (sem custo);
  - e-mail;
  - SMS.
- **F3.** Quem pode pedir o link: porteiro, síndico, admin e o próprio morador (para dependentes,
  diaristas e visitantes)?
- **F4.** Menores de idade: o titular autoriza e envia a foto do dependente pelo próprio link?
- **F5.** Precisa de prova de vida no link (piscar, virar o rosto) contra foto de foto? Os leitores
  já fazem isso no local.
- **F6.** Depois de gravada nos leitores, a selfie fica guardada na nuvem (permite regravar quando
  trocar o leitor) ou é apagada?
- **F7.** Validade do link: 48 h para moradores e até a hora da visita para visitantes está bom?

### Visitantes, veículos e regras do condomínio

- **V1.** O visitante precisa registrar documento ou foto, por regra do condomínio?
- **V2.** O morador pode liberar o visitante sozinho, ou a portaria sempre confirma?
- **V3.** Prestadores recorrentes (diarista, babá) têm dias e horários fixos?
- **V4.** Quem entrega a tag e cobra a 2ª via? Qual o limite de veículos por unidade? Visitante entra
  na garagem?
- **V5.** O morador abre o portão pelo app? O porteiro pode abrir de longe, ou só perto da portaria?
- **V6.** O morador vê câmeras? Se vir, quais (só áreas comuns)?
- **V7.** Controle de encomendas, reserva de áreas comuns ou comunicados para moradores entram
  nessas "outras frentes"?

### LGPD e dados

- **L1.** Quem é o controlador dos dados (o condomínio) e quem é o operador (a Excellence)? O jurídico
  de vocês redige o termo de biometria e o contrato com o condomínio?
- **L2.** Por quanto tempo guardar fotos de evento (proposto: 90 dias) e o histórico de acessos?
- **L3.** Quem atende os pedidos dos titulares: consultar, corrigir e apagar os próprios dados?

### Projeto stream-camera

- **S1.** Algum condomínio usa o stream-camera hoje? Há dados para migrar?
- **S2.** Posso trazer o agente e o driver para o monorepo e arquivar o stream-camera depois?
- **S3.** Qual condomínio é o piloto, e qual é o prazo desejado?

## 9. Próximo passo

Com as respostas, cada fase vira um ADR curto (no padrão de `docs/adr/`) e o desenvolvimento começa
pela Fase 1, que não depende de equipamento.
