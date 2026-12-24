import {
  FACE_STATUS_LABELS,
  type Visitor,
  VISITOR_KIND_LABELS,
  VISITOR_KINDS,
  VISITOR_STATUS_LABELS,
  type VisitorKind,
} from '@excellence/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Share, View } from 'react-native';
import {
  shortDateTime,
  useGateUnits,
  VISIT_PRESETS,
  type VisitPreset,
  visitorsKey,
  visitWindow,
} from '@/gate';
import { accessQueryKey } from '@/query-keys';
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
  TextField,
  Touchable,
  useColors,
} from '@/ui';

/**
 * Visitantes no app (fases 4 e 7): o porteiro ou o morador cadastra a visita com um período
 * pronto e manda o convite com o link da selfie pelo WhatsApp (botão de compartilhar).
 */
export default function VisitorsScreen() {
  const api = useApi();
  const queryClient = useQueryClient();
  const { units, unit } = useGateUnits();
  const unitId = unit?.id ?? null;
  const faceEnabled = unit?.enabled.includes('face') ?? false;
  const [creating, setCreating] = useState(false);
  // Para o morador é uma aba; o funcionário chega pela Portaria ou pelo Mais.
  const access = useQuery({ queryKey: accessQueryKey, queryFn: () => api.access.mine() });
  const employee = access.data?.hasEmployeeRecord ?? false;
  const listKey = [...visitorsKey, unitId] as const;
  const visitors = useQuery({
    queryKey: listKey,
    queryFn: () => api.gate.visitors({ unitId: unitId ?? '', period: 'current' }),
    enabled: !!unitId,
    refetchInterval: 60_000,
  });
  const invite = useMutation({
    mutationFn: async (visitor: Visitor) => {
      const link = await api.gate.visitorFaceLink(visitor.id, { channel: 'share' });
      return { visitor, link };
    },
    onSuccess: async ({ visitor, link }) => {
      void queryClient.invalidateQueries({ queryKey: listKey });
      const url = link.url ?? link.path;
      const firstName = visitor.name.split(' ')[0] ?? '';
      await Share.share({
        message: `Olá, ${firstName}! Para entrar no condomínio pelo leitor facial, envie a sua selfie por este link (vale até ${shortDateTime(link.expiresAt)}): ${url}`,
      }).catch(() => undefined);
    },
    onError: (error) => Alert.alert('Não foi possível gerar o convite', errorMessage(error)),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api.gate.cancelVisitor(id),
    onSuccess: () => {
      haptics.success();
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
    onError: (error) => Alert.alert('Não foi possível cancelar', errorMessage(error)),
  });

  return (
    <Screen
      title="Visitantes"
      subtitle={unit?.name ?? 'Convites com validade'}
      back={employee}
      refreshing={visitors.isFetching && !visitors.isPending}
      onRefresh={() => void visitors.refetch()}
    >
      {units.isError ? <Banner tone="warning">{errorMessage(units.error)}</Banner> : null}
      {units.isPending ? <Skeleton height={100} /> : null}
      {unit && !unit.enabled.includes('visitors') ? (
        <Banner tone="info">A função de visitantes não está ligada neste condomínio.</Banner>
      ) : null}

      {unit && unit.enabled.includes('visitors') ? (
        creating ? (
          <VisitorForm
            unitId={unit.id}
            onDone={(created) => {
              setCreating(false);
              void queryClient.invalidateQueries({ queryKey: listKey });
              if (created && faceEnabled) {
                Alert.alert('Visita cadastrada', 'Enviar o convite com o link da selfie agora?', [
                  { text: 'Depois', style: 'cancel' },
                  { text: 'Enviar', onPress: () => invite.mutate(created) },
                ]);
              }
            }}
          />
        ) : (
          <Button
            label="Novo visitante"
            icon="person-add-outline"
            onPress={() => setCreating(true)}
          />
        )
      ) : null}

      {unit ? (
        <>
          <SectionTitle>Agendadas e liberadas</SectionTitle>
          {visitors.isError ? <Banner tone="warning">{errorMessage(visitors.error)}</Banner> : null}
          {visitors.isPending ? (
            <Skeleton height={80} />
          ) : visitors.data?.length ? (
            visitors.data.map((visitor, i) => (
              <Card key={visitor.id} index={i}>
                <View style={[styles.row, { gap: 10 }]}>
                  <View style={{ flex: 1 }}>
                    <Label style={{ fontWeight: '700' }} numberOfLines={1}>
                      {visitor.name}
                    </Label>
                    <Label tone="muted" style={{ fontSize: 13 }} numberOfLines={1}>
                      {VISITOR_KIND_LABELS[visitor.kind]}
                      {visitor.residence ? ` · ${visitor.residence.label}` : ''}
                    </Label>
                    <Label tone="muted" style={{ fontSize: 13 }}>
                      {shortDateTime(visitor.validFrom)} até {shortDateTime(visitor.validUntil)}
                    </Label>
                  </View>
                  <Chip
                    tone={visitor.status === 'active' ? 'success' : 'muted'}
                    label={VISITOR_STATUS_LABELS[visitor.status]}
                  />
                </View>
                <View style={[styles.row, { gap: 8, marginTop: 10 }]}>
                  {faceEnabled ? (
                    <View style={{ flex: 1 }}>
                      <Button
                        label={
                          visitor.faceStatus === 'active'
                            ? FACE_STATUS_LABELS.active
                            : 'Enviar convite'
                        }
                        icon="share-social-outline"
                        variant="soft"
                        loading={invite.isPending && invite.variables.id === visitor.id}
                        onPress={() => invite.mutate(visitor)}
                      />
                    </View>
                  ) : null}
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Cancelar visita"
                      icon="close-circle-outline"
                      variant="outline"
                      onPress={() => {
                        Alert.alert(
                          'Cancelar a visita?',
                          `${visitor.name} deixa de entrar pelo leitor.`,
                          [
                            { text: 'Voltar', style: 'cancel' },
                            {
                              text: 'Cancelar visita',
                              style: 'destructive',
                              onPress: () => cancel.mutate(visitor.id),
                            },
                          ],
                        );
                      }}
                    />
                  </View>
                </View>
              </Card>
            ))
          ) : (
            <Card>
              <EmptyState
                icon="people-outline"
                title="Nenhuma visita agendada"
                text="Cadastre o visitante e envie o convite pelo WhatsApp."
              />
            </Card>
          )}
        </>
      ) : null}
    </Screen>
  );
}

function VisitorForm({
  unitId,
  onDone,
}: {
  unitId: string;
  onDone: (created: Visitor | null) => void;
}) {
  const api = useApi();
  const c = useColors();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [kind, setKind] = useState<VisitorKind>('guest');
  const [preset, setPreset] = useState<VisitPreset>('now');
  const [residenceId, setResidenceId] = useState<string | null>(null);
  const residences = useQuery({
    queryKey: ['gate', 'residences', unitId],
    queryFn: () => api.gate.residences(unitId),
  });
  // Morador: só a própria unidade aparece (e já vem escolhida).
  const chosen = residenceId ?? (residences.data?.length === 1 ? residences.data[0]?.id : null);
  const save = useMutation({
    mutationFn: () =>
      api.gate.createVisitor({
        unitId,
        residenceId: chosen ?? null,
        name,
        kind,
        phone: phone.trim() || null,
        ...visitWindow(preset),
      }),
    onSuccess: (visitor) => {
      haptics.success();
      onDone(visitor);
    },
  });

  return (
    <Card>
      <View style={{ gap: 12 }}>
        <TextField
          label="Nome do visitante"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
        <TextField
          label="Celular (opcional)"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
        />
        <Label style={{ fontWeight: '600', fontSize: 14 }}>Tipo</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {VISITOR_KINDS.map((value) => (
            <Touchable key={value} accessibilityRole="button" onPress={() => setKind(value)}>
              <Chip
                tone={kind === value ? 'primary' : 'muted'}
                label={VISITOR_KIND_LABELS[value]}
              />
            </Touchable>
          ))}
        </View>
        <Label style={{ fontWeight: '600', fontSize: 14 }}>Quando</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {VISIT_PRESETS.map((option) => (
            <Touchable
              key={option.key}
              accessibilityRole="button"
              onPress={() => setPreset(option.key)}
            >
              <Chip tone={preset === option.key ? 'primary' : 'muted'} label={option.label} />
            </Touchable>
          ))}
        </View>
        {residences.data && residences.data.length > 1 ? (
          <>
            <Label style={{ fontWeight: '600', fontSize: 14 }}>Unidade visitada</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {residences.data.map((r) => (
                <Touchable
                  key={r.id}
                  accessibilityRole="button"
                  onPress={() => setResidenceId(r.id)}
                >
                  <Chip tone={chosen === r.id ? 'primary' : 'muted'} label={r.label} />
                </Touchable>
              ))}
            </View>
          </>
        ) : null}
        {save.isError ? <Banner tone="warning">{errorMessage(save.error)}</Banner> : null}
        <View style={[styles.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}>
            <Button label="Cancelar" variant="outline" onPress={() => onDone(null)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Cadastrar"
              loading={save.isPending}
              disabled={name.trim().length < 2}
              onPress={() => save.mutate()}
            />
          </View>
        </View>
        <Label tone="muted" style={{ fontSize: 12, color: c.mutedForeground }}>
          Para outro dia ou horário, cadastre pelo site.
        </Label>
      </View>
    </Card>
  );
}
