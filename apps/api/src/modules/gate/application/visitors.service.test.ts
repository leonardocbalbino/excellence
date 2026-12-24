import { describe, expect, it } from 'vitest';
import { visitorStatus } from './visitors.service';

const now = new Date('2026-12-24T12:00:00.000Z');
const at = (iso: string) => new Date(iso);

describe('visitorStatus', () => {
  it('agendada antes do início, liberada no período e encerrada depois', () => {
    const visit = {
      validFrom: at('2026-12-24T14:00:00.000Z'),
      validUntil: at('2026-12-24T18:00:00.000Z'),
      cancelledAt: null,
    };
    expect(visitorStatus(visit, now)).toBe('scheduled');
    expect(visitorStatus(visit, at('2026-12-24T15:00:00.000Z'))).toBe('active');
    expect(visitorStatus(visit, at('2026-12-24T18:00:00.000Z'))).toBe('ended');
  });

  it('cancelada vale mais que o período', () => {
    expect(
      visitorStatus(
        {
          validFrom: at('2026-12-24T10:00:00.000Z'),
          validUntil: at('2026-12-24T18:00:00.000Z'),
          cancelledAt: at('2026-12-24T11:00:00.000Z'),
        },
        now,
      ),
    ).toBe('cancelled');
  });
});
