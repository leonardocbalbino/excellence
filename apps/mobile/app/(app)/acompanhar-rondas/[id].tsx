import { formatOccurrenceNumber, type PatrolRun } from '@excellence/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Image, Linking, View } from 'react-native';
import { CHECKIN_LOCATION, runStatusText, runStatusTone, zonedTime } from '@/patrol-labels';
import { patrolBoardKey } from '@/query-keys';
import { errorMessage, useApi } from '@/services';
import {
  Banner,
  Card,
  Chip,
  Label,
  Screen,
  SectionTitle,
  Skeleton,
  styles,
  Title,
  Touchable,
  useColors,
} from '@/ui';

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ width: '50%', paddingVertical: 6 }}>
      <Label tone="muted" style={{ fontSize: 13 }}>
        {label}
      </Label>
      <Label style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>{value}</Label>
    </View>
  );
}

function RunPhoto({ runId, photo }: { runId: string; photo: PatrolRun['photos'][number] }) {
  const api = useApi();
  const c = useColors();
  const link = useQuery({
    queryKey: [...patrolBoardKey, 'run', runId, 'photo', photo.id],
    queryFn: () => api.patrols.runPhoto(runId, photo.id),
    // O link é temporário: renova antes de vencer.
    staleTime: 4 * 60_000,
  });
  const caption = `${photo.localTime} · ${photo.point?.name ?? 'Fora dos pontos'}`;
  return (
    <View style={{ width: '48%', gap: 4 }}>
      {link.data ? (
        <Touchable
          accessibilityRole="imagebutton"
          accessibilityLabel={`Abrir foto, ${caption}`}
          onPress={() => void Linking.openURL(link.data.url)}
        >
          <Image
            source={{ uri: link.data.url }}
            style={{ width: '100%', aspectRatio: 1, borderRadius: 12, backgroundColor: c.muted }}
          />
        </Touchable>
      ) : link.isError ? (
        <Label tone="warning" style={{ fontSize: 13 }}>
          Não foi possível abrir a foto.
        </Label>
      ) : (
        <Skeleton height={150} />
      )}
      <Label style={{ fontSize: 13 }}>{caption}</Label>
    </View>
  );
}

/** Detalhe de uma ronda: quem fez, quando, cada ponto, ocorrências e fotos no local. */
export default function PatrolRunDetailScreen() {
  const api = useApi();
  const c = useColors();
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const run = useQuery({
    queryKey: [...patrolBoardKey, 'run', id],
    queryFn: () => api.patrols.get(id),
    refetchInterval: (query) => (query.state.data?.status === 'in_progress' ? 30_000 : false),
  });
  const data = run.data;
  const month = data ? data.startedAt.slice(0, 7) : null;
  const occurrences = useQuery({
    queryKey: [...patrolBoardKey, 'occurrences', data?.unit.id, month],
    queryFn: () => api.patrols.occurrences({ unitId: data?.unit.id, month: month ?? undefined }),
    enabled: !!data,
    select: (list) => list.filter((o) => o.runId === id),
  });

  return (
    <Screen
      back
      refreshing={run.isFetching && !run.isPending}
      onRefresh={() => {
        void run.refetch();
        void occurrences.refetch();
      }}
    >
      {run.isError ? <Banner tone="warning">{errorMessage(run.error)}</Banner> : null}
      {run.isPending ? (
        <>
          <Skeleton height={120} />
          <Skeleton height={240} />
        </>
      ) : data ? (
        <>
          <Card>
            <Label tone="muted">{data.unit.name}</Label>
            <Title>{data.route.name}</Title>
            <Label>{data.employee.name}</Label>
            <View style={{ flexDirection: 'row' }}>
              <Chip tone={runStatusTone(data)} label={runStatusText(data)} />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              <Info
                label="Horário previsto"
                value={
                  data.scheduledFor
                    ? zonedTime(data.scheduledFor, data.timezone)
                    : 'Fora de horário'
                }
              />
              <Info label="Início" value={zonedTime(data.startedAt, data.timezone)} />
              <Info label="Término previsto" value={zonedTime(data.expectedEndAt, data.timezone)} />
              <Info
                label="Término"
                value={data.finishedAt ? zonedTime(data.finishedAt, data.timezone) : '—'}
              />
            </View>
          </Card>

          {data.finishNote ? (
            <Banner tone={data.status === 'incomplete' ? 'warning' : 'info'}>
              {data.status === 'incomplete'
                ? 'Motivo do encerramento: '
                : 'Comentário de quem fez: '}
              {data.finishNote}
            </Banner>
          ) : null}

          <SectionTitle>
            Pontos ({data.checked} de {data.total})
          </SectionTitle>
          <Card>
            {data.points.map((point, index) => (
              <View
                key={point.id}
                style={[
                  styles.row,
                  {
                    gap: 10,
                    paddingVertical: 10,
                    alignItems: 'flex-start',
                    borderBottomWidth: index === data.points.length - 1 ? 0 : 1,
                    borderBottomColor: c.border,
                  },
                ]}
              >
                <Ionicons
                  name={point.checkin ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={point.checkin ? c.success : c.mutedForeground}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Label style={{ fontWeight: '600' }}>
                    {index + 1}. {point.name}
                  </Label>
                  {point.checkin ? (
                    <Label tone="muted" style={{ fontSize: 13 }}>
                      {CHECKIN_LOCATION[point.checkin.geofenceStatus]}
                      {point.checkin.distanceMeters !== null
                        ? ` (${String(Math.round(point.checkin.distanceMeters))} m)`
                        : ''}
                      {point.checkin.outOfOrder ? ' · fora de ordem' : ''}
                      {point.checkin.offline ? ' · lido sem sinal' : ''}
                    </Label>
                  ) : (
                    <Label tone="muted" style={{ fontSize: 13 }}>
                      Não registrado
                    </Label>
                  )}
                </View>
                {point.checkin ? (
                  <Label style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                    {point.checkin.localTime}
                  </Label>
                ) : null}
              </View>
            ))}
          </Card>

          {occurrences.data && occurrences.data.length > 0 ? (
            <>
              <SectionTitle>Ocorrências ({occurrences.data.length})</SectionTitle>
              {occurrences.data.map((o) => (
                <Card key={o.id} style={{ gap: 6 }}>
                  <View style={[styles.row, { gap: 8 }]}>
                    <Label style={{ fontWeight: '700' }}>
                      {formatOccurrenceNumber(o.number)} · {o.localTime}
                    </Label>
                    <Chip
                      tone={o.status === 'resolved' ? 'success' : 'warning'}
                      label={o.status === 'resolved' ? 'Resolvida' : 'Aberta'}
                    />
                  </View>
                  {o.point ? (
                    <Label tone="muted" style={{ fontSize: 13 }}>
                      {o.point.name}
                    </Label>
                  ) : null}
                  <Label>{o.description}</Label>
                  {o.hasPhoto ? <OccurrencePhoto id={o.id} /> : null}
                </Card>
              ))}
            </>
          ) : null}

          {data.photos.length > 0 ? (
            <>
              <SectionTitle>Fotos no local ({data.photos.length})</SectionTitle>
              <Card>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {data.photos.map((photo) => (
                    <RunPhoto key={photo.id} runId={data.id} photo={photo} />
                  ))}
                </View>
              </Card>
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function OccurrencePhoto({ id }: { id: string }) {
  const api = useApi();
  const c = useColors();
  const link = useQuery({
    queryKey: [...patrolBoardKey, 'occurrence-photo', id],
    queryFn: () => api.patrols.occurrencePhoto(id),
    staleTime: 4 * 60_000,
  });
  if (!link.data) return link.isPending ? <Skeleton height={180} /> : null;
  const url = link.data.url;
  return (
    <Touchable
      accessibilityRole="imagebutton"
      accessibilityLabel="Abrir foto da ocorrência"
      onPress={() => void Linking.openURL(url)}
    >
      <Image
        source={{ uri: url }}
        style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12, backgroundColor: c.muted }}
      />
    </Touchable>
  );
}
