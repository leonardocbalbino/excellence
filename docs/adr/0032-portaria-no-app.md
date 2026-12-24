# 0032 — Portaria no app e retenção das fotos de evento

- **Status:** aceito
- **Data:** 2026-12-24

## Contexto

A fase 4 do plano da portaria leva a operação ao celular:

- o porteiro e o síndico abrem o portão e acompanham os acessos;
- o morador (ADR 0031) convida visitantes sem abrir o site.

Até aqui o app só aceitava quem tinha cadastro de funcionário.

O plano também fixou 90 dias para as fotos dos eventos de acesso. Nenhum job aplicava esse
prazo.

## Decisão

- **Quem entra no app.**
  - O funcionário continua entrando como antes.
  - Quem não é funcionário entra se o perfil tiver "portaria (ver)" ou "visitantes". É o
    **modo morador**: abas Portaria, Visitantes e Mais, sem ponto, rondas, benefícios, RH,
    espelho nem comunicados.
  - O resto continua vendo a tela "app do funcionário".
- **Aba Portaria.** Aparece para quem tem "portaria (ver)".
  - Lista os portões do condomínio. "Abrir" pede confirmação e só aparece com
    "portaria (abrir)".
  - Mostra os últimos acessos, atualizados a cada 10 segundos.
  - Para o morador, os portões ficam escondidos, porque a API recusa por escopo. Ele vê só
    os acessos da unidade dele.
- **Visitantes.** É uma aba no modo morador e um item em Mais para o funcionário.
  - O cadastro usa períodos prontos: agora (4 horas), hoje até 23:59 e amanhã o dia todo.
    Assim não entra nenhuma dependência nativa nova (seletor de data). Outro período se faz
    pelo site.
  - Com a facial ligada, o convite sai pelo botão de compartilhar do celular (WhatsApp e
    outros), com o link da selfie.
- **Câmeras no app ficam para depois.** Exigem um player nativo (expo-video) e um novo
  build. No celular elas continuam pelo site.
- **Retenção das fotos.** O job `AccessSnapshotCleanup` roda a cada 6 horas. Ele apaga do
  storage as fotos de eventos com mais de 90 dias, em lotes de 500. O evento continua no
  histórico, sem a imagem.

## Consequências

- O app precisa de nova versão nas lojas para morador e porteiro.
- A troca de empresa do super admin (ADR 0030) segue só no site.
- O prazo de 90 dias vale para todas as empresas. Se algum cliente pedir outro prazo, ele
  vira configuração da empresa.
