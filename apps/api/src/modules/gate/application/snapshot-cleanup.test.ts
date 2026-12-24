import { describe, expect, it, vi } from 'vitest';
import { RequestContext } from '../../../common/context/request-context';
import type { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import type { FilesService } from '../../files/application/files.service';
import { AccessSnapshotCleanup, SNAPSHOT_RETENTION_DAYS } from './snapshot-cleanup';

const now = new Date('2026-12-24T12:00:00.000Z');

function setup(rows: { id: string; companyId: string; snapshotFileId: string | null }[]) {
  const findMany = vi.fn().mockResolvedValue(rows);
  const update = vi.fn().mockResolvedValue({});
  const companies: string[] = [];
  const destroy = vi.fn((id: string) => {
    companies.push(`${RequestContext.current()?.companyId ?? ''}:${id}`);
    return Promise.resolve();
  });
  const prisma = { accessEvent: { findMany, update } } as unknown as PrismaService;
  const files = { destroy } as unknown as FilesService;
  return { job: new AccessSnapshotCleanup(prisma, files), findMany, update, destroy, companies };
}

describe('AccessSnapshotCleanup', () => {
  it('busca só fotos mais antigas que a retenção', async () => {
    const { job, findMany } = setup([]);
    await job.run(now);
    const where = (findMany.mock.calls[0]?.[0] as { where: { occurredAt: { lt: Date } } }).where;
    const days = (now.getTime() - where.occurredAt.lt.getTime()) / 86_400_000;
    expect(days).toBe(SNAPSHOT_RETENTION_DAYS);
  });

  it('solta a referência e apaga o arquivo no contexto da empresa do evento', async () => {
    const { job, update, companies } = setup([
      { id: 'e1', companyId: 'c1', snapshotFileId: 'f1' },
      { id: 'e2', companyId: 'c2', snapshotFileId: 'f2' },
    ]);
    expect(await job.run(now)).toBe(2);
    expect(update).toHaveBeenCalledWith({ where: { id: 'e1' }, data: { snapshotFileId: null } });
    expect(companies).toEqual(['c1:f1', 'c2:f2']);
  });
});
