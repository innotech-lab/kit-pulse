// Tableau de bord équipe (mêmes données que le web) : présents maintenant, taux de présence, retards, absences,
// présence jour par jour et bilan par personne. Règle 60-30-10 : neutres, gris, violet KiT.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { siteLocalNow, type AttendanceDay, type PersonReport, type User } from '@kit-pulse/contracts';
import { api } from './api';
import { Icon } from './icons';
import { Avatar, Card, Empty, ErrorText, ListItem, Loading, Progress, Screen, Sheet, useTheme } from './ui';
import { duration, isoDay, time } from './time';

type Period = 'day' | 'week' | 'month';
interface PresentNow { userId: number; fullName: string; present: boolean; firstIn: string | null; lastPunchAt: string | null }
const SERIES = [
  { key: 'onTime', label: 'À l’heure', color: '#5a3fd1' },
  { key: 'lateOk', label: 'Retard justifié', color: '#b5a3ee' },
  { key: 'late', label: 'Retard non justifié', color: '#9a5a06' },
  { key: 'absentOk', label: 'Absence justifiée', color: '#9a9aa6' },
  { key: 'absent', label: 'Absence non justifiée', color: '#dc9a94' },
] as const;
type Bucket = Record<(typeof SERIES)[number]['key'], number> & { date: string; expected: number };
const presentOf = (b: Bucket) => b.onTime + b.lateOk + b.late;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }).replace('.', '');
const letter = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'narrow' }).toUpperCase();
function range(p: Period, anchor: string) {
  const a = new Date(`${anchor}T12:00:00`), today = isoDay(siteLocalNow()), cap = (d: string) => (d > today ? today : d);
  if (p === 'day') return { from: anchor, to: anchor };
  if (p === 'week') { const mon = new Date(a); mon.setDate(a.getDate() - ((a.getDay() + 6) % 7)); const sun = new Date(mon); sun.setDate(mon.getDate() + 6); return { from: isoDay(mon), to: cap(isoDay(sun)) }; }
  return { from: isoDay(new Date(a.getFullYear(), a.getMonth(), 1)), to: cap(isoDay(new Date(a.getFullYear(), a.getMonth() + 1, 0))) };
}

export function Dashboard({ user }: { user: User }) {
  const c = useTheme(), canSeeDays = user.role === 'ADMIN' || user.role === 'HR', today = isoDay(siteLocalNow());
  const [period, setPeriod] = useState<Period>('day'), [day, setDay] = useState(today);
  const [reports, setReports] = useState<PersonReport[] | null>(null), [days, setDays] = useState<AttendanceDay[] | null>(null);
  const [now, setNow] = useState<PresentNow[] | null>(null), [pending, setPending] = useState<number | null>(null), [error, setError] = useState('');
  const [detail, setDetail] = useState<'present' | 'late' | 'absent' | null>(null), [person, setPerson] = useState<PersonReport | null>(null), [bar, setBar] = useState<string | null>(null);
  const { from, to } = range(period, day);
  const load = useCallback(async () => {
    setError('');
    await Promise.all([
      api<PersonReport[]>('GET', `/reports/team?from=${from}&to=${to}`).then(setReports),
      canSeeDays ? api<AttendanceDay[]>('GET', `/attendance?from=${from}&to=${to}`).then(setDays) : Promise.resolve(setDays([])),
      api<PresentNow[]>('GET', '/presence/today').then(setNow),
      canSeeDays ? api<{ status: string }[]>('GET', '/justifications').then((j) => setPending(j.filter((x) => x.status === 'PENDING').length)) : Promise.resolve(),
    ]).catch((e: Error) => setError(e.message));
  }, [from, to, canSeeDays]);
  useEffect(() => { setReports(null); setDays(null); setBar(null); void load(); }, [load]);
  useEffect(() => { const t = setInterval(() => { if (day === today) void load(); }, 60_000); return () => clearInterval(t); }, [load, day, today]);

  const team = reports?.filter((r) => r.expectedDays > 0) ?? [];
  const totals = team.reduce((t, r) => ({ exp: t.exp + r.expectedDays, pres: t.pres + r.presentDays, late: t.late + r.lateJustified + r.lateUnjustified, lateU: t.lateU + r.lateUnjustified, absU: t.absU + r.absentUnjustified }), { exp: 0, pres: 0, late: 0, lateU: 0, absU: 0 });
  const presentNow = now?.filter((p) => p.present) ?? [];
  const buckets = useMemo(() => {
    const map = new Map<string, Bucket>();
    for (const d of days ?? []) {
      if (!['PRESENT', 'LATE', 'ABSENT'].includes(d.status)) continue;
      const b = map.get(d.workDate) ?? { date: d.workDate, expected: 0, onTime: 0, lateOk: 0, late: 0, absentOk: 0, absent: 0 };
      b.expected++;
      if (d.status === 'PRESENT') b.onTime++; else if (d.status === 'LATE') { if (d.justified) b.lateOk++; else b.late++; } else if (d.justified) b.absentOk++; else b.absent++;
      map.set(d.workDate, b);
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [days]);
  const names = new Map(reports?.map((r) => [r.userId, r.fullName]) ?? []);
  const detailDays = (days ?? []).filter((d) => detail === 'late' ? d.status === 'LATE' : d.status === 'ABSENT' && !d.justified).sort((a, b) => b.workDate.localeCompare(a.workDate));
  const move = (n: number) => { const d = new Date(`${day}T12:00:00`); if (period === 'month') { d.setDate(1); d.setMonth(d.getMonth() + n); } else d.setDate(d.getDate() + n * (period === 'week' ? 7 : 1)); const next = isoDay(d); setDay(next > today ? today : next); };
  const label = period === 'day' ? new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : period === 'week' ? `Semaine du ${short(from)} au ${short(to)}` : new Date(`${from}T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const atPresent = to >= today;

  return <Screen title="Tableau de bord" onRefresh={load}>
    {/* Période : onglets soulignés + navigation */}
    <View style={{ flexDirection: 'row', gap: 22 }}>{(['day', 'week', 'month'] as const).map((p) => <Pressable key={p} accessibilityRole="button" accessibilityState={{ selected: period === p }} onPress={() => { setPeriod(p); setDay(today); }} style={{ paddingVertical: 6 }}>
      <Text style={{ color: period === p ? c.text : c.muted, fontSize: 16, fontWeight: period === p ? '700' : '500' }}>{p === 'day' ? 'Jour' : p === 'week' ? 'Semaine' : 'Mois'}</Text>
      <View style={{ height: 3, borderRadius: 2, marginTop: 6, backgroundColor: period === p ? c.accent : 'transparent' }} />
    </Pressable>)}</View>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Période précédente" onPress={() => move(-1)} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-left" size={18} color={c.text} /></Pressable>
      <Text style={{ flex: 1, textAlign: 'center', color: c.text2, fontWeight: '600', textTransform: 'capitalize' }}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Période suivante" disabled={atPresent} onPress={() => move(1)} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', opacity: atPresent ? 0.35 : 1 }}><Icon name="chevron-right" size={18} color={c.text} /></Pressable>
    </View>
    <ErrorText text={error} />

    {/* Présents maintenant : jauge demi-cercle */}
    <ListItem index={0}><Card style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '700' }}>Présents maintenant</Text><Text style={{ color: c.muted, fontSize: 12 }}>dernier pointage</Text></View>
      {!now ? <Loading rows={1} /> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable accessibilityRole="button" onPress={() => setDetail('present')} style={{ flex: 1, alignItems: 'center' }}><Gauge value={presentNow.length} total={now.length} /></Pressable>
        <View style={{ gap: 12, minWidth: 110 }}>
          <Legend color={c.accent} label="Présents" value={presentNow.length} />
          <Legend color={c.sunken} label="Pas là" value={now.length - presentNow.length} />
          {pending !== null && <Legend color={c.text2} label="Justifs à traiter" value={pending} />}
        </View>
      </View>}
    </Card></ListItem>

    {/* Chiffres clés */}
    <ListItem index={1}><Card style={{ flexDirection: 'row', paddingVertical: 16 }}>
      <Figure label="Présence" value={reports ? `${pct(totals.pres, totals.exp)} %` : '–'} note={`${totals.pres}/${totals.exp} j.`} accent />
      <View style={{ width: 1, backgroundColor: c.line }} />
      <Figure label="Retards" value={reports ? String(totals.late) : '–'} note={`${totals.lateU} non justifiés`} onPress={canSeeDays ? () => setDetail('late') : undefined} />
      <View style={{ width: 1, backgroundColor: c.line }} />
      <Figure label="Absences" value={reports ? String(totals.absU) : '–'} note="non justifiées" onPress={canSeeDays ? () => setDetail('absent') : undefined} />
    </Card></ListItem>

    {/* Présence jour par jour */}
    {canSeeDays && <ListItem index={2}><Card style={{ gap: 14 }}>
      <View><Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>Présence de l’équipe</Text><Text style={{ color: c.muted, fontSize: 12 }}>{period === 'day' ? 'Répartition de la journée' : 'Personnes présentes par jour travaillé'}</Text></View>
      {!days ? <Loading rows={1} /> : !buckets.length ? <Empty icon="bar-chart-2" title="Aucune journée travaillée" /> : period === 'day' ? <DayBreakdown b={buckets[0]!} /> : <Bars buckets={buckets} selected={bar ?? buckets[buckets.length - 1]!.date} onSelect={setBar} monthly={period === 'month'} />}
    </Card></ListItem>}

    {/* Bilan par personne */}
    <ListItem index={3}><Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>Bilan par personne</Text><Text style={{ color: c.muted, fontSize: 12 }}>Taux de présence sur la période</Text></View>
        <Text style={{ color: c.text, fontSize: 30, fontWeight: '800', letterSpacing: -1 }}>{team.length}</Text>
      </View>
      {!reports ? <Loading rows={2} /> : !team.length ? <Empty icon="users" title="Aucune journée attendue" /> : [...team].sort((a, b) => pct(b.presentDays, b.expectedDays) - pct(a.presentDays, a.expectedDays)).map((r) => <Pressable key={r.userId} accessibilityRole="button" onPress={() => setPerson(r)} style={{ gap: 7 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ flex: 1, color: c.text2, fontSize: 13, fontWeight: '600' }}>{r.fullName}</Text><Text style={{ color: c.text, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{pct(r.presentDays, r.expectedDays)} %</Text></View>
        <Progress value={pct(r.presentDays, r.expectedDays)} height={8} />
      </Pressable>)}
    </Card></ListItem>

    {/* Détails */}
    <Sheet visible={detail !== null} title={detail === 'present' ? 'Présents maintenant' : detail === 'late' ? 'Retards' : 'Absences non justifiées'} onClose={() => setDetail(null)}>
      {detail === 'present' ? <Card style={{ paddingVertical: 4, gap: 0 }}>{(now ?? []).map((p, i, all) => <View key={p.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: i === all.length - 1 ? 0 : 1, borderColor: c.line }}>
        <Avatar name={p.fullName} size={36} /><Text style={{ flex: 1, color: c.text, fontWeight: '600' }}>{p.fullName}</Text>
        <Text style={{ color: c.muted, fontSize: 12 }}>{p.present ? `depuis ${p.firstIn ? time(p.firstIn) : '–'}` : p.lastPunchAt ? `parti à ${time(p.lastPunchAt)}` : 'pas pointé'}</Text>
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: p.present ? c.accent : c.line }} />
      </View>)}</Card>
      : !detailDays.length ? <Empty icon="check-circle" title={detail === 'late' ? 'Aucun retard sur la période' : 'Aucune absence non justifiée'} />
      : <Card style={{ paddingVertical: 4, gap: 0 }}>{detailDays.map((d, i) => <View key={`${d.userId}-${d.workDate}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: i === detailDays.length - 1 ? 0 : 1, borderColor: c.line }}>
        <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '600' }}>{names.get(d.userId) ?? `Compte ${d.userId}`}</Text><Text style={{ color: c.muted, fontSize: 12, textTransform: 'capitalize' }}>{short(d.workDate)}{d.firstIn ? ` · arrivé à ${time(d.firstIn)}` : ''}</Text></View>
        <Text style={{ color: c.text2, fontSize: 12, fontWeight: '600' }}>{detail === 'late' ? `${duration(d.minutesLate)}${d.justified ? ' · justifié' : ''}` : 'absent'}</Text>
      </View>)}</Card>}
    </Sheet>
    <Sheet visible={!!person} title={person?.fullName ?? ''} onClose={() => setPerson(null)}>{person && <>
      <View style={{ alignItems: 'center', gap: 4 }}><Avatar name={person.fullName} size={64} /><Text style={{ color: c.muted }}>{person.presentDays} jours pointés sur {person.expectedDays} attendus</Text></View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Tile label="Présence" value={`${pct(person.presentDays, person.expectedDays)} %`} accent />
        <Tile label="Retards" value={String(person.lateJustified + person.lateUnjustified)} note={`${person.lateUnjustified} non justifiés`} />
        <Tile label="Absences" value={String(person.absentJustified + person.absentUnjustified)} note={`${person.absentUnjustified} non justifiées`} />
        <Tile label="Heures sup" value={duration(person.overtimeMinutes)} />
        <Tile label="Tâches terminées" value={`${person.tasksDone}/${person.tasksPlanned}`} note={`moyenne ${person.averageProgress} %`} />
        {person.leaveDays > 0 && <Tile label="Congés" value={`${person.leaveDays} j`} />}
      </View>
    </>}</Sheet>
  </Screen>;
}

/** Jauge en demi-cercle (présents sur total), remplissage animé. */
function Gauge({ value, total }: { value: number; total: number }) {
  const c = useTheme(), r = 80, stroke = 18, w = (r + stroke) * 2, h = r + stroke + 4;
  const ratio = total ? value / total : 0;
  const arc = (from: number, to: number) => { const a0 = Math.PI * (1 - from), a1 = Math.PI * (1 - to); const x0 = w / 2 + r * Math.cos(a0), y0 = h - 4 - r * Math.sin(a0), x1 = w / 2 + r * Math.cos(a1), y1 = h - 4 - r * Math.sin(a1); return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`; };
  return <View style={{ width: w, height: h + 8, alignItems: 'center' }}>
    <Svg width={w} height={h}>
      <Path d={arc(0, 1)} stroke={c.sunken} strokeWidth={stroke} strokeLinecap="round" fill="none" />
      {ratio > 0 && <Path d={arc(0, Math.max(0.02, ratio))} stroke={c.accent} strokeWidth={stroke} strokeLinecap="round" fill="none" />}
    </Svg>
    <View style={{ position: 'absolute', bottom: 4, alignItems: 'center' }}>
      <Text style={{ color: c.text, fontSize: 38, fontWeight: '800', letterSpacing: -1.5, fontVariant: ['tabular-nums'] }}>{value}<Text style={{ color: c.muted, fontSize: 18, fontWeight: '600' }}> / {total}</Text></Text>
      <Text style={{ color: c.muted, fontSize: 12 }}>présents</Text>
    </View>
  </View>;
}
function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  const c = useTheme();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 4, height: 30, borderRadius: 2, backgroundColor: color }} /><View><Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>{value}</Text><Text style={{ color: c.muted, fontSize: 11 }}>{label}</Text></View></View>;
}
function Figure({ label, value, note, accent, onPress }: { label: string; value: string; note: string; accent?: boolean; onPress?: () => void }) {
  const c = useTheme();
  return <Pressable accessibilityRole="button" disabled={!onPress} onPress={onPress} style={{ flex: 1, paddingHorizontal: 10, gap: 3 }}>
    <Text style={{ color: c.muted, fontSize: 12 }}>{label}</Text>
    <Text style={{ color: accent ? c.accent : c.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{value}</Text>
    <Text style={{ color: c.muted, fontSize: 11 }} numberOfLines={1}>{note}</Text>
  </Pressable>;
}
function Tile({ label, value, note, accent }: { label: string; value: string; note?: string; accent?: boolean }) {
  const c = useTheme();
  return <View style={{ width: '47%', flexGrow: 1, backgroundColor: c.surface, borderRadius: 18, padding: 14, gap: 2 }}><Text style={{ color: c.muted, fontSize: 12 }}>{label}</Text><Text style={{ color: accent ? c.accent : c.text, fontSize: 22, fontWeight: '800' }}>{value}</Text>{note && <Text style={{ color: c.muted, fontSize: 11 }}>{note}</Text>}</View>;
}

/** Légende commune, avec le nombre de personnes si fourni. */
function SeriesLegend({ counts }: { counts?: Bucket }) {
  const c = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, rowGap: 8 }}>{SERIES.map((x) => <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, width: counts ? '47%' : undefined }}>
    <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: x.color }} />
    <Text style={{ color: c.text2, fontSize: 11, flex: counts ? 1 : undefined }}>{x.label}</Text>
    {counts && <Text style={{ color: c.text, fontSize: 12, fontWeight: '800' }}>{counts[x.key]}</Text>}
  </View>)}</View>;
}

/** Vue « Jour » : une barre horizontale empilée sur toute la largeur et le détail chiffré. */
function DayBreakdown({ b }: { b: Bucket }) {
  const c = useTheme();
  return <View style={{ gap: 14 }}>
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      <Text style={{ color: c.text, fontSize: 34, fontWeight: '800', letterSpacing: -1 }}>{presentOf(b)}<Text style={{ color: c.muted, fontSize: 16, fontWeight: '600' }}> / {b.expected}</Text></Text>
      <Text style={{ color: c.muted, fontSize: 12, marginBottom: 7 }}>présents sur la journée</Text>
    </View>
    <View style={{ flexDirection: 'row', height: 26, borderRadius: 13, overflow: 'hidden', backgroundColor: c.sunken, gap: 2 }}>
      {SERIES.map((x, i) => b[x.key] > 0 && <Segment key={x.key} flex={b[x.key]} color={x.color} delay={i * 60} />)}
    </View>
    <SeriesLegend counts={b} />
  </View>;
}
function Segment({ flex, color, delay }: { flex: number; color: string; delay: number }) {
  const o = useSharedValue(0);
  useEffect(() => { o.value = withDelay(delay, withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System })); }, [delay, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scaleX: 0.6 + o.value * 0.4 }] }));
  return <Animated.View style={[{ flex, backgroundColor: color }, style]} />;
}

/** Barres verticales empilées (mêmes séries que le web), hauteur = personnes attendues ; bulle sur le jour choisi. */
function Bars({ buckets, selected, onSelect, monthly }: { buckets: Bucket[]; selected: string; onSelect: (d: string) => void; monthly: boolean }) {
  const c = useTheme(), max = Math.max(...buckets.map((b) => b.expected), 1), H = 140;
  const sel = buckets.find((b) => b.date === selected) ?? buckets[buckets.length - 1]!;
  const parts = SERIES.filter((x) => sel[x.key] > 0 && x.key !== 'onTime').map((x) => `${sel[x.key]} ${x.label.toLowerCase()}`);
  return <View style={{ gap: 10 }}>
    <View style={{ alignSelf: 'center', alignItems: 'center', backgroundColor: c.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7 }}>
      <Text style={{ color: '#fff', fontWeight: '800' }}>{presentOf(sel)} / {sel.expected} présents · <Text style={{ textTransform: 'capitalize' }}>{short(sel.date)}</Text></Text>
      {parts.length > 0 && <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>{parts.join(' · ')}</Text>}
    </View>
    <View style={{ height: H + 22, flexDirection: 'row', alignItems: 'flex-end', gap: monthly ? 3 : 10 }}>
      {[0.5, 1].map((g) => <View key={g} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 22 + H * g, borderTopWidth: 1, borderStyle: 'dashed', borderColor: c.line }} />)}
      {buckets.map((b, i) => { const on = b.date === sel.date; return <Pressable key={b.date} accessibilityRole="button" accessibilityLabel={`${short(b.date)} : ${presentOf(b)} présents sur ${b.expected}`} onPress={() => onSelect(b.date)} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
        <Grow b={b} height={H * (b.expected / max)} delay={i * 25} on={on} monthly={monthly} />
        <Text style={{ color: on ? c.accent : c.muted, fontSize: monthly ? 8 : 11, fontWeight: on ? '800' : '600' }}>{monthly ? (i % 5 === 0 || on ? String(Number(b.date.slice(8))) : '') : letter(b.date)}</Text>
      </Pressable>; })}
    </View>
    <SeriesLegend />
  </View>;
}
function Grow({ b, height, delay, on, monthly }: { b: Bucket; height: number; delay: number; on: boolean; monthly: boolean }) {
  const h = useSharedValue(0);
  useEffect(() => { h.value = withDelay(delay, withTiming(height, { duration: 650, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System })); }, [height, delay, h]);
  const style = useAnimatedStyle(() => ({ height: h.value }));
  // Empilement du bas vers le haut : à l'heure, retards, puis absences.
  return <Animated.View style={[{ width: '100%', maxWidth: monthly ? 12 : 30, borderRadius: monthly ? 4 : 10, overflow: 'hidden', flexDirection: 'column-reverse', opacity: on ? 1 : 0.8 }, style]}>
    {SERIES.map((x) => b[x.key] > 0 && <View key={x.key} style={{ flex: b[x.key], backgroundColor: x.color, marginTop: 1 }} />)}
  </Animated.View>;
}
