import {
  CLOCK_BLOCK_MESSAGES,
  CLOCK_PHOTO_HINT,
  clockBlock,
  lateMinutesAt,
  nextPunch,
  PUNCH_ACTIONS,
  punchLabel,
} from '@excellence/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeInDown, FadeInRight } from 'react-native-reanimated';
import { SelfieCapture } from '@/camera';
import { ClockButton, type ClockButtonState } from '@/clock-button';
import { useClock } from '@/clock';
import { localTime, todayIso } from '@/format';
import { offlineQueue, useOfflineQueue } from '@/offline-queue';
import { clockDayKey, todayEntriesKey } from '@/query-keys';
import { errorMessage, useApi, useSession } from '@/services';
import {
  Banner,
  BRAND,
  Button,
  Card,
  Chip,
  Hero,
  haptics,
  Label,
  Screen,
  SectionTitle,
  styles,
  TextField,
  Touchable,
  useColors,
} from '@/ui';

const GEOFENCE: Record<string, { label: string; tone: 'success' | 'warning' | 'muted' }> = {
  inside: { label: 'No posto', tone: 'success' },
  outside: { label: 'Fora do posto', tone: 'warning' },
  no_location: { label: 'Sem localização', tone: 'muted' },
  no_fence: { label: 'Posto sem cerca', tone: 'muted' },
};

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * Registro de ponto (ADR 0012, ADR 0019). O horário oficial é o do servidor; sem conexão, a
 * marcação fica no aparelho com o horário em que foi feita e é enviada depois (sinalizada
 * como offline, até 72 h). Com a localização exigida, sem GPS não registra. A foto segue a
 * cerca do posto: sem cerca, é obrigatória (do local ou selfie); com cerca, não aparece. A
 * entrada ou a volta do intervalo depois da tolerância pede o motivo do atraso.
 */
export default function ClockScreen() {
  const api = useApi();
  const c = useColors();
  const now = useNow();
  const { settings, register } = useClock();
  const today = todayIso();
  const entries = useQuery({
    queryKey: [...todayEntriesKey, today],
    queryFn: () => api.time.mine(today, today),
  });
  // Dia de trabalho: escala, marcações do dia (o turno que vira a meia-noite fica no dia em
  // que começou) e as regras da empresa (almoço, folga).
  const day = useQuery({ queryKey: clockDayKey, queryFn: () => api.time.myDay() });
  const session = useSession();
  const queue = useOfflineQueue(session.status === 'authenticated' ? session.user.id : null).filter(
    (i) => i.kind === 'clock',
  );
  const [photo, setPhoto] = useState<string | null>(null);
  const [lateReason, setLateReason] = useState('');
  const [state, setState] = useState<ClockButtonState>('idle');
  const [message, setMessage] = useState<{
    tone: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);

  // Sem o dia (sem conexão desde a abertura), pede a foto: o servidor aceita com ou sem cerca.
  const usePhoto = day.data ? day.data.photoRequired : day.isError;
  const locationRequired = settings.data?.requireLocation ?? false;
  const effective = (entries.data ?? []).filter((e) => e.kind !== 'disregard' && !e.disregarded);
  const pendingQueue = queue.filter((i) => i.status === 'pending');
  const breakPunches = day.data?.breakPunches ?? false;
  const count = (day.data?.entries.length ?? effective.length) + pendingQueue.length;
  const next = nextPunch(breakPunches, count) ?? (count % 2 === 1 ? 'exit' : 'entry');
  const nextLabel = PUNCH_ACTIONS[next];
  // Recalculado aqui (e não só o da API) para contar as marcações que estão na fila offline.
  const blocked = day.data
    ? clockBlock({
        planned: day.data.planned,
        count,
        breakPunches,
        blockOffDay: day.data.blockOffDay,
      })
    : null;
  const shift = day.data?.planned.shift ?? null;
  const returnAt = next === 'break_end' ? (day.data?.expectedBreakEnd ?? null) : null;
  // Entrada ou volta do intervalo depois do horário mais a tolerância: pede o motivo. O prazo
  // da API vale para a marcação seguinte às que ela já conhece; com marcação na fila, não.
  const late = day.data && pendingQueue.length === 0 ? lateMinutesAt(day.data.lateAfter, now) : 0;
  const reasonMissing = late > 0 && lateReason.trim().length < 3;
  const offline = session.status === 'authenticated' && session.offline;

  const submit = async () => {
    setState('busy');
    setMessage(null);
    try {
      const result = await register(usePhoto ? photo : null, late > 0 ? lateReason.trim() : null);
      setPhoto(null);
      setLateReason('');
      setState('success');
      haptics.success();
      setMessage(
        result.status === 'sent'
          ? {
              tone: 'success',
              text: `Ponto registrado às ${result.entry.localTime} · ${GEOFENCE[result.entry.geofenceStatus]?.label ?? ''} · NSR ${result.entry.nsr}`,
            }
          : {
              tone: 'info',
              text: `Sem conexão: marcação das ${localTime(result.at)} guardada no aparelho. Ela é enviada sozinha quando a conexão voltar.`,
            },
      );
    } catch (error) {
      setState('error');
      haptics.error();
      setMessage({ tone: 'warning', text: errorMessage(error) });
    } finally {
      setTimeout(() => setState('idle'), 2200);
    }
  };

  return (
    <Screen
      title="Ponto"
      subtitle={now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
      refreshing={entries.isFetching || day.isFetching}
      onRefresh={() => {
        void entries.refetch();
        void day.refetch();
      }}
    >
      <Hero style={{ alignItems: 'center', gap: 6 }}>
        <Text
          style={{
            color: BRAND.gold,
            fontSize: 60,
            fontWeight: '800',
            fontVariant: ['tabular-nums'],
            letterSpacing: -1,
          }}
          accessibilityLabel={`Agora são ${now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
        >
          {now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          <Text style={{ fontSize: 26, color: '#ffffffaa' }}>
            :{String(now.getSeconds()).padStart(2, '0')}
          </Text>
        </Text>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          {locationRequired ? (
            <Chip tone="inverse" icon="location" label="Localização exigida" />
          ) : null}
          {usePhoto ? <Chip tone="inverse" icon="camera" label="Foto exigida" /> : null}
          {late > 0 ? (
            <Chip tone="inverse" icon="alarm" label={`${String(late)} min de atraso`} />
          ) : null}
          {offline ? <Chip tone="inverse" icon="cloud-offline" label="Sem conexão" /> : null}
        </View>
        {shift ? (
          <Label tone="inverse" style={{ opacity: 0.9, fontSize: 15, textAlign: 'center' }}>
            Turno {shift.start}–{shift.end} ·{' '}
            <Text style={{ fontWeight: '800', color: BRAND.goldLight }}>
              {returnAt ? `Retorno previsto ${returnAt}` : `Saída prevista ${shift.end}`}
            </Text>
          </Label>
        ) : null}

        {blocked ? (
          <View style={{ alignItems: 'center', gap: 8, paddingVertical: 18, paddingHorizontal: 8 }}>
            <Ionicons
              name={blocked === 'day_off' ? 'cafe-outline' : 'checkmark-done-circle-outline'}
              size={56}
              color={BRAND.gold}
            />
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>
              {blocked === 'day_off' ? 'Hoje é sua folga' : 'Jornada de hoje encerrada'}
            </Text>
            <Label tone="inverse" style={{ opacity: 0.85, textAlign: 'center' }}>
              {CLOCK_BLOCK_MESSAGES[blocked]}
            </Label>
          </View>
        ) : usePhoto && !photo ? (
          <View style={{ width: '100%', marginTop: 8, gap: 8 }}>
            <Label tone="inverse" style={{ textAlign: 'center', fontWeight: '700' }}>
              {CLOCK_PHOTO_HINT}
            </Label>
            <SelfieCapture onChange={setPhoto} />
          </View>
        ) : (
          <>
            {late > 0 ? (
              <View style={{ width: '100%', marginTop: 8 }}>
                <TextField
                  label={`Você está ${String(late)} min atrasado. Motivo do atraso`}
                  value={lateReason}
                  onChangeText={setLateReason}
                  multiline
                  maxLength={500}
                  placeholder="Ex.: ônibus atrasou; consulta médica."
                />
              </View>
            ) : null}
            <ClockButton
              label={nextLabel}
              state={state}
              disabled={reasonMissing}
              onPress={() => void submit()}
            />
            {reasonMissing ? (
              <Label tone="inverse" style={{ opacity: 0.85, fontSize: 13 }}>
                Escreva o motivo do atraso para registrar o ponto.
              </Label>
            ) : null}
          </>
        )}
        {!blocked && usePhoto && photo ? (
          <Label tone="inverse" style={{ opacity: 0.85, fontSize: 13 }}>
            Foto pronta. Toque no botão para registrar.
          </Label>
        ) : null}
        <Label tone="inverse" style={{ opacity: 0.8, fontSize: 12.5, textAlign: 'center' }}>
          Vale o horário do servidor (ou o do aparelho, se estiver sem conexão).
        </Label>
      </Hero>

      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}

      <SectionTitle
        action={
          <Touchable
            accessibilityRole="button"
            onPress={() => router.push('/espelho')}
            style={{ paddingVertical: 4 }}
          >
            <Label tone="primary" style={{ fontWeight: '700' }}>
              Ver espelho ›
            </Label>
          </Touchable>
        }
      >
        Hoje
      </SectionTitle>
      <Card>
        {effective.length === 0 && queue.length === 0 ? (
          <Label tone="muted">Nenhuma marcação hoje. Toque no botão acima para registrar.</Label>
        ) : null}
        {effective.map((entry, index) => {
          const geo = GEOFENCE[entry.geofenceStatus];
          return (
            <Animated.View
              key={entry.id}
              entering={FadeInRight.delay(Math.min(index, 6) * 40).duration(220)}
              style={[styles.row, { justifyContent: 'flex-start', gap: 12 }]}
            >
              <Timeline
                first={index === 0}
                last={index === effective.length - 1 && queue.length === 0}
                tone={c.primary}
              />
              <View style={{ flex: 1, paddingVertical: 8 }}>
                <Label style={{ fontWeight: '800', fontSize: 18, fontVariant: ['tabular-nums'] }}>
                  {entry.localTime}
                </Label>
                <Label tone="muted" style={{ fontSize: 13 }}>
                  {punchLabel(breakPunches, index)}
                </Label>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                {geo ? <Chip tone={geo.tone} label={geo.label} /> : null}
                {entry.offline ? (
                  <Chip tone="muted" icon="cloud-offline" label="Sem conexão" />
                ) : null}
              </View>
            </Animated.View>
          );
        })}
        {queue.map((item, index) => (
          <Animated.View
            key={item.id}
            entering={FadeInDown.duration(220)}
            style={[styles.row, { justifyContent: 'flex-start', gap: 12 }]}
          >
            <Timeline
              first={effective.length === 0 && index === 0}
              last={index === queue.length - 1}
              tone={item.status === 'failed' ? c.warning : c.mutedForeground}
            />
            <View style={{ flex: 1, paddingVertical: 8 }}>
              <Label style={{ fontWeight: '800', fontSize: 18 }}>{localTime(item.createdAt)}</Label>
              <Label tone={item.status === 'failed' ? 'warning' : 'muted'} style={{ fontSize: 13 }}>
                {item.status === 'failed'
                  ? `Não aceita: ${item.lastError ?? ''}`
                  : 'Aguardando conexão para enviar'}
              </Label>
            </View>
            {item.status === 'failed' ? (
              <Touchable
                accessibilityRole="button"
                accessibilityLabel="Descartar registro não aceito"
                onPress={() => void offlineQueue.discard(item.id)}
              >
                <Label tone="primary" style={{ fontWeight: '700' }}>
                  Descartar
                </Label>
              </Touchable>
            ) : (
              <Chip tone="muted" icon="time" label="Na fila" />
            )}
          </Animated.View>
        ))}
        {queue.some((i) => i.status === 'failed') ? (
          <Label tone="muted" style={{ fontSize: 13 }}>
            Registro não aceito? Peça o ajuste no espelho de ponto pelo site ou fale com o RH.
          </Label>
        ) : null}
      </Card>

      <Button
        label="Visualizar espelho de ponto"
        variant="soft"
        icon="calendar-outline"
        onPress={() => router.push('/espelho')}
      />
    </Screen>
  );
}

/** Bolinha e traço da linha do tempo das marcações. */
function Timeline({ first, last, tone }: { first: boolean; last: boolean; tone: string }) {
  return (
    <View style={{ width: 14, alignSelf: 'stretch', alignItems: 'center' }}>
      <View style={{ flex: 1, width: 2, backgroundColor: first ? 'transparent' : `${tone}55` }} />
      <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: tone }} />
      <View style={{ flex: 1, width: 2, backgroundColor: last ? 'transparent' : `${tone}55` }} />
    </View>
  );
}
