import { type Permission, PERMISSION_KEYS, type RoleScope } from '@excellence/shared';

export interface RoleTemplate {
  /** Chave estável do modelo (o nome exibido pode ser renomeado pelo Admin). */
  key: 'admin' | 'hr' | 'manager' | 'employee' | 'porter' | 'syndic' | 'resident';
  name: string;
  description: string;
  requiresMfa: boolean;
  permissions: readonly Permission[];
  scopes: readonly RoleScope[];
  /**
   * Criado também nas empresas que já existem, na subida da API (perfis-modelo de módulos
   * novos). Os quatro primeiros só nascem com a empresa.
   */
  addToExistingCompanies?: boolean;
}

/** Leitura dos cadastros de estrutura, útil para quase todos os perfis de gestão. */
const STRUCTURE_READ: readonly Permission[] = [
  'units:read',
  'departments:read',
  'positions:read',
  'unions:read',
];

/**
 * Perfis criados com cada empresa. São só o ponto de partida: o Administrador pode
 * mudar permissões, escopos e exigência de MFA. O código nunca decide nada pelo nome ou
 * pela chave do perfil; só pelas permissões e escopos gravados.
 *
 * Cada etapa acrescenta aqui as permissões do seu módulo.
 */
export const DEFAULT_ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    key: 'admin',
    name: 'Administrador',
    description: 'Configura a empresa, os perfis, as permissões e os escopos.',
    requiresMfa: true,
    permissions: PERMISSION_KEYS,
    scopes: [{ type: 'company' }],
  },
  {
    key: 'hr',
    name: 'RH',
    description: 'Opera o sistema dentro do escopo definido pelo Administrador.',
    requiresMfa: true,
    permissions: [
      'roles:read',
      'users:read',
      // Perdeu o celular: o RH redefine o MFA (não o de quem tem mais permissões que ele).
      'users:reset_mfa',
      ...STRUCTURE_READ,
      'units:manage',
      'departments:manage',
      'positions:manage',
      'unions:manage',
      'employees:read',
      'employees:manage',
      'employees:import',
      'schedules:read',
      'schedules:manage',
      'schedules:assign',
      'time_entries:read',
      'time_entries:manage',
      'time_adjustments:approve',
      'medical_certificates:read',
      'medical_certificates:read_sensitive',
      'medical_certificates:manage',
      'medical_certificates:review',
      'announcements:manage',
      // Atende os chamados dos funcionários (ADR 0023).
      'conversations:manage',
      'patrols:read',
      'patrols:manage',
      'useful_links:manage',
      'benefits:manage',
      'payroll:manage',
    ],
    scopes: [{ type: 'company' }],
  },
  {
    key: 'manager',
    name: 'Gestor',
    description: 'Aprova ajustes e ausências da equipe, muda a escala dela e acompanha rondas.',
    requiresMfa: false,
    permissions: [
      ...STRUCTURE_READ,
      'employees:read',
      'schedules:read',
      // Muda a escala dos liderados (escopo: própria equipe; nunca a própria).
      'schedules:assign',
      'time_entries:read',
      'time_adjustments:approve',
      'medical_certificates:read',
      // Acompanha as rondas da equipe.
      'patrols:read',
    ],
    scopes: [{ type: 'own_team' }],
  },
  {
    key: 'employee',
    name: 'Funcionário',
    description: 'Bate ponto, envia atestados, faz rondas e consulta normas.',
    requiresMfa: false,
    permissions: [],
    scopes: [{ type: 'self' }],
  },
  {
    key: 'porter',
    name: 'Porteiro',
    description:
      'Opera a portaria do condomínio onde trabalha: moradores, visitantes, veículos, link do cadastro facial, acessos e abertura de portões.',
    requiresMfa: false,
    permissions: [
      'units:read',
      'residents:read',
      'residents:manage',
      'gate:read',
      'gate:open',
      'visitors:manage',
      'vehicles:manage',
    ],
    // Só o posto do próprio cadastro de funcionário (ADR 0025).
    scopes: [{ type: 'own_unit' }],
    addToExistingCompanies: true,
  },
  {
    key: 'syndic',
    name: 'Síndico',
    description:
      'Acompanha a portaria do condomínio onde mora: pessoas, visitantes, veículos e acessos.',
    requiresMfa: false,
    permissions: [
      'units:read',
      'residents:read',
      'residents:manage',
      'gate:read',
      'visitors:manage',
      'vehicles:manage',
    ],
    // O condomínio do cadastro de morador (ADR 0031).
    scopes: [{ type: 'own_unit' }],
    addToExistingCompanies: true,
  },
  {
    key: 'resident',
    name: 'Morador',
    description:
      'Convida visitantes, cadastra os veículos e acompanha os acessos da própria unidade.',
    requiresMfa: false,
    permissions: ['residents:read', 'gate:read', 'visitors:manage', 'vehicles:manage'],
    // Só a unidade residencial do próprio cadastro (ADR 0031).
    scopes: [{ type: 'own_residence' }],
    addToExistingCompanies: true,
  },
];
