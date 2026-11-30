// Présences : jour par jour, une ligne par personne (nom, arrivée → départ, statut clair, signaux utiles).
// Équipe (RH, admin, coordination) ou mes présences. Filtres par statut et par personne.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import type { AttendanceDay, DirectoryEntry } from '@kit-pulse/contracts';
import { api } from './api';
import { Icon } from './icons';
import { Avatar, Chips, Empty, ErrorText, ListItem, Loading, Pill, Screen, useTheme, type Tone } from './ui';
import { duration, isoDay, shiftDate, time } from './time';

type Filter = 'all' | 'late' | 'absent' | 'missing';
const PAGE = 14; // jours affichés par tranche
const status = (d: AttendanceDay): { text: string; tone: Tone } =>
  d.status === 'PRESENT' ? { text: 'Présent', tone: 'ok' }
  : d.status === 'LATE' ? { text: `Retard ${duration(d.minutesLate)}`, tone: 'warn' }
  : d.status === 'ABSENT' ? { text: d.justified ? 'Absence justifiée' : 'Absent', tone: d.justified ? 'neutral' : 'danger' }
  : d.status === 'LEAVE' ? { text: 'En congé', tone: 'accent' }
  : d.status === 'HOLIDAY' ? { text: 'Férié', tone: 'neutral' }
  : d.status === 'OFF' ? { text: 'Repos', tone: 'neutral' } : { text: 'À venir', tone: 'neutral' };

export function Presence({ team = false }: { team?: boolean }) {
  const c = useTheme();
  const [days, setDays] = useState<AttendanceDay[] | null>(null), [names, setNames] = useState<Map<number, DirectoryEntry>>(new Map());
  const [error, setError] = useState(''), [filter, setFilter] = useState<Filter>('all'), [search, setSearch] = useState(''), [pages, setPages] = useState(1);
  const to = isoDay(new Date()), from = isoDay(shiftDate(new Date(), -(PAGE * pages - 1)));
  const load = useCallback(async () => {
    try { setDays(await api<AttendanceDay[]>('GET', `/attendance${team ? '' : '/me'}?from=${from}&to=${to}`)); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
  }, [team, from, to]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (team) api<DirectoryEntry[]>('GET', '/users/directory').then((d) => setNames(new Map(d.map((x) => [x.id, x])))).catch(() => {}); }, [team]);

  const who = (id: number) => names.get(id)?.fullName ?? 'Personne inconnue';
  const visible = useMemo(() => (days ?? []).filter((d) => {
    if (['OFF', 'HOLIDAY'].includes(d.status) && !d.firstIn) return false; // jours non travaillés : bruit
    if (filter === 'late' && d.status !== 'LATE') return false;
    if (filter === 'absent' && d.status !== 'ABSENT') return false;
    if (filter === 'missing' && !d.missingOut) return false;
    if (team && search.trim() && !who(d.userId).toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  }), [days, filter, search, names]);
  const byDay = useMemo(() => {
    const m = new Map<string, AttendanceDay[]>();
    for (const d of visible) m.set(d.workDate, [...(m.get(d.workDate) ?? []), d]);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, list]) => [date, list.sort((a, b) => who(a.userId).localeCompare(who(b.userId)))] as const);
  }, [visible, names]);
  const count = (f: (d: AttendanceDay) => boolean) => (days ?? []).filter(f).length;

  return <Screen title={team ? 'Présences de l’équipe' : 'Mes présences'} subtitle={`Du ${new Date(`${from}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à aujourd’hui`} onRefresh={load}>
    {team && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderRadius: 16, paddingHorizontal: 14, height: 48 }}>
      <Icon name="users" size={18} color={c.muted} />
      <TextInput value={search} onChangeText={setSearch} placeholder="Rechercher une personne" placeholderTextColor={c.muted} style={{ flex: 1, color: c.text, fontSize: 15 }} accessibilityLabel="Rechercher une personne" />
    </View>}
    <Chips items={[
      { id: 'all', label: 'Tout' },
      { id: 'late', label: 'Retards', count: count((d) => d.status === 'LATE') },
      { id: 'absent', label: 'Absences', count: count((d) => d.status === 'ABSENT') },
      { id: 'missing', label: 'Départs manquants', count: count((d) => d.missingOut) },
    ]} value={filter} onChange={setFilter} />
    <ErrorText text={error} />

    {!days ? <Loading rows={4} /> : !byDay.length ? <Empty icon="users" title="Rien à afficher" text="Aucune journée ne correspond à ce filtre." /> :
      byDay.map(([date, list], gi) => {
        const present = list.filter((d) => d.status === 'PRESENT' || d.status === 'LATE').length, late = list.filter((d) => d.status === 'LATE').length, absent = list.filter((d) => d.status === 'ABSENT').length;
        return <ListItem key={date} index={gi} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 4 }}>
            <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '700', textTransform: 'capitalize' }}>{date === to ? 'Aujourd’hui' : new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
            {team && <Text style={{ color: c.muted, fontSize: 12 }}>{present} présent{present > 1 ? 's' : ''}{late ? ` · ${late} retard${late > 1 ? 's' : ''}` : ''}{absent ? ` · ${absent} absent${absent > 1 ? 's' : ''}` : ''}</Text>}
          </View>
          <View style={{ backgroundColor: c.surface, borderRadius: 22, paddingHorizontal: 14 }}>
            {list.map((d, i) => {
              const s = status(d);
              const flags = [d.arrivalPending && 'Arrivée à valider', d.missingOut && 'Départ non pointé', d.minutesEarly + d.minutesAfter > 0 && `${duration(d.minutesEarly + d.minutesAfter)} d’heures sup`, d.justified && d.status === 'LATE' && 'Retard justifié', d.justificationStatus === 'PENDING' && 'Justification en attente'].filter(Boolean) as string[];
              return <View key={`${d.userId}-${d.workDate}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i === list.length - 1 ? 0 : 1, borderColor: c.line }}>
                {team && <Avatar name={who(d.userId)} size={40} />}
                <View style={{ flex: 1, gap: 3 }}>
                  {team && <Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>{who(d.userId)}</Text>}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Icon name="clock" size={13} color={c.muted} />
                    <Text style={{ color: c.text2, fontSize: 13, fontVariant: ['tabular-nums'] }}>{d.firstIn ? `${time(d.firstIn)} → ${d.lastOut ? time(d.lastOut) : d.missingOut ? '?' : '…'}` : 'Pas de pointage'}</Text>
                  </View>
                  {flags.length > 0 && <Text style={{ color: d.missingOut ? c.danger : c.muted, fontSize: 12 }} numberOfLines={2}>{flags.join(' · ')}</Text>}
                </View>
                <Pill text={s.text} tone={s.tone} />
              </View>;
            })}
          </View>
        </ListItem>;
      })}
    {days && <Text accessibilityRole="button" onPress={() => setPages((p) => p + 1)} style={{ alignSelf: 'center', color: c.accent, fontWeight: '700', padding: 12 }}>Afficher les {PAGE} jours précédents</Text>}
  </Screen>;
}
