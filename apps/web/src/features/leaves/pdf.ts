// Export PDF d'une demande de conge (RH et administration) : document A4 aux couleurs du KiT Hub,
// imprime par le navigateur (« Enregistrer au format PDF »). Le titre du document sert de nom de fichier.
import type { Leave, LeaveKind } from '@kit-pulse/contracts';

const KIND: Record<LeaveKind, string> = {
  ANNUAL: 'Congé annuel', SICK: 'Congé maladie', MATERNITY: 'Congé de maternité', PATERNITY: 'Congé de paternité',
  FAMILY: 'Congé de circonstance', UNPAID: 'Congé sans solde', OTHER: 'Autre congé',
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fr = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const period = (a: string, b: string) => (a === b ? `Le ${fr(a)}` : `Du ${fr(a)} au ${fr(b)}`);
const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const shortPeriod = (a: string, b: string) => (a === b ? short(a) : `${short(a)} → ${short(b)}`);
const reference = (l: Leave) => `KH-CONGE-${l.createdAt.slice(0, 4)}-${String(l.id).padStart(4, '0')}`;

const STATUS: Record<Leave['status'], { label: string; color: string; bg: string }> = {
  PENDING: { label: 'En attente de décision', color: '#9a5b00', bg: '#fff4e0' },
  APPROVED: { label: 'Congé accordé', color: '#13704a', bg: '#e6f6ee' },
  REJECTED: { label: 'Congé refusé', color: '#b42318', bg: '#fdecea' },
  CANCELLED: { label: 'Congé annulé', color: '#4b4b55', bg: '#efeff3' },
};

/** Motif du KiT Hub : l'arc cyan du logo, repete en ondes, et une trame de points. */
const SWOOSH = `<svg class="swoosh" viewBox="0 0 600 260" preserveAspectRatio="none" aria-hidden="true">
  <defs><linearGradient id="kh" x1="0" x2="1"><stop offset="0" stop-color="#1fd3ee"/><stop offset="0.55" stop-color="#6d4af2"/><stop offset="1" stop-color="#3f8ef5"/></linearGradient></defs>
  <path d="M-20 230 C 120 40, 380 -10, 640 70" fill="none" stroke="url(#kh)" stroke-width="10" stroke-linecap="round"/>
  <path d="M-20 250 C 140 80, 400 30, 640 105" fill="none" stroke="#1fd3ee" stroke-opacity=".28" stroke-width="3"/>
  <path d="M-20 262 C 160 115, 420 70, 640 140" fill="none" stroke="#6d4af2" stroke-opacity=".16" stroke-width="2"/>
</svg>`;
const DOTS = `<svg class="dots" viewBox="0 0 120 120" aria-hidden="true"><defs><pattern id="d" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="#6d4af2" fill-opacity=".22"/></pattern></defs><rect width="120" height="120" fill="url(#d)"/></svg>`;

export function leaveDocument(l: Leave, logoUrl: string, printedBy: string): string {
  const st = STATUS[l.status];
  const g = { from: l.grantedStart ?? l.startDate, to: l.grantedEnd ?? l.endDate };
  const changed = l.status === 'APPROVED' && (g.from !== l.startDate || g.to !== l.endDate);
  const decision = l.status === 'PENDING'
    ? `<p class="muted">Cette demande n’a pas encore été traitée par les Ressources humaines.</p>`
    : `<dl>
        ${l.status === 'APPROVED' ? `<div><dt>Période accordée</dt><dd>${period(g.from, g.to)}${changed ? ' <em>(dates ajustées)</em>' : ''}</dd></div>
        <div><dt>Jours de travail</dt><dd>${l.workDays}</dd></div>` : ''}
        <div><dt>Décision par</dt><dd>${esc(l.reviewedBy ?? '—')}</dd></div>
        <div><dt>Date de décision</dt><dd>${l.reviewedAt ? fr(l.reviewedAt) : '—'}</dd></div>
        ${l.reviewNote ? `<div class="wide"><dt>Observation</dt><dd>${esc(l.reviewNote)}</dd></div>` : ''}
      </dl>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<title>${reference(l)} ${esc(l.fullName)} - ${KIND[l.kind]}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&family=Source+Serif+4:ital,wght@0,400;0,600;1,400&display=swap" rel="stylesheet">
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; background: #fff; color: #17171c; font: 400 10.5pt/1.55 'Poppins', system-ui, sans-serif; }
  .page { position: relative; width: 210mm; min-height: 297mm; padding: 16mm 18mm 26mm 24mm; overflow: hidden; }
  .rail { position: absolute; left: 0; top: 0; bottom: 0; width: 6mm; background: linear-gradient(180deg, #1fd3ee 0%, #6d4af2 60%, #3f8ef5 100%); }
  .swoosh { position: absolute; right: -10mm; top: -8mm; width: 150mm; height: 62mm; opacity: .9; }
  .dots { position: absolute; left: 10mm; bottom: 16mm; width: 38mm; height: 38mm; }
  header.top { position: relative; display: flex; justify-content: space-between; align-items: flex-start; gap: 10mm; }
  header.top img { height: 36mm; margin: -4mm 0 0 -4mm; }
  .ref { text-align: right; margin-top: 18mm; font-size: 8.5pt; color: #55556a; }
  .ref strong { display: block; font: 600 9.5pt 'Poppins'; letter-spacing: .04em; color: #17171c; }
  h1 { position: relative; margin: 6mm 0 1mm; font: 600 19pt/1.2 'Poppins'; letter-spacing: -.01em; }
  h1 span { background: linear-gradient(90deg, #6d4af2, #3f8ef5); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .kind { margin: 0 0 6mm; color: #55556a; }
  .facts { position: relative; display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid #e4e4ee; border-radius: 3mm; overflow: hidden; margin-bottom: 7mm; }
  .facts div { padding: 3mm 4mm; border-right: 1px solid #e4e4ee; }
  .facts div:last-child { border-right: 0; }
  .facts small { display: block; font-size: 7.5pt; color: #6b6b80; text-transform: none; }
  .facts b { font-weight: 600; font-size: 9.5pt; }
  .status { display: inline-block; padding: 1mm 3mm; border-radius: 10mm; font-weight: 600; font-size: 8.5pt; color: ${st.color}; background: ${st.bg}; }
  .letter { position: relative; font: 400 11pt/1.7 'Source Serif 4', Georgia, serif; padding: 0 2mm; }
  .letter .meta { display: flex; justify-content: space-between; font: 400 9pt 'Poppins'; color: #55556a; margin-bottom: 4mm; }
  .letter .meta b { color: #17171c; font-weight: 600; display: block; }
  .letter .to { color: #55556a; margin: 0 0 3mm; font-style: italic; }
  .letter .subject { margin: 0 0 4mm; }
  .letter .body { white-space: pre-wrap; margin: 0; }
  .letter .sign { text-align: right; margin: 6mm 0 0; font-style: italic; }
  .decision { position: relative; margin-top: 9mm; border-radius: 3mm; padding: 5mm 6mm; background: #f6f5fd; border: 1px solid #e6e1fb; break-inside: avoid; }
  .decision h2 { margin: 0 0 3mm; font: 600 11pt 'Poppins'; display: flex; justify-content: space-between; align-items: center; }
  .decision dl { display: grid; grid-template-columns: 1fr 1fr; gap: 2.5mm 8mm; margin: 0; }
  .decision dl .wide { grid-column: 1 / -1; }
  .decision dt { font-size: 7.5pt; color: #6b6b80; }
  .decision dd { margin: 0; font-weight: 500; }
  .decision em { font-weight: 400; color: #6b6b80; }
  .visas { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; margin-top: 7mm; }
  .visas div { border-top: 1px solid #c9c9d6; padding-top: 2mm; font-size: 8.5pt; color: #55556a; height: 20mm; }
  .muted { color: #6b6b80; margin: 0; }
  footer { position: absolute; left: 24mm; right: 18mm; bottom: 10mm; display: flex; justify-content: space-between; font-size: 7.5pt; color: #7a7a8c; border-top: 1px solid #ececf3; padding-top: 2.5mm; }
  footer b { color: #6d4af2; font-weight: 600; }
  @media screen { body { background: #e9e9ef; } .page { margin: 10mm auto; background: #fff; box-shadow: 0 6px 30px rgb(0 0 0 / .12); } }
</style></head><body>
<main class="page">
  <div class="rail"></div>${SWOOSH}${DOTS}
  <header class="top">
    <img src="${esc(logoUrl)}" alt="KiT Hub">
    <div class="ref"><strong>${reference(l)}</strong>Reçue le ${fr(l.createdAt)}</div>
  </header>
  <h1>Demande de <span>congé</span></h1>
  <p class="kind">${KIND[l.kind]} · ${esc(l.fullName)} (${esc(l.badgeId)})</p>
  <section class="facts">
    <div><small>Période demandée</small><b>${shortPeriod(l.startDate, l.endDate)}</b></div>
    <div><small>Type</small><b>${KIND[l.kind]}</b></div>
    <div><small>${l.status === 'APPROVED' ? 'Jours accordés' : 'Jours de travail'}</small><b>${l.workDays}</b></div>
    <div><small>Statut</small><span class="status">${st.label}</span></div>
  </section>
  <article class="letter">
    <div class="meta"><span><b>${esc(l.fullName)}</b>${esc(l.badgeId)} · KiT Hub, Bujumbura</span><span>Bujumbura, le ${fr(l.createdAt)}</span></div>
    <p class="to">À l’attention des Ressources humaines, KiT Hub</p>
    <p class="subject"><strong>Objet :</strong> ${esc(l.subject)}</p>
    <p class="body">${esc(l.letter)}</p>
    <p class="sign">${esc(l.fullName)}</p>
  </article>
  <section class="decision">
    <h2>Décision des Ressources humaines <span class="status">${st.label}</span></h2>
    ${decision}
    <div class="visas"><div>Visa des Ressources humaines</div><div>Visa de la Direction</div></div>
  </section>
  <footer><span><b>KiT Hub</b> · Knowledge and Impact Trade · Digital Innovation Hub · Bujumbura</span><span>Édité par ${esc(printedBy)} le ${fr(new Date().toISOString())} · KIT-Pulse</span></footer>
</main>
</body></html>`;
}

/** Ouvre la boite d'impression sur le document (choisir « Enregistrer au format PDF »). */
export function exportLeavePdf(l: Leave, printedBy: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open(); doc.write(leaveDocument(l, `${location.origin}/kithub.png`, printedBy)); doc.close();
  const win = frame.contentWindow!;
  const go = async () => {
    // Attendre le logo et les polices, sinon le PDF sort sans eux.
    await Promise.all([...doc.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
    await Promise.race([doc.fonts?.ready, new Promise((r) => setTimeout(r, 2500))]);
    const title = document.title;
    document.title = doc.title; // certains navigateurs nomment le PDF d'apres la page parente
    win.focus(); win.print();
    document.title = title;
    setTimeout(() => frame.remove(), 60_000);
  };
  if (doc.readyState === 'complete') void go(); else frame.onload = () => void go();
}
