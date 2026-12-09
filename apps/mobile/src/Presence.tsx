// Présences : jour par jour, une ligne par personne (nom, arrivée → départ, statut clair, signaux utiles).
// Équipe (RH, admin, coordination) ou mes présences. Filtres par statut et par personne.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { siteInstant, siteLocalNow, type AttendanceDay, type DirectoryEntry } from '@kit-pulse/contracts';
import { useSession } from './Auth';
import { api } from './api';
import { Icon } from './icons';
import { Avatar, Button, Chips, Empty, ErrorText, Input, Label, ListItem, Loading, Pill, Screen, Sheet, useTheme, type Tone } from './ui';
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
  if (!team) return <MyPresence />;
  return <TeamPresence />;
}
function TeamPresence({ team = true }: { team?: boolean }) {
  const c = useTheme();
  const [days, setDays] = useState<AttendanceDay[] | null>(null), [names, setNames] = useState<Map<number, DirectoryEntry>>(new Map());
  const [error, setError] = useState(''), [filter, setFilter] = useState<Filter>('all'), [search, setSearch] = useState(''), [pages, setPages] = useState(1);
  // Plus de défilement sans fin : on regarde un jour (toute l'équipe) ou une personne (ses journées).
  const [view, setView] = useState<'day' | 'person'>('day'), [person, setPerson] = useState<number | null>(null);
  // Période : un jour, une semaine (du lundi) ou un mois. `picked` est le début de la période choisie.
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day'), [picked, setPicked] = useState(() => isoDay(siteLocalNow()));
  const now = siteLocalNow(), to = isoDay(now);
  const monday = (d: Date) => shiftDate(d, -((d.getDay() + 6) % 7));
  const strip = period === 'day' ? Array.from({ length: PAGE * pages }, (_, i) => isoDay(shiftDate(now, -i)))
    : period === 'week' ? Array.from({ length: 8 * pages }, (_, i) => isoDay(shiftDate(monday(now), -7 * i)))
    : Array.from({ length: 6 * pages }, (_, i) => isoDay(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  const endOf = (start: string) => { const d = new Date(`${start}T12:00:00`); const e = period === 'day' ? d : period === 'week' ? shiftDate(d, 6) : new Date(d.getFullYear(), d.getMonth() + 1, 0); const v = isoDay(e); return v > to ? to : v; };
  const from = strip[strip.length - 1]!;
  const [rangeFrom, rangeTo] = [picked, endOf(picked)];
  function choosePeriod(p: 'day' | 'week' | 'month') { setPeriod(p); setPages(1); setPicked(p === 'day' ? to : p === 'week' ? isoDay(monday(now)) : isoDay(new Date(now.getFullYear(), now.getMonth(), 1))); }
  const load = useCallback(async () => {
    try { setDays(await api<AttendanceDay[]>('GET', `/attendance${team ? '' : '/me'}?from=${from}&to=${to}`)); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
  }, [team, from, to]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (team) api<DirectoryEntry[]>('GET', '/users/directory').then((d) => setNames(new Map(d.map((x) => [x.id, x])))).catch(() => {}); }, [team]);

  const who = (id: number) => names.get(id)?.fullName ?? 'Personne inconnue';
  // RH et admin : un départ oublié se complète ici (heure + motif, tracé dans le journal).
  const { user } = useSession(), canFix = user?.role === 'HR' || user?.role === 'ADMIN';
  const [fixing, setFixing] = useState<AttendanceDay | null>(null);
  const visible = useMemo(() => (days ?? []).filter((d) => {
    if (['OFF', 'HOLIDAY'].includes(d.status) && !d.firstIn) return false; // jours non travaillés : bruit
    if (filter === 'late' && d.status !== 'LATE') return false;
    if (filter === 'absent' && d.status !== 'ABSENT') return false;
    if (filter === 'missing' && !d.missingOut) return false;
    if (team && search.trim() && !who(d.userId).toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (d.workDate < rangeFrom || d.workDate > rangeTo) return false;
    if (view === 'person' && person !== null && d.userId !== person) return false;
    return true;
  }), [days, filter, search, names, view, picked, person, period]);
  const byDay = useMemo(() => {
    const m = new Map<string, AttendanceDay[]>();
    for (const d of visible) m.set(d.workDate, [...(m.get(d.workDate) ?? []), d]);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, list]) => [date, list.sort((a, b) => who(a.userId).localeCompare(who(b.userId)))] as const);
  }, [visible, names]);
  const count = (f: (d: AttendanceDay) => boolean) => (days ?? []).filter(f).length;

  return <Screen title={team ? 'Présences de l’équipe' : 'Mes présences'} subtitle={rangeFrom === rangeTo ? new Date(`${rangeFrom}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : `Du ${new Date(`${rangeFrom}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} au ${new Date(`${rangeTo}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`} onRefresh={load}>
    {team && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderRadius: 16, paddingHorizontal: 14, height: 48 }}>
      <Icon name="users" size={18} color={c.muted} />
      <TextInput value={search} onChangeText={setSearch} placeholder="Rechercher une personne" placeholderTextColor={c.muted} style={{ flex: 1, color: c.text, fontSize: 15 }} accessibilityLabel="Rechercher une personne" />
    </View>}
    <View style={{ flexDirection: 'row', backgroundColor: c.sunken, borderRadius: 16, padding: 4 }}>{(['day', 'person'] as const).map((v) => <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: view === v }} onPress={() => setView(v)} style={{ flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: view === v ? c.surface : 'transparent' }}><Text style={{ color: view === v ? c.text : c.muted, fontWeight: '600' }}>{v === 'day' ? 'Par jour' : 'Par personne'}</Text></Pressable>)}</View>
    <View style={{ flexDirection: 'row', gap: 18 }}>{(['day', 'week', 'month'] as const).map((p) => <Pressable key={p} accessibilityRole="button" accessibilityState={{ selected: period === p }} onPress={() => choosePeriod(p)} style={{ paddingVertical: 4 }}>
      <Text style={{ color: period === p ? c.text : c.muted, fontSize: 15, fontWeight: period === p ? '700' : '500' }}>{p === 'day' ? 'Jour' : p === 'week' ? 'Semaine' : 'Mois'}</Text>
      <View style={{ height: 3, borderRadius: 2, marginTop: 5, backgroundColor: period === p ? c.accent : 'transparent' }} />
    </Pressable>)}</View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{strip.map((d) => {
      const on = d === picked, date = new Date(`${d}T12:00:00`), off = period === 'day' && (date.getDay() === 0 || date.getDay() === 6);
      const top = period === 'day' ? (d === to ? 'Auj.' : date.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')) : period === 'week' ? 'Sem.' : String(date.getFullYear());
      const mid = period === 'day' ? String(date.getDate()) : period === 'week' ? `${date.getDate()}–${new Date(`${endOf(d)}T12:00:00`).getDate()}` : date.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
      const bottom = period === 'month' ? '' : date.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
      return <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setPicked(d)} style={{ minWidth: 54, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 18, alignItems: 'center', gap: 2, backgroundColor: on ? c.accent : c.surface, opacity: off && !on ? 0.55 : 1 }}>
        <Text style={{ color: on ? 'rgba(255,255,255,0.85)' : c.muted, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' }}>{top}</Text>
        <Text style={{ color: on ? '#fff' : c.text, fontSize: period === 'day' ? 18 : 15, fontWeight: '800', textTransform: 'capitalize' }}>{mid}</Text>
        {bottom ? <Text style={{ color: on ? 'rgba(255,255,255,0.75)' : c.muted, fontSize: 10 }}>{bottom}</Text> : null}
      </Pressable>; })}<Pressable accessibilityRole="button" onPress={() => setPages((n) => n + 1)} style={{ width: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface }}><Icon name="chevron-right" size={18} color={c.accent} /><Text style={{ color: c.accent, fontSize: 10, fontWeight: '700' }}>Plus</Text></Pressable></ScrollView>
    {view === 'person' && <Chips items={[...names.values()].sort((a, b) => a.fullName.localeCompare(b.fullName)).map((p) => ({ id: String(p.id), label: p.fullName }))} value={person === null ? '' : String(person)} onChange={(v) => setPerson(Number(v))} />}
    <Chips items={[
      { id: 'all', label: 'Tout' },
      { id: 'late', label: 'Retards', count: count((d) => d.status === 'LATE') },
      { id: 'absent', label: 'Absences', count: count((d) => d.status === 'ABSENT') },
      { id: 'missing', label: 'Départs manquants', count: count((d) => d.missingOut) },
    ]} value={filter} onChange={setFilter} />
    <ErrorText text={error} />

    {view === 'person' && person === null ? <Empty icon="users" title="Choisissez une personne" text="Ses journées de la période choisie s’afficheront ici." /> : !days ? <Loading rows={4} /> : !byDay.length ? <Empty icon="users" title="Rien à afficher" text={view === 'day' ? 'Aucune journée travaillée ce jour-là, ou rien ne correspond au filtre.' : 'Aucune journée ne correspond à ce filtre.'} /> :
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
              const fixable = canFix && d.missingOut;
              return <Pressable key={`${d.userId}-${d.workDate}`} disabled={!fixable} accessibilityRole={fixable ? 'button' : undefined} accessibilityHint={fixable ? 'Ajouter l’heure de départ' : undefined} onPress={() => setFixing(d)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i === list.length - 1 ? 0 : 1, borderColor: c.line }}>
                {team && view === 'day' && <Avatar name={who(d.userId)} size={40} />}
                <View style={{ flex: 1, gap: 3 }}>
                  {team && view === 'day' && <Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>{who(d.userId)}</Text>}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Icon name="clock" size={13} color={c.muted} />
                    <Text style={{ color: c.text2, fontSize: 13, fontVariant: ['tabular-nums'] }}>{d.firstIn ? `${time(d.firstIn)} → ${d.lastOut ? time(d.lastOut) : d.missingOut ? '?' : '…'}` : 'Pas de pointage'}</Text>
                  </View>
                  {flags.length > 0 && <Text style={{ color: d.missingOut ? c.danger : c.muted, fontSize: 12 }} numberOfLines={2}>{flags.join(' · ')}</Text>}
                  {fixable && <Text style={{ color: c.accent, fontSize: 12, fontWeight: '700' }}>Ajouter le départ</Text>}
                </View>
                <Pill text={s.text} tone={s.tone} />
              </Pressable>;
            })}
          </View>
        </ListItem>;
      })}
    <AddDeparture day={fixing} name={fixing ? who(fixing.userId) : ''} onClose={() => setFixing(null)} onDone={() => { setFixing(null); void load(); }} />
  </Screen>;
}

/** Départ non pointé : la RH ou l'admin saisit l'heure réelle de départ (heure de Bujumbura) et le motif. */
function AddDeparture({ day, name, onClose, onDone }: { day: AttendanceDay | null; name: string; onClose: () => void; onDone: () => void }) {
  const [at, setAt] = useState('17:00'), [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setAt('17:00'); setReason(''); setError(''); }, [day]);
  if (!day) return null;
  const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(at) && reason.trim().length >= 3;
  async function save() {
    if (!day) return;
    setBusy(true); setError('');
    try { await api('POST', '/presence/manual', { userId: day.userId, type: 'OUT', at: siteInstant(day.workDate, at).toISOString(), reason: reason.trim() }); onDone(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); }
    finally { setBusy(false); }
  }
  return <Sheet visible title="Ajouter le départ" onClose={onClose}>
    <Label>{name} · {new Date(`${day.workDate}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}{day.firstIn ? ` · arrivée à ${time(day.firstIn)}` : ''}</Label>
    <Input label="Heure de départ (HH:MM)" icon="clock" value={at} onChangeText={setAt} keyboardType="numbers-and-punctuation" maxLength={5} />
    <Input label="Motif" value={reason} onChangeText={setReason} placeholder="Ex. : oubli, confirmé par la personne" maxLength={300} />
    <Label muted>La correction est tracée dans le journal et la personne est prévenue.</Label>
    <ErrorText text={error} />
    <Button title={busy ? 'Enregistrement…' : 'Enregistrer le départ'} disabled={!valid || busy} onPress={save} />
  </Sheet>;
}

/** Mes présences : mois par mois, chiffres clés, calendrier coloré et détail de chaque journée. */
const DAY_COLOR: Partial<Record<AttendanceDay['status'], string>> = { PRESENT: '#5a3fd1', LATE: '#a25f07', ABSENT: '#c0392f', LEAVE: '#b5a3ee' };
export function MyPresence() {
  const c = useTheme();
  const [month, setMonth] = useState(() => { const d = siteLocalNow(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [days, setDays] = useState<AttendanceDay[] | null>(null), [error, setError] = useState(''), [focus, setFocus] = useState<string | null>(null);
  const today = isoDay(siteLocalNow()), first = isoDay(month), last = isoDay(new Date(month.getFullYear(), month.getMonth() + 1, 0));
  const to = last > today ? today : last, isCurrent = last >= today;
  const load = useCallback(async () => { try { setDays(await api<AttendanceDay[]>('GET', `/attendance/me?from=${first}&to=${to}`)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }, [first, to]);
  useEffect(() => { setDays(null); setFocus(null); void load(); }, [load]);

  const byDate = useMemo(() => new Map((days ?? []).map((d) => [d.workDate, d])), [days]);
  const worked = (d: AttendanceDay) => d.firstIn && d.lastOut ? Math.max(0, Math.round((new Date(d.lastOut).getTime() - new Date(d.firstIn).getTime()) / 60000)) : 0;
  const expected = (days ?? []).filter((d) => ['PRESENT', 'LATE', 'ABSENT'].includes(d.status) && d.workDate <= today);
  const present = expected.filter((d) => d.status !== 'ABSENT').length, late = expected.filter((d) => d.status === 'LATE').length, absent = expected.filter((d) => d.status === 'ABSENT').length;
  const total = (days ?? []).reduce((n, d) => n + worked(d), 0);
  const list = [...(days ?? [])].filter((d) => d.workDate <= today && (d.firstIn || ['ABSENT', 'LEAVE'].includes(d.status))).sort((a, b) => b.workDate.localeCompare(a.workDate));
  const shown = focus ? list.filter((d) => d.workDate === focus) : list;
  // Grille du calendrier : semaines du lundi au dimanche.
  const lead = (month.getDay() + 6) % 7, count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array.from({ length: lead }, () => null), ...Array.from({ length: count }, (_, i) => isoDay(new Date(month.getFullYear(), month.getMonth(), i + 1)))];
  const label = month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  return <Screen title="Mes présences" onRefresh={load}>
    {/* Mois */}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Mois précédent" onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-left" size={18} color={c.text} /></Pressable>
      <Text style={{ flex: 1, textAlign: 'center', color: c.text, fontSize: 17, fontWeight: '700', textTransform: 'capitalize' }}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Mois suivant" disabled={isCurrent} onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', opacity: isCurrent ? 0.35 : 1 }}><Icon name="chevron-right" size={18} color={c.text} /></Pressable>
    </View>
    <ErrorText text={error} />

    {/* Chiffres clés */}
    <View style={{ flexDirection: 'row', backgroundColor: c.surface, borderRadius: 22, paddingVertical: 16 }}>
      {[[expected.length ? `${Math.round((present / expected.length) * 100)} %` : '–', 'Présence', true], [String(late), 'Retards', false], [String(absent), 'Absences', false], [total ? duration(total) : '0 min', 'Au bureau', false]].map(([v, l, accent], i) => <View key={String(l)} style={{ flex: 1, alignItems: 'center', gap: 2, borderLeftWidth: i ? 1 : 0, borderColor: c.line }}>
        <Text style={{ color: accent ? c.accent : c.text, fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{v}</Text>
        <Text style={{ color: c.muted, fontSize: 11 }}>{l}</Text>
      </View>)}
    </View>

    {/* Calendrier coloré */}
    <View style={{ backgroundColor: c.surface, borderRadius: 22, padding: 14, gap: 8 }}>
      <View style={{ flexDirection: 'row' }}>{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((w, i) => <Text key={i} style={{ flex: 1, textAlign: 'center', color: c.muted, fontSize: 11, fontWeight: '700' }}>{w}</Text>)}</View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{cells.map((d, i) => {
        if (!d) return <View key={`v${i}`} style={{ width: `${100 / 7}%`, height: 40 }} />;
        const a = byDate.get(d), col = a ? DAY_COLOR[a.status] : undefined, on = focus === d, future = d > today, n = Number(d.slice(8));
        return <View key={d} style={{ width: `${100 / 7}%`, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${n} : ${a ? status(a).text : 'aucune donnée'}`} disabled={future || !a} onPress={() => setFocus(on ? null : d)} style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: col && !future ? col : 'transparent', borderWidth: d === today || on ? 2 : 0, borderColor: on ? c.text : c.accent }}>
            <Text style={{ color: col && !future ? '#fff' : future ? c.line : c.text2, fontSize: 13, fontWeight: col ? '700' : '500' }}>{n}</Text>
          </Pressable>
        </View>;
      })}</View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', paddingTop: 4 }}>{[['#5a3fd1', 'Présent'], ['#a25f07', 'Retard'], ['#c0392f', 'Absent'], ['#b5a3ee', 'Congé']].map(([col, t]) => <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: col }} /><Text style={{ color: c.muted, fontSize: 11 }}>{t}</Text></View>)}</View>
    </View>

    {/* Détail des journées */}
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text style={{ flex: 1, color: c.text, fontSize: 17, fontWeight: '700' }}>{focus ? 'Journée choisie' : 'Mes journées'}</Text>
      {focus && <Pressable accessibilityRole="button" onPress={() => setFocus(null)}><Text style={{ color: c.accent, fontWeight: '700' }}>Tout afficher</Text></Pressable>}
    </View>
    {!days ? <Loading rows={3} /> : !shown.length ? <Empty icon="calendar" title="Aucune journée ce mois-ci" /> :
      shown.map((d, i) => {
        const s = status(d), date = new Date(`${d.workDate}T12:00:00`), w = worked(d);
        const flags = [d.missingOut && 'Départ non pointé', d.arrivalPending && 'Arrivée à valider', d.minutesEarly + d.minutesAfter > 0 && `${duration(d.minutesEarly + d.minutesAfter)} d’heures sup`, d.justificationStatus === 'PENDING' && 'Justification en attente', d.justified && 'Justifié'].filter(Boolean) as string[];
        return <ListItem key={d.workDate} index={i}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.surface, borderRadius: 20, padding: 14 }}>
          <View style={{ width: 50, height: 54, borderRadius: 16, backgroundColor: d.workDate === today ? c.accent : c.sunken, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: d.workDate === today ? '#fff' : c.text, fontSize: 19, fontWeight: '800' }}>{date.getDate()}</Text>
            <Text style={{ color: d.workDate === today ? 'rgba(255,255,255,0.8)' : c.muted, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' }}>{date.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</Text>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{d.firstIn ? `${time(d.firstIn)} → ${d.lastOut ? time(d.lastOut) : '…'}` : s.text}</Text>
            <Text style={{ color: c.muted, fontSize: 12 }}>{w ? `${duration(w)} au bureau` : d.firstIn ? 'Journée en cours' : d.status === 'LEAVE' ? 'Congé accordé' : 'Aucun pointage'}</Text>
            {flags.length > 0 && <Text style={{ color: d.missingOut ? c.danger : c.text2, fontSize: 12 }} numberOfLines={2}>{flags.join(' · ')}</Text>}
          </View>
          <Pill text={s.text} tone={s.tone} />
        </View></ListItem>;
      })}
  </Screen>;
}
