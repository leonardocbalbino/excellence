import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { type Permission, PERMISSIONS } from '@excellence/shared';
import type { PrismaClient } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { fromRoleScope } from '../domain/data-scope';
import { DEFAULT_ROLE_TEMPLATES } from '../domain/default-roles';

export function permissionParts(key: Permission): { resource: string; action: string } {
  const [resource = key, action = ''] = key.split(':');
  return { resource, action };
}

/**
 * Deixa a tabela `permissions` igual ao catálogo do código. É idempotente e seguro com
 * várias instâncias subindo ao mesmo tempo. Permissões removidas do código não são apagadas
 * (podem estar em perfis); só geram aviso.
 *
 * Permissão nova no catálogo vai também para os perfis que já tinham todas as outras (o
 * Administrador com acesso total). Sem isso, ninguém consegue concedê-la: só concede quem
 * tem (`assertCanGrant`). Perfis que o Administrador restringiu não ganham nada.
 *
 * Só grava o que falta ou mudou (sem transação: cada permissão é independente). Assim roda
 * rápido também por um túnel até o banco (bootstrap pelo GitHub Actions).
 */
export async function syncPermissionCatalog(
  prisma: Pick<PrismaClient, 'permission' | '$executeRaw'>,
) {
  const entries = Object.entries(PERMISSIONS) as [Permission, (typeof PERMISSIONS)[Permission]][];
  const rows = await prisma.permission.findMany({
    select: { key: true, resource: true, action: true, description: true, sensitive: true },
  });
  const current = new Map(rows.map((row) => [row.key, row]));
  const known = rows.map(({ key }) => key).filter((key) => key in PERMISSIONS);
  const added = entries.map(([key]) => key).filter((key) => !current.has(key));

  if (added.length > 0) {
    await prisma.permission.createMany({
      data: entries
        .filter(([key]) => added.includes(key))
        .map(([key, definition]) => ({ key, ...permissionParts(key), ...definition })),
      // Outra instância subindo ao mesmo tempo pode ter inserido antes.
      skipDuplicates: true,
    });
  }
  for (const [key, definition] of entries) {
    const row = current.get(key);
    const next = { ...permissionParts(key), ...definition };
    if (
      row &&
      (row.resource !== next.resource ||
        row.action !== next.action ||
        row.description !== next.description ||
        row.sensitive !== next.sensitive)
    ) {
      await prisma.permission.update({ where: { key }, data: next });
    }
  }
  // Catálogo vazio (banco novo): os perfis ainda não existem, não há o que completar.
  if (added.length > 0 && known.length > 0) {
    await prisma.$executeRaw`
      INSERT INTO "role_permissions" ("company_id", "role_id", "permission_key")
      SELECT r."company_id", r."id", added.key
      FROM "roles" r CROSS JOIN unnest(${added}::text[]) AS added(key)
      WHERE (SELECT count(*) FROM "role_permissions" rp
             WHERE rp."role_id" = r."id" AND rp."permission_key" = ANY(${known}::text[]))
            = ${known.length}
      ON CONFLICT ("role_id", "permission_key") DO NOTHING`;
  }
  const stored = await prisma.permission.findMany({ select: { key: true } });
  return stored.map(({ key }) => key).filter((key) => !(key in PERMISSIONS));
}

/**
 * Perfis-modelo de módulos novos (`addToExistingCompanies`) também nas empresas que já
 * existem. Procura pelo modelo de origem (`template_key`): um perfil renomeado pelo
 * Administrador não é recriado. Se já houver um perfil com o mesmo nome, ele é adotado como
 * o modelo, sem mudar o que o Administrador configurou. Depois de syncPermissionCatalog.
 */
export async function ensureRoleTemplates(
  prisma: Pick<PrismaClient, 'company' | 'role' | 'rolePermission' | 'roleScope'>,
): Promise<number> {
  const templates = DEFAULT_ROLE_TEMPLATES.filter((t) => t.addToExistingCompanies);
  if (templates.length === 0) return 0;
  const companies = await prisma.company.findMany({ select: { id: true } });
  let created = 0;
  for (const { id: companyId } of companies) {
    for (const template of templates) {
      const existing = await prisma.role.findFirst({
        where: { companyId, templateKey: template.key },
        select: { id: true },
      });
      if (existing) continue;
      const sameName = await prisma.role.findFirst({
        where: { companyId, name: template.name },
        select: { id: true },
      });
      if (sameName) {
        await prisma.role.update({
          where: { id: sameName.id },
          data: { templateKey: template.key },
        });
        continue;
      }
      const role = await prisma.role.create({
        data: {
          companyId,
          name: template.name,
          description: template.description,
          requiresMfa: template.requiresMfa,
          isSystem: true,
          templateKey: template.key,
        },
        select: { id: true },
      });
      await prisma.rolePermission.createMany({
        data: template.permissions.map((permissionKey) => ({
          companyId,
          roleId: role.id,
          permissionKey,
        })),
        skipDuplicates: true,
      });
      await prisma.roleScope.createMany({
        data: template.scopes.map((scope) => ({
          companyId,
          roleId: role.id,
          ...fromRoleScope(scope),
        })),
      });
      created += 1;
    }
  }
  return created;
}

@Injectable()
export class PermissionCatalogSync implements OnApplicationBootstrap {
  private readonly logger = new Logger(PermissionCatalogSync.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const stale = await syncPermissionCatalog(this.prisma);
      if (stale.length > 0)
        this.logger.warn({ stale }, 'Permissões no banco que não existem mais no código');
      const roles = await ensureRoleTemplates(this.prisma);
      if (roles > 0) this.logger.log({ roles }, 'Perfis-modelo novos criados nas empresas');
    } catch (error) {
      // Sem banco no boot, a API sobe mesmo assim; o /health/ready acusa o problema.
      this.logger.error({ err: error }, 'Falha ao sincronizar o catálogo de permissões');
    }
  }
}
