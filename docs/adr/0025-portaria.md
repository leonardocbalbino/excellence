# 0025 — Portaria: funções por condomínio, moradores e perfil Porteiro

- **Status:** aceito
- **Data:** 2026-12-23

## Contexto

O Excellence vai ganhar a portaria do condomínio. O plano completo está em
`docs/plano-portaria.md`. A portaria inclui:

- câmeras;
- cadastro facial por link;
- tags veiculares;
- visitantes;
- app do morador e do síndico.

Respostas que orientam esta decisão (2026-12-23):

- O sistema pode ser vendido para outras empresas. Haverá um super admin de plataforma, acima das
  empresas.
- A portaria é remota, mas cada portaria opera só no próprio condomínio.
- Os leitores serão Intelbras, ainda sem equipamento na bancada.
- O link do cadastro facial sai por botão de compartilhar ou por e-mail. A selfie entra sem
  aprovação humana.
- O condomínio (síndico ou administração) e os porteiros podem pedir o link.

Esta ADR cobre a **fase 1** (fundação), que não depende de equipamento.

## Decisão

**Condomínio = posto**

- Não há cadastro paralelo de condomínios. A portaria fica na pasta do posto, aba **Portaria**.

**Funções por condomínio** (`unit_gate_features`)

- As funções são `cameras`, `face`, `vehicle_tags`, `visitors` e `resident_app`.
- Cada uma é ligada por posto. Uma função só aparece no condomínio onde estiver ligada.
- Só quem tem `gate_features:manage` **com escopo da empresa toda** liga ou desliga. Cada mudança
  fica na auditoria (`unit.gate_features_changed`).
- Um posto com pelo menos uma função ligada é um "condomínio com portaria". Só nele se cadastram
  unidades residenciais e pessoas.

**Unidades residenciais e pessoas** (`residences`, `residents`)

- A unidade residencial tem bloco (opcional) e número. É única no condomínio, sem diferenciar
  maiúsculas e minúsculas. A unicidade usa um índice SQL (`residences_unit_key`), listado em
  `sql-managed.json`.
- Uma unidade com pessoas vinculadas não pode ser excluída.
- A pessoa tem um tipo: proprietário, inquilino, dependente, prestador ou funcionário do
  condomínio. A unidade é obrigatória, exceto para prestador e funcionário do condomínio.
- Uma pessoa não é excluída, só desativada. Assim o histórico de acessos das próximas fases
  continua apontando para ela.

**Permissões e escopo**

- Novas permissões: `gate_features:manage`, `residents:read` e `residents:manage`.
- Novo escopo `own_unit` ("Posto onde trabalha"). Ele é resolvido no login a partir do
  `employee.unitId` do usuário. Sem posto no cadastro, o escopo não dá acesso a nada.
- Tudo da portaria respeita o escopo de postos do perfil. Fora do escopo, a resposta é 403.

**Perfil Porteiro**

- Tem `units:read`, `residents:read` e `residents:manage`, com escopo `own_unit`.
- Perfis de sistema ganham `template_key` (`admin`, `hr`, `manager`, `employee`, `porter`). A chave é
  única por empresa.
- Na inicialização, a API cria o Porteiro nas empresas que ainda não têm. Se a empresa já tiver um
  perfil com o mesmo nome, ele é adotado em vez de duplicado.
- Depois de criado, o perfil é da empresa: o admin pode mudar as permissões.

## Consequências

- O admin da empresa continua vendo e configurando tudo. O Admin recebe as permissões novas
  automaticamente, pelo `syncPermissionCatalog`.
- O porteiro e quem tiver um perfil com `own_unit` opera só o próprio condomínio, sem configuração
  por pessoa.
- O síndico pode ser montado hoje como perfil com escopo de postos específicos. O login próprio de
  síndico e morador (fora do cadastro de funcionários) fica para a fase 7.
- O super admin de plataforma, que vê todas as empresas, é uma entrega separada. Hoje
  `User.isSuperAdmin` só vale dentro da própria empresa.
- A situação facial da pessoa aparece como "sem facial" até a fase 2.

## Alternativas consideradas

- Cadastro próprio de condomínios, separado dos postos: duplicaria endereço, escalas e rondas, que
  já estão no posto.
- Ligar as funções pela empresa inteira: a portaria é vendida e ativada por condomínio.
- Porteiro com escopo de postos específicos, escolhidos à mão: obrigaria a editar o perfil a cada
  porteiro transferido. O `own_unit` acompanha o cadastro do funcionário.
- Excluir a pessoa de verdade: perderia o vínculo com os acessos e eventos futuros. O apagamento
  pedido pela LGPD terá fluxo próprio, junto da biometria (fase 2).
