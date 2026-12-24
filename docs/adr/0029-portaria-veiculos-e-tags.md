# 0029 — Portaria: veículos e tags veiculares

- **Status:** aceito
- **Data:** 2026-12-24

## Contexto

A função "Tags veiculares" (ADR 0025) promete: o morador cadastra o veículo e a portaria
ativa a tag. O agente (ADR 0026) já sincroniza cartões por pessoa (`cards`) com o driver
Intelbras. O equipamento de tag ainda não foi escolhido (pergunta E2 do plano).

## Decisão

- **Modelo `Vehicle`.**
  - Pertence ao condomínio e pode estar ligado a uma unidade e a um dono (pessoa do
    condomínio).
  - A placa fica normalizada, sem hífen e em maiúsculas. Vale o padrão antigo e o Mercosul.
  - Placa e tag são únicas no condomínio.
  - O código nos leitores usa o prefixo 3.
- **A tag é ativada pela portaria.** Ela é digitada ou lida e vale até ser desativada ou
  trocada. Cada ativação e desativação fica na auditoria.
- **Leitores.** Veículos ativos com tag entram no estado desejado como pessoa do tipo
  `vehicle`. Não levam rosto; a tag vai como cartão. Desativar a tag ou o veículo tira o
  cartão do leitor.
- **Histórico de acessos.** O evento procura o código em moradores, depois em visitantes e
  depois em veículos. O veículo aparece pela placa, com o modelo e a unidade.
- **Permissões.**
  - Para ver a lista: `residents:read`.
  - Para cadastrar e ativar tags: `vehicles:manage`, que entra no perfil Porteiro.
- **Tela** `/portaria/veiculos`. Ao cadastrar um veículo, o campo da tag abre logo em
  seguida.

## Consequências

- O cadastro pelo próprio morador fica para a fase 7, com o login dele. Ele usa este modelo
  e a portaria continua ativando a tag.
- Leitura de placa por câmera (LPR) fica para depois. O campo `plate` normalizado já serve
  para casar a leitura com o cadastro.
- Se o leitor de tag escolhido não for da linha Intelbras de controle de acesso, será
  preciso um driver novo no agente. O protocolo não muda.
