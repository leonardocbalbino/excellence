import { ACCESS_EVENT_RESULT_LABELS, type AccessEvent, type AccessPoint } from '@excellence/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, View } from 'react-native';
import { accessQueryKey } from '@/query-keys';
import {
  accessEventsKey,
  accessPointsKey,
  isOutOfScope,
  shortDateTime,
  useGateUnits,
} from '@/gate';
import { errorMessage, useApi } from '@/services';
import {
  Banner,
  Button,
  Card,
  Chip,
  EmptyState,
  haptics,
  Label,
  Screen,
  SectionTitle,
  Skeleton,
  styles,
  Touchable,
  useColors,
} from '@/ui';

/**
 * Portaria no app (fase 4): portões do condomínio com a abertura remota (quem tem permissão)
 * e os últimos acessos. O morador vê só os acessos da própria unidade (ADR 0031).
 */
export default function GateScreen() {
  const api = useApi();
  const { units, list, unit, choose } = useGateUnits();
  const access = useQuery({ queryKey: accessQueryKey, queryFn: () => api.access.mine() });
  const permissions = access.data?.permissions ?? [];
  const canOpen = permissions.includes('gate:open');
  // O morador já tem a aba Visitantes; o atalho é para o funcionário.
  const canVisitors =
    permissions.includes('visitors:manage') && access.data?.hasEmployeeRecord === true;
  const unitId = unit?.id ?? null;
  const points = useQuery({
    queryKey: [...accessPointsKey, unitId],
    queryFn: () => api.gate.accessPoints(unitId ?? ''),
    enabled: !!unitId,
    refetchInterval: 30_000,
    retry: (count, error) => !isOutOfScope(error) && count < 2,
  });
  const events = useQuery({
    queryKey: [...accessEventsKey, unitId],
    queryFn: () => api.gate.events({ unitId: unitId ?? '', limit: 30 }),
    enabled: !!unitId,
    refetchInterval: 10_000,
  });

  return (
    <Screen
      title="Portaria"
      subtitle={unit?.name ?? 'Portões e acessos do condomínio'}
      refreshing={events.isFetching && !events.isPending}
      onRefresh={() => {
        void events.refetch();
        void points.refetch();
      }}
    >
      {units.isError ? <Banner tone="warning">{errorMessage(units.error)}</Banner> : null}
      {units.isPending ? <Skeleton height={120} /> : null}
      {!units.isPending && !unit ? (
        <Card>
          <EmptyState
            icon="business-outline"
            title="Nenhum condomínio com portaria"
            text="A portaria ainda não foi ligada no seu condomínio."
          />
        </Card>
      ) : null}

      {list.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {list.map((u) => (
            <Touchable key={u.id} accessibilityRole="button" onPress={() => choose(u.id)}>
              <Chip tone={u.id === unitId ? 'primary' : 'muted'} label={u.name} />
            </Touchable>
          ))}
        </View>
      ) : null}

      {unit && canVisitors && unit.enabled.includes('visitors') ? (
        <Button
          label="Visitantes"
          icon="people-outline"
          variant="soft"
          onPress={() => router.push('/visitantes')}
        />
      ) : null}

      {unit && points.data?.length ? (
        <>
          <SectionTitle>Portões</SectionTitle>
          <Card>
            {points.data.map((point, i) => (
              <GateRow
                key={point.id}
                point={point}
                canOpen={canOpen}
                last={i === points.data.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}
      {points.isError && !isOutOfScope(points.error) ? (
        <Banner tone="warning">{errorMessage(points.error)}</Banner>
      ) : null}

      {unit ? (
        <>
          <SectionTitle>Últimos acessos</SectionTitle>
          {events.isError ? <Banner tone="warning">{errorMessage(events.error)}</Banner> : null}
          <Card>
            {events.isPending ? (
              <Skeleton height={60} />
            ) : events.data?.length ? (
              events.data.map((event, i) => (
                <EventRow key={event.id} event={event} last={i === events.data.length - 1} />
              ))
            ) : (
              <Label tone="muted">Nenhum acesso registrado ainda.</Label>
            )}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

function GateRow({
  point,
  canOpen,
  last,
}: {
  point: AccessPoint;
  canOpen: boolean;
  last: boolean;
}) {
  const api = useApi();
  const c = useColors();
  const queryClient = useQueryClient();
  const open = useMutation({
    mutationFn: () => api.gate.openAccessPoint(point.id),
    onSuccess: () => {
      haptics.success();
      void queryClient.invalidateQueries({ queryKey: accessEventsKey });
    },
    onError: (error) => {
      Alert.alert('Não foi possível abrir', errorMessage(error));
    },
  });
  const online = point.status.online && point.status.agentOnline;
  return (
    <View
      style={[
        styles.row,
        {
          gap: 10,
          paddingVertical: 10,
          borderBottomWidth: last ? 0 : 1,
          borderBottomColor: c.border,
        },
      ]}
    >
      <Ionicons name="enter-outline" size={22} color={online ? c.primary : c.mutedForeground} />
      <View style={{ flex: 1 }}>
        <Label style={{ fontWeight: '700' }} numberOfLines={1}>
          {point.name}
        </Label>
        <Label tone="muted" style={{ fontSize: 13 }}>
          {online ? 'Leitor online' : 'Leitor sem conexão'}
        </Label>
      </View>
      {canOpen ? (
        <View style={{ width: 110 }}>
          <Button
            label="Abrir"
            icon="lock-open-outline"
            loading={open.isPending}
            disabled={!point.enabled}
            onPress={() => {
              Alert.alert('Abrir o portão?', point.name, [
                { text: 'Cancelar', style: 'cancel' },
                { text: 'Abrir', onPress: () => open.mutate() },
              ]);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

function EventRow({ event, last }: { event: AccessEvent; last: boolean }) {
  const c = useColors();
  const who =
    event.subject?.name ??
    (event.openedBy ? `Aberto por ${event.openedBy.name}` : (event.detail ?? 'Não identificado'));
  return (
    <View
      style={[
        styles.row,
        {
          gap: 10,
          paddingVertical: 10,
          borderBottomWidth: last ? 0 : 1,
          borderBottomColor: c.border,
        },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Label style={{ fontWeight: '600' }} numberOfLines={1}>
          {who}
        </Label>
        <Label tone="muted" style={{ fontSize: 13 }} numberOfLines={1}>
          {shortDateTime(event.occurredAt)}
          {event.accessPoint ? ` · ${event.accessPoint.name}` : ''}
          {event.subject?.detail ? ` · ${event.subject.detail}` : ''}
        </Label>
      </View>
      <Chip
        tone={
          event.result === 'granted' ? 'success' : event.result === 'denied' ? 'warning' : 'muted'
        }
        label={ACCESS_EVENT_RESULT_LABELS[event.result]}
      />
    </View>
  );
}
