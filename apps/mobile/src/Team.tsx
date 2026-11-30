// Équipe : disponibilité de chacun (libre, occupé, en réunion, sur le terrain, hors ligne) et mon statut.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import type { Availability, AvailabilityStatus, User } from '@kit-pulse/contracts';
import { api } from './api';
import { Icon } from './icons';
import { Avatar, Button, Card, Chips, Empty, ErrorText, Input, ListItem, Loading, Notice, Screen, Touch, useTheme } from './ui';
import { time } from './time';

const STATUSES: AvailabilityStatus[] = ['FREE', 'BUSY', 'MEETING', 'FIELD', 'OFFLINE'];
export const STATUS_LABEL: Record<AvailabilityStatus, string> = { FREE: 'Libre', BUSY: 'Occupé', MEETING: 'En réunion', FIELD: 'Sur le terrain', OFFLINE: 'Hors ligne' };
export const STATUS_COLOR: Record<AvailabilityStatus, string> = { FREE: '#1d7a4b', BUSY: '#a25f07', MEETING: '#5a3fd1', FIELD: '#0b7f90', OFFLINE: '#9a9aa6' };

export function Team({ user, onStatus }: { user: User; onStatus?: (s: AvailabilityStatus) => void }) {
  const c = useTheme();
  const [rows, setRows] = useState<Availability[] | null>(null), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [search, setSearch] = useState(''), [filter, setFilter] = useState<AvailabilityStatus | 'ALL'>('ALL');
  const [status, setStatus] = useState<AvailabilityStatus>('FREE'), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const data = await api<Availability[]>('GET', '/availability'); setRows(data); setError(''); return data; }
    catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); return null; }
  }, []);
  useEffect(() => { void load().then((data) => { const me = data?.find((r) => r.userId === user.id); if (me) { setStatus(me.status); setNote(me.note ?? ''); } }); }, [load, user.id]);
  useEffect(() => { const t = setInterval(() => void load(), 60_000); return () => clearInterval(t); }, [load]);

  const mine = rows?.find((r) => r.userId === user.id);
  const visible = useMemo(() => (rows ?? []).filter((r) => (filter === 'ALL' || r.status === filter) && r.fullName.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => Number(b.userId === user.id) - Number(a.userId === user.id) || STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || a.fullName.localeCompare(b.fullName)), [rows, filter, search, user.id]);
  const count = (s: AvailabilityStatus) => (rows ?? []).filter((r) => r.status === s).length;
  const changed = !!mine && (mine.status !== status || (mine.note ?? '') !== note.trim());

  async function save() {
    setBusy(true); setError('');
    try { await api('PUT', '/availability/me', { status, note: note.trim() || null, until: null }); return () => { setMessage('Votre statut a été modifié'); onStatus?.(status); void load(); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Modification impossible'); return false; } finally { setBusy(false); }
  }

  return <Screen title="Équipe" subtitle={rows ? STATUSES.filter((s) => count(s)).map((s) => `${count(s)} ${STATUS_LABEL[s].toLowerCase()}`).join(' · ') : 'Disponibilités'} onRefresh={async () => { await load(); }}>
    {/* Mon statut */}
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View><Avatar name={user.fullName} size={46} /><View style={{ position: 'absolute', right: -1, bottom: -1, width: 15, height: 15, borderRadius: 8, borderWidth: 3, borderColor: c.surface, backgroundColor: STATUS_COLOR[mine?.status ?? status] }} /></View>
        <View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>Mon statut</Text><Text style={{ color: c.muted, fontSize: 13 }}>{mine ? STATUS_LABEL[mine.status] : '…'}{mine?.note ? ` · ${mine.note}` : ''}</Text></View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{STATUSES.map((s) => { const on = status === s; return <Touch key={s} label={STATUS_LABEL[s]} selected={on} onPress={() => setStatus(s)} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: on ? c.text : c.sunken }}>
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: STATUS_COLOR[s] }} /><Text style={{ color: on ? '#fff' : c.text2, fontWeight: '600', fontSize: 13 }}>{STATUS_LABEL[s]}</Text>
      </Touch>; })}</View>
      <Input label="Note (facultatif, visible par l’équipe)" maxLength={140} placeholder="Ex. salle 2, retour 15:00" value={note} onChangeText={setNote} />
      <ErrorText text={error} />
      <Button title="Mettre à jour mon statut" feedback="confirm" disabled={!changed} onPress={save} />
    </Card>
    <Notice text={message} />

    {/* Recherche et filtres */}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderRadius: 16, paddingHorizontal: 14, height: 48 }}>
      <Icon name="users" size={18} color={c.muted} />
      <TextInput value={search} onChangeText={setSearch} placeholder="Rechercher une personne" placeholderTextColor={c.muted} style={{ flex: 1, color: c.text, fontSize: 15 }} accessibilityLabel="Rechercher une personne" />
    </View>
    <Chips items={[{ id: 'ALL', label: 'Tous', count: rows?.length ?? 0 }, ...STATUSES.map((s) => ({ id: s, label: STATUS_LABEL[s], count: count(s) }))]} value={filter} onChange={setFilter} />

    {/* L'équipe */}
    {!rows ? <Loading rows={4} /> : !visible.length ? <Empty icon="users" title="Personne ne correspond à ce filtre" /> :
      <Card style={{ paddingVertical: 4, gap: 0 }}>{visible.map((r, i) => <ListItem key={r.userId} index={i}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i === visible.length - 1 ? 0 : 1, borderColor: c.line }}>
        <View><Avatar name={r.fullName} size={42} /><View style={{ position: 'absolute', right: -1, bottom: -1, width: 14, height: 14, borderRadius: 7, borderWidth: 3, borderColor: c.surface, backgroundColor: STATUS_COLOR[r.status] }} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>{r.fullName}{r.userId === user.id ? <Text style={{ color: c.muted, fontWeight: '500' }}> · moi</Text> : null}</Text>
          <Text style={{ color: STATUS_COLOR[r.status], fontSize: 13, fontWeight: '600' }}>{STATUS_LABEL[r.status]}{r.until ? <Text style={{ color: c.muted, fontWeight: '400' }}> · jusqu’à {time(r.until)}</Text> : null}</Text>
          {r.note ? <Text style={{ color: c.text2, fontSize: 13 }} numberOfLines={2}>{r.note}</Text> : null}
        </View>
      </View></ListItem>)}</Card>}
  </Screen>;
}
