import { PERMISSION_KEYS } from '@excellence/shared';
import { describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { AccessResolver } from './access-resolver.service';

const HOME = '01900000-0000-7000-8000-0000000000c1';
const OTHER = '01900000-0000-7000-8000-0000000000c2';
const USER = '01900000-0000-7000-8000-0000000000a1';

function resolverFor(user: { isSuperAdmin: boolean } | null) {
  const row = user && {
    companyId: HOME,
    isActive: true,
    mfaEnabled: false,
    mustChangePassword: false,
    isSuperAdmin: user.isSuperAdmin,
    employee: { unitId: '01900000-0000-7000-8000-0000000000u1' },
    userRoles: [
      {
        role: {
          requiresMfa: false,
          permissions: [{ permissionKey: 'gate:read' }],
          scopes: [{ type: 'own_unit', unitId: null, departmentId: null }],
        },
      },
    ],
  };
  const prisma = { user: { findUnique: () => Promise.resolve(row) } };
  return new AccessResolver(prisma as unknown as PrismaService);
}

describe('AccessResolver em outra empresa (ADR 0030)', () => {
  it('usuário comum não tem acesso fora da empresa do cadastro', async () => {
    expect(await resolverFor({ isSuperAdmin: false }).resolve(USER, OTHER)).toBeNull();
  });

  it('super admin visitando recebe o catálogo todo com escopo de empresa', async () => {
    const access = await resolverFor({ isSuperAdmin: true }).resolve(USER, OTHER);
    expect(access?.companyId).toBe(OTHER);
    expect(access?.permissions.size).toBe(PERMISSION_KEYS.length);
    expect(access?.permissions.get('gate:read')?.companyWide).toBe(true);
  });

  it('na própria empresa os perfis valem como sempre', async () => {
    const access = await resolverFor({ isSuperAdmin: false }).resolve(USER, HOME);
    expect([...(access?.permissions.keys() ?? [])]).toEqual(['gate:read']);
    expect(access?.permissions.get('gate:read')?.companyWide).toBe(false);
  });
});
