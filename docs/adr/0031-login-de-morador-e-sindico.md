# 0031 — Login de morador e síndico

- **Status:** aceito
- **Data:** 2026-12-24

## Contexto

O plano da portaria prevê duas personas novas:

- o **síndico**, que acompanha o condomínio inteiro;
- o **morador**, que convida visitantes, cadastra os veículos e vê os acessos da própria
  unidade.

A função "App do morador" (ADR 0025) já existe na pasta do posto. Até aqui, só funcionários
tinham login, e o escopo `own_unit` vinha do cadastro de funcionário.

## Decisão

- **Pessoa do condomínio ligada a um login.** `residents.user_id` aponta para o usuário, com
  chave composta por empresa. Quem tem `residents:manage` no condomínio dá o acesso, com a
  função "App do morador" ligada:
  - o login é o e-mail do cadastro;
  - a senha é temporária e precisa ser trocada no primeiro acesso;
  - o perfil padrão é **Morador** ou **Síndico**.

  O acesso pode ser desativado: as sessões abertas caem. Também pode ser reativado com
  senha nova.

- **Escopos.**
  - `own_unit` passa a valer também para quem mora. Ele vira o condomínio do cadastro de
    morador quando não há cadastro de funcionário. É o escopo do Síndico.
  - Novo `own_residence`: a unidade residencial do cadastro de morador. É o escopo do
    Morador. O `DataScope` ganha `residenceIds` e `residenceUnitIds`.
- **Onde a unidade residencial vale.** Só nas telas da portaria que separam por unidade:
  - pessoas;
  - unidades;
  - visitantes;
  - veículos;
  - acessos (das pessoas, visitas e veículos da unidade);
  - convite com link da selfie.

  Ali o filtro é o condomínio no escopo **ou** a unidade no escopo. O resto continua exigindo
  o condomínio inteiro no escopo: portões, abertura remota, câmeras, equipamentos e a ativação
  de tags. Isso vale mesmo que o perfil tenha a permissão. Quem só tem a unidade precisa da
  função "App do morador" ligada.

- **Perfis padrão novos**, criados também nas empresas existentes:
  - **Síndico**: pessoas (ver e cadastrar), portaria (ver), visitantes e veículos;
  - **Morador**: pessoas (ver), portaria (ver), visitantes e veículos.
- **O morador convida só para a própria unidade.** Ele não cria visita "para o condomínio" e
  não ativa tag.

## Consequências

- No site, o morador entra na área de gestão e vê só os itens da portaria que o perfil
  permite. O app ganha a aba da portaria (fase 4).
- Inativar a pessoa no cadastro não desativa o login sozinho. Use "Desativar acesso".
- Os testes de integração (Postgres) das regras de escopo ficam pendentes. O ambiente de
  desenvolvimento atual não tem Docker. As regras têm testes unitários (`gate-scope.test.ts`).
