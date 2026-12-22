import type { PatrolRun } from '@excellence/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { formatDate, todayIso } from '@/format';
import {
  runStatusText,
  runStatusTone,
  shiftDate,
  SLOT_STATUS,
  SLOT_TONE,
  zonedTime,
} from '@/patrol-labels';
import { patrolBoardKey } from '@/query-keys';
import { errorMessage, useApi } from '@/services';
import {
  Banner,
  Card,
  Chip,
  EmptyState,
  Label,
  ProgressBar,
  Screen,
  SectionTitle,
  Skeleton,
  styles,
  Title,
  Touchable,
  useColors,
} from '@/ui';

function openRun(id: string) {
  router.push({ pathname: '/acompanhar-rondas/[id]', params: { id } });
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <Card style={{ flex: 1, minWidth: '45%', gap: 2, paddingVertical: 12 }}>
      <Label tone="muted" style={{ fontSize: 13 }}>
        {label}
      </Label>
      <Title style={{ fontSize: 26 }}>{value}</Title>
      {warn && value > 0 ? <Chip tone="warning" label="Atenção" /> : null}
    </Card>
  );
}

function RunRow({ run, last }: { run: PatrolRun; last: boolean }) {
  const c = useColors();
  return (
    <Touchable
      accessibilityRole="button"
      accessibilityLabel={`${run.route.name}, ${run.employee.name}, ${runStatusText(run)}`}
      onPress={() => openRun(run.id)}
      style={{
        gap: 8,
        paddingVertical: 12,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.border,
      }}
    >
      <View style={[styles.row, { gap: 10 }]}>
        <View style={{ flex: 1 }}>
          <Label style={{ fontWeight: '700' }} numberOfLines={1}>
            {run.route.name}
          </Label>
          <Label tone="muted" style={{ fontSize: 13 }} numberOfLines={1}>
            {zonedTime(run.startedAt, run.timezone)} · {run.employee.name}
            {run.scheduledFor ? '' : ' · fora de horário'}
          </Label>
        </View>
        <Chip tone={runStatusTone(run)} label={runStatusText(run)} />
        <Ionicons name="chevron-forward" size={18} color={c.mutedForeground} />
      </View>
      <View style={[styles.row, { gap: 10 }]}>
        <View style={{ flex: 1 }}>
          <ProgressBar value={run.total > 0 ? run.checked / run.total : 0} />
        </View>
        <Label tone="muted" style={{ fontSize: 13 }}>
          {run.checked} de {run.total} pontos
        </Label>
      </View>
    </Touchable>
  );
}

/**
 * Rondas do dia (gestão), como no site: em andamento, feitas e horários previstos, dentro
 * do escopo do perfil. Só aparece para quem tem a permissão de ver as rondas.
 */
export default function PatrolBoardScreen() {
  const api = useApi();
  const c = useColors();
  const today = todayIso();
  const [date, setDate] = useState(today);
  const board = useQuery({
    queryKey: [...patrolBoardKey, date],
    queryFn: () => api.patrols.board(date),
    refetchInterval: date === today ? 30_000 : false,
  });
  const runs = board.data?.runs ?? [];
  const slots = board.data?.slots ?? [];
  const active = runs.filter((r) => r.status === 'in_progress');
  const done = runs.filter((r) => r.status !== 'in_progress');
  const missed = slots.filter((s) => s.status === 'missed').length;

  return (
    <Screen
      title="Acompanhar rondas"
      subtitle="Rondas da sua equipe e os horários previstos"
      back
      refreshing={board.isFetching && !board.isPending}
      onRefresh={() => void board.refetch()}
    >
      <Card style={[styles.row, { paddingVertical: 8 }]}>
        <Touchable
          accessibilityRole="button"
          accessibilityLabel="Dia anterior"
          onPress={() => setDate(shiftDate(date, -1))}
          style={{ padding: 8 }}
        >
          <Ionicons name="chevron-back" size={22} color={c.primary} />
        </Touchable>
        <View style={{ alignItems: 'center' }}>
          <Label style={{ fontWeight: '700' }}>{date === today ? 'Hoje' : formatDate(date)}</Label>
          {date === today ? (
            <Label tone="muted" style={{ fontSize: 12 }}>
              {formatDate(date)} · atualiza sozinho
            </Label>
          ) : (
            <Touchable accessibilityRole="button" onPress={() => setDate(today)}>
              <Label tone="primary" style={{ fontSize: 12, fontWeight: '700' }}>
                Voltar para hoje
              </Label>
            </Touchable>
          )}
        </View>
        <Touchable
          accessibilityRole="button"
          accessibilityLabel="Próximo dia"
          accessibilityState={{ disabled: date >= today }}
          disabled={date >= today}
          onPress={() => setDate(shiftDate(date, 1))}
          style={{ padding: 8, opacity: date >= today ? 0.3 : 1 }}
        >
          <Ionicons name="chevron-forward" size={22} color={c.primary} />
        </Touchable>
      </Card>

      {board.isError ? <Banner tone="warning">{errorMessage(board.error)}</Banner> : null}

      {board.isPending ? (
        <>
          <Skeleton height={80} />
          <Skeleton height={140} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Stat label="Em andamento" value={active.length} />
            <Stat label="Concluídas" value={runs.filter((r) => r.status === 'completed').length} />
            <Stat
              label="Incompletas"
              value={runs.filter((r) => r.status === 'incomplete').length}
              warn
            />
            <Stat label="Não iniciadas" value={missed} warn />
          </View>

          <SectionTitle>Rondas agora</SectionTitle>
          <Card>
            {active.length === 0 ? (
              <Label tone="muted">Nenhuma ronda em andamento.</Label>
            ) : (
              active.map((run, i) => (
                <RunRow key={run.id} run={run} last={i === active.length - 1} />
              ))
            )}
          </Card>

          <SectionTitle>Horários previstos</SectionTitle>
          <Card>
            {slots.length === 0 ? (
              <Label tone="muted">Nenhum horário previsto neste dia.</Label>
            ) : (
              slots.map((slot, i) => {
                const runId = slot.runId;
                const content = (
                  <View style={[styles.row, { gap: 10 }]}>
                    <Label style={{ fontWeight: '700', width: 50, fontVariant: ['tabular-nums'] }}>
                      {slot.localTime}
                    </Label>
                    <View style={{ flex: 1 }}>
                      <Label style={{ fontWeight: '600' }} numberOfLines={1}>
                        {slot.route.name}
                      </Label>
                      <Label tone="muted" style={{ fontSize: 13 }} numberOfLines={1}>
                        {slot.unit.name}
                      </Label>
                    </View>
                    <Chip tone={SLOT_TONE[slot.status]} label={SLOT_STATUS[slot.status]} />
                    {runId ? (
                      <Ionicons name="chevron-forward" size={18} color={c.mutedForeground} />
                    ) : (
                      <View style={{ width: 18 }} />
                    )}
                  </View>
                );
                const rowStyle = {
                  paddingVertical: 10,
                  borderBottomWidth: i === slots.length - 1 ? 0 : 1,
                  borderBottomColor: c.border,
                };
                return runId ? (
                  <Touchable
                    key={`${slot.route.id}-${slot.at}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Ver ronda das ${slot.localTime}, ${slot.route.name}`}
                    onPress={() => openRun(runId)}
                    style={rowStyle}
                  >
                    {content}
                  </Touchable>
                ) : (
                  <View key={`${slot.route.id}-${slot.at}`} style={rowStyle}>
                    {content}
                  </View>
                );
              })
            )}
          </Card>

          <SectionTitle>Rondas encerradas</SectionTitle>
          {done.length === 0 ? (
            <Card>
              <EmptyState icon="shield-checkmark-outline" title="Nenhuma ronda encerrada" />
            </Card>
          ) : (
            <Card>
              {done.map((run, i) => (
                <RunRow key={run.id} run={run} last={i === done.length - 1} />
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
