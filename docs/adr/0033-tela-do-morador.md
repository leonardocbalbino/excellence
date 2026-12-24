# 0033 — Tela do morador no site

- **Status:** aceito
- **Data:** 2026-12-24

## Contexto

O perfil Morador (ADR 0031) tem estas permissões:

- pessoas (ver);
- portaria (ver);
- visitantes;
- veículos.

O site monta a área de gestão só pelas permissões. Com isso, o morador recebia o menu da
portaria inteiro: Ao vivo, Moradores e unidades e Visão geral. São as telas do porteiro e do
síndico. Os dados vinham filtrados pela unidade dele, mas as telas eram de operação.

## Decisão

- **A API informa quem é só morador.** O `GET /me/access` devolve `residentOnly`. Ele vale
  quando o usuário não tem cadastro de funcionário e todas as permissões dele alcançam só a
  própria unidade residencial.
- **Menu do morador.** Para ele, o site não mostra a área de gestão. O menu tem:
  - Minha unidade (o início);
  - Acessos;
  - Visitantes;
  - Veículos e tags.

  As outras páginas da gestão mostram "Acesso negado", mesmo abertas pelo endereço.

- **Minha unidade** é só para ver:
  - as pessoas cadastradas e a situação da facial de cada uma;
  - os veículos e se a tag está ativa.

  A facial e a tag continuam com a portaria.

- **Visitantes e veículos continuam com o morador.** Ele convida visitantes e cadastra ou edita
  os veículos da própria unidade. Na tela de veículos ele vê a tag, mas não ativa nem desativa.
  A API já recusava isso para ele (ADR 0031).
- **O perfil Morador não muda.** As permissões ficam as mesmas.

## Consequências

- O app ainda não tem a tela Minha unidade. No modo morador, ele mostra Portaria (acessos) e
  Visitantes (ADR 0032).
