# 0028 — Portaria: visitantes com validade

- **Status:** aceito
- **Data:** 2026-12-24

## Contexto

A portaria remota precisa liberar quem não mora no condomínio: visitas, prestadores e
entregas. A função "Visitantes e convites" já existia na pasta do posto (ADR 0025), mas não
havia nada por trás dela.

O protocolo do agente (ADR 0026) já leva `validFrom`/`validUntil` por pessoa. O driver
Intelbras já grava esses campos no leitor.

## Decisão

- **Modelo `Visitor` separado de `Resident`.** Visitas são muitas e passageiras e têm período
  próprio. Misturar com moradores poluiria a lista e as regras.
  - O visitante pertence ao condomínio e pode estar ligado a uma unidade visitada.
  - Tipos: visita, prestador de serviço ou entrega.
  - Período de até 30 dias. Acima disso, a pessoa é cadastrada como prestador do condomínio.
  - O código nos leitores usa o prefixo 2, que não colide com o 1 dos moradores.
- **Situação calculada pelo relógio:**
  - agendada (antes do início);
  - liberada agora;
  - encerrada (fim passou);
  - cancelada.

  Visita encerrada ou cancelada não muda mais. Para outra vinda, cadastra-se outra visita.

- **Selfie pelo mesmo link da facial.** O `GateEnrollmentLink` passa a apontar para um
  morador ou para um visitante. Para o visitante:
  - o link vale até o fim da visita, se isso vier antes das 48 h;
  - a página pública mostra o período.

  Exige as funções "Facial" e "Visitantes" ligadas.

- **Leitores.** Entram as visitas não canceladas e não encerradas que já têm rosto, inclusive
  as agendadas. O leitor recebe o período e só libera dentro dele, mesmo sem internet.
  Encerrada ou cancelada a visita, ela some do estado desejado e o agente apaga o cadastro do
  leitor.
- **Rosto apagado depois da visita (LGPD).** O `VisitorFaceCleanup` roda de hora em hora.
  Uma hora depois do fim, apaga a foto do storage e registra `gate.face_expired` na
  auditoria. Cancelar a visita apaga o rosto na hora e invalida o link.
- **Histórico de acessos.** O evento do leitor procura o código entre moradores e depois
  entre visitantes. O visitante aparece com o tipo e a unidade visitada.
- **Permissão `visitors:manage`.** Dá acesso a ver e cadastrar visitantes e enviar o
  convite. Entra no perfil Porteiro, com o escopo do condomínio onde ele trabalha.
- **Tela** `/portaria/visitantes`:
  - duas listas: "Atuais e próximas" e "Encerradas";
  - cadastro com início e fim na hora local;
  - logo depois de cadastrar, abre o convite com o link da selfie.

## Consequências

- O convite feito pelo próprio morador fica para a fase 7, que traz o login do morador. Ele
  usa este mesmo modelo, com escopo da própria unidade.
- Sem leitor facial, a visita serve como registro para o porteiro, que libera pela abertura
  remota.
- QR code de convite não entra agora. Ele depende de leitor com câmera de QR, que ainda não
  foi escolhido.
