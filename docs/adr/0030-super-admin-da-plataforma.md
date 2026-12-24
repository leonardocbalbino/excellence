# 0030 — Super admin da plataforma

- **Status:** aceito
- **Data:** 2026-12-24

## Contexto

O sistema vai ser vendido a outras empresas (resposta P1 do plano da portaria). Cada empresa
continua isolada pelo `company_id` (ADR 0002). Mas alguém da Excellence precisa ver todas as
empresas, criar empresas novas e entrar numa delas para dar suporte.

Já existia a marca `users.is_super_admin` ("conta de desenvolvedor"), ligada direto no banco.
Ela dava todas as permissões, mas só dentro da empresa do próprio cadastro.

## Decisão

- **A mesma marca vale para a plataforma.** Ela continua sendo ligada só no banco, nunca
  pela tela. Quem a tem:
  - vê a lista de empresas;
  - cria empresas;
  - entra em qualquer uma.
- **Entrar numa empresa é trocar de sessão** (`POST /auth/switch-company`):
  1. a família atual do refresh token é revogada;
  2. começa uma nova, gravada com a empresa escolhida;
  3. o access token sai com essa empresa.

  Assim, o isolamento por empresa (`TenantPrismaService`) continua igual: o super admin passa
  a operar dentro da outra empresa como qualquer usuário dela.

- **Permissões fora da empresa do cadastro.** O `AccessResolver` dá o catálogo todo com escopo
  de empresa, e só para o super admin. Perfis e o cadastro de funcionário dele não valem lá.
  Usuário comum com sessão em outra empresa não recebe acesso, e o refresh é recusado.
- **Auditoria.** `platform.company_entered` fica registrado na empresa visitada e na de origem.
  Tudo o que o super admin fizer dentro da empresa fica na auditoria dela com o nome dele.
- **Nova empresa** (`POST /platform/companies`):
  - cria a empresa e todos os perfis padrão;
  - liga o perfil Funcionário como padrão das contas novas;
  - cria o primeiro administrador com senha temporária, que precisa ser trocada no primeiro
    acesso;
  - a senha aparece uma vez só, na tela.
- **Site.**
  - O item "Empresas da plataforma" aparece no menu da conta.
  - A tela `/plataforma/empresas` lista as empresas, cria empresas e tem o botão "Entrar".
  - Dentro de outra empresa, um aviso fixo mostra "Modo suporte" e o botão para voltar.
  - A troca recarrega o site, para não sobrar dado da empresa anterior em memória.

## Consequências

- Algumas ações gravam o usuário com chave composta (usuário + empresa): mensagem em
  conversa, ocorrência de ronda resolvida, perfis atribuídos ao próprio usuário. Elas falham
  no modo suporte, porque o cadastro do super admin é de outra empresa. Para operar de
  verdade numa empresa, crie um usuário nela.
- O app (Expo) não tem a troca de empresa. O suporte é feito pelo site.
- Para marcar alguém como super admin:
  `UPDATE users SET is_super_admin = true WHERE email = '<email>';`
