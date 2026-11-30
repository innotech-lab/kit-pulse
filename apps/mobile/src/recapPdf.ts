// Export PDF du récap d'activité : même document que le web (apps/web/src/features/recap/pdf.ts),
// généré sur le téléphone avec expo-print puis partagé.
import type { ActivityReport, EventKind, TaskStatus } from '@kit-pulse/contracts';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { KITHUB_LOGO } from './logoData';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fr = (d: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR', o);
const short = (d: string) => fr(d, { weekday: 'short', day: 'numeric', month: 'short' });
const hm = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const hours = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
const STATUS: Record<TaskStatus, string> = { TODO: 'À faire', DOING: 'En cours', BLOCKED: 'Bloquée', DONE: 'Terminée', CANCELLED: 'Annulée' };
const KIND: Record<EventKind, string> = { MEETING: 'Réunion', FIELD: 'Terrain', FOCUS: 'Travail concentré', OTHER: 'Autre' };
const B = '#2aaee8';

const SWOOSH = `<svg class="swoosh" viewBox="0 0 600 260" preserveAspectRatio="none" aria-hidden="true">
  <path d="M-20 230 C 120 40, 380 -10, 640 70" fill="none" stroke="${B}" stroke-width="10" stroke-linecap="round"/>
  <path d="M-20 250 C 140 80, 400 30, 640 105" fill="none" stroke="${B}" stroke-opacity=".3" stroke-width="3"/>
  <path d="M-20 262 C 160 115, 420 70, 640 140" fill="none" stroke="${B}" stroke-opacity=".15" stroke-width="2"/></svg>`;
const DOTS = `<svg class="dots" viewBox="0 0 24 120" preserveAspectRatio="none" aria-hidden="true"><defs><pattern id="d" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="${B}" fill-opacity=".35"/></pattern></defs><rect width="24" height="120" fill="url(#d)"/></svg>`;

export function recapDocument(r: ActivityReport, label: string, logoUrl: string, printedBy: string): string {
  const a = r.attendance;
  const list = (items: string[], empty: string) => items.length ? `<ul>${items.join('')}</ul>` : `<p class="muted">${empty}</p>`;
  const done = r.done.map((t) => `<li><b>${esc(t.title)}</b><span>Terminée ${t.completedOn ? `le ${short(t.completedOn)}` : ''}${t.late ? ' · <i>après l’échéance</i>' : ''}</span>${t.description ? `<p>${esc(t.description)}</p>` : ''}</li>`);
  const open = r.open.map((t) => `<li><b>${esc(t.title)}</b><span>${STATUS[t.status]} · ${t.progress} %${t.dueDate ? ` · échéance ${short(t.dueDate)}` : ' · sans échéance'}${t.late ? ' · <i>en retard</i>' : ''}</span><div class="bar"><s style="width:${t.progress}%"></s></div></li>`);
  const notes = r.notes.map((n) => `<li><b>${short(n.at)}</b><span>${esc(n.taskTitle)} · ${n.progress} %</span><p>${esc(n.note)}</p></li>`);
  const events = r.events.map((e) => `<li><b>${short(e.startsAt)} · ${hm(e.startsAt)}–${hm(e.endsAt)}</b><span>${KIND[e.kind]} · ${esc(e.title)}${e.location ? ` · ${esc(e.location)}` : ''}</span></li>`);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<title>Récap ${esc(label)} - ${esc(r.person.fullName)}</title>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  @page { size: A4; margin: 14mm 0 16mm; }
  @page :first { margin-top: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; background: #fff; color: #17171c; font: 400 9.8pt/1.5 'Poppins', system-ui, sans-serif; }
  .page { position: relative; width: 210mm; padding: 16mm 18mm 10mm 24mm; }
  .rail { position: fixed; left: 0; top: 0; bottom: 0; width: 6mm; background: ${B}; }
  .swoosh { position: absolute; right: -10mm; top: -8mm; width: 150mm; height: 62mm; }
  .dots { position: absolute; left: 9mm; top: 112mm; width: 12mm; height: 60mm; }
  header.top { position: relative; display: flex; justify-content: space-between; align-items: flex-start; }
  header.top img { height: 34mm; margin: -4mm 0 0 -4mm; }
  .ref { text-align: right; margin-top: 18mm; font-size: 8.5pt; color: #55556a; }
  .ref strong { display: block; font-weight: 600; font-size: 9.5pt; color: #17171c; }
  h1 { position: relative; margin: 4mm 0 1mm; font: 600 19pt/1.2 'Poppins'; }
  h1 span { color: ${B}; }
  .who { margin: 0 0 6mm; color: #55556a; }
  .kpis { position: relative; display: grid; grid-template-columns: repeat(5, 1fr); border: 1px solid #e4e4ee; border-radius: 3mm; margin-bottom: 7mm; break-inside: avoid; }
  .kpis div { padding: 3mm 4mm; border-right: 1px solid #e4e4ee; }
  .kpis div:last-child { border-right: 0; }
  .kpis small { display: block; font-size: 7.5pt; color: #6b6b80; }
  .kpis b { font-size: 14pt; font-weight: 600; }
  .kpis em { display: block; font-style: normal; font-size: 7.5pt; color: #6b6b80; }
  h2 { margin: 6mm 0 2.5mm; font: 600 11pt 'Poppins'; display: flex; align-items: center; gap: 2.5mm; break-after: avoid; }
  h2::before { content: ''; width: 2.5mm; height: 2.5mm; border-radius: 50%; background: ${B}; }
  h2 small { font-weight: 400; color: #6b6b80; font-size: 8.5pt; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { padding: 2.2mm 0 2.2mm 3mm; border-bottom: 1px solid #f0f0f5; break-inside: avoid; }
  li b { font-weight: 600; display: block; }
  li span { color: #55556a; font-size: 8.8pt; }
  li p { margin: 1mm 0 0; color: #33333d; }
  li i { color: #b42318; font-style: normal; }
  .bar { height: 1.6mm; background: #eef0f5; border-radius: 1mm; margin-top: 1.2mm; width: 60%; overflow: hidden; }
  .bar s { display: block; height: 100%; background: ${B}; text-decoration: none; }
  .muted { color: #6b6b80; margin: 0; }
  .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; margin-top: 10mm; break-inside: avoid; }
  .sign div { border-top: 1px solid #c9c9d6; padding-top: 2mm; font-size: 8.5pt; color: #55556a; height: 18mm; }
  footer { margin-top: 8mm; display: flex; justify-content: space-between; font-size: 7.5pt; color: #7a7a8c; border-top: 1px solid #ececf3; padding-top: 2.5mm; }
  footer b { color: ${B}; font-weight: 600; }
  @media screen { body { background: #e9e9ef; } .page { margin: 10mm auto; background: #fff; box-shadow: 0 6px 30px rgb(0 0 0 / .12); } }
</style></head><body><div class="rail"></div>
<main class="page">${SWOOSH}${DOTS}
  <header class="top"><img src="${esc(logoUrl)}" alt="KiT Hub"><div class="ref"><strong>Récap d’activité</strong>${esc(label)}</div></header>
  <h1>Récap d’<span>activité</span></h1>
  <p class="who">${esc(r.person.fullName)} (${esc(r.person.badgeId)})${r.person.jobTitle ? ` · ${esc(r.person.jobTitle)}` : ''} · du ${fr(r.from)} au ${fr(r.to)}</p>
  <section class="kpis">
    <div><small>Tâches terminées</small><b>${r.done.length}</b></div>
    <div><small>Tâches en cours</small><b>${r.open.length}</b></div>
    <div><small>Présence</small><b>${a.presentDays}/${a.expectedDays}</b><em>${a.lateDays} retard${a.lateDays > 1 ? 's' : ''}${a.leaveDays ? ` · ${a.leaveDays} j. de congé` : ''}</em></div>
    <div><small>Heures au bureau</small><b>${hours(a.workedMinutes)}</b>${a.overtimeMinutes ? `<em>dont ${hours(a.overtimeMinutes)} sup.</em>` : ''}</div>
    <div><small>Agenda</small><b>${r.events.length}</b><em>réunions, terrain…</em></div>
  </section>
  <h2>Ce qui a été fait <small>${r.done.length} tâche${r.done.length > 1 ? 's' : ''}</small></h2>${list(done, 'Aucune tâche terminée sur la période.')}
  <h2>En cours à la fin de la période <small>${r.open.length}</small></h2>${list(open, 'Aucune tâche en cours.')}
  <h2>Journal de progression <small>${r.notes.length} note${r.notes.length > 1 ? 's' : ''}</small></h2>${list(notes, 'Aucune note de progression.')}
  <h2>Agenda <small>${r.events.length} événement${r.events.length > 1 ? 's' : ''}</small></h2>${list(events, 'Aucun événement à l’agenda.')}
  <section class="sign"><div>Signature de ${esc(r.person.fullName)}</div><div>Visa des Ressources humaines</div></section>
  <footer><span><b>KiT Hub</b> · Knowledge and Impact Trade · Bujumbura</span><span>Édité par ${esc(printedBy)} le ${fr(new Date().toISOString())} · KIT-Pulse</span></footer>
</main></body></html>`;
}


/** Génère le PDF du récap et ouvre le partage du téléphone. */
export async function shareRecapPdf(r: ActivityReport, label: string, printedBy: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html: recapDocument(r, label, KITHUB_LOGO, printedBy), width: 595, height: 842 });
  const name = `Recap-${r.person.fullName.replace(/[^A-Za-z0-9]+/g, '-')}-${r.from}-${r.to}.pdf`;
  const target = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.deleteAsync(target, { idempotent: true });
  await FileSystem.moveAsync({ from: uri, to: target });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(target, { mimeType: 'application/pdf', dialogTitle: 'Exporter le récap d’activité', UTI: 'com.adobe.pdf' });
  else await Print.printAsync({ uri: target });
}
