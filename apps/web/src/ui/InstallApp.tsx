import { useEffect, useState } from 'react';
import { Button, Modal, Notice } from './components.tsx';
import { laterPref, parsePref, PROMPT_KEY, shouldPropose, type InstallPref } from './installPolicy.ts';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Le navigateur peut envoyer cet événement avant la connexion et le montage du menu.
let deferredPrompt: InstallPromptEvent | null = null;
const changed = () => window.dispatchEvent(new Event('kit-pulse-install-change'));
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event as InstallPromptEvent;
  changed();
});
window.addEventListener('appinstalled', () => { deferredPrompt = null; changed(); });

function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
function isIOSSafari() {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

export function InstallApp() {
  const [visible, setVisible] = useState(() => !isInstalled() && (!!deferredPrompt || isIOSSafari()));
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const display = window.matchMedia('(display-mode: standalone)');
    const update = () => setVisible(!isInstalled() && (!!deferredPrompt || isIOSSafari()));
    window.addEventListener('kit-pulse-install-change', update);
    display.addEventListener('change', update);
    update();
    return () => { window.removeEventListener('kit-pulse-install-change', update); display.removeEventListener('change', update); };
  }, []);

  async function install() {
    const prompt = deferredPrompt;
    if (!prompt) { setHelp(true); return; }
    deferredPrompt = null;
    changed();
    try { await prompt.prompt(); await prompt.userChoice; } catch { /* Le navigateur peut retirer l'invitation. */ }
  }

  if (!visible && !help) return null;
  return <>
    {visible && <Button className="install-app" variant="ghost" size="sm" icon="download" onClick={() => { void install(); }}>Installer l’app</Button>}
    <Modal open={help} title="Installer KIT-Pulse" size="sm" onClose={() => setHelp(false)}>
      <p>Sur iPhone ou iPad : touchez Partager, puis « Sur l’écran d’accueil ».</p>
    </Modal>
  </>;
}

/* ---------- Proposition automatique après la connexion ---------- */
// Aucun navigateur ne laisse un site lancer l'installation seul : on ouvre une fenêtre, et le bouton
// « Installer » déclenche l'installation en un clic. Jamais par-dessus une autre fenêtre (pointage en cours…).
const SESSION_KEY = 'kitpulse.pwa.prompt.shown';
const readPref = (): InstallPref => { try { return parsePref(localStorage.getItem(PROMPT_KEY)); } catch { return null; } };
const savePref = (p: InstallPref) => { try { localStorage.setItem(PROMPT_KEY, JSON.stringify(p)); } catch { /* navigation privée */ } };
const shownThisSession = () => { try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch { return false; } };
const markShown = () => { try { sessionStorage.setItem(SESSION_KEY, '1'); } catch { /* navigation privée */ } };
const otherDialogOpen = () => !!document.querySelector('.modal-backdrop');
window.addEventListener('appinstalled', () => savePref({ state: 'installed' }));

function ShareIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: '-3px' }}>
    <path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </svg>;
}

export function InstallProposal() {
  const [open, setOpen] = useState(false), [ios, setIos] = useState(false), [done, setDone] = useState(false);
  useEffect(() => {
    if (isInstalled() || shownThisSession()) return;
    const started = Date.now();
    let timer = 0;
    const check = () => {
      const iosSafari = isIOSSafari(), capable = !!deferredPrompt || iosSafari, waited = Date.now() - started;
      // Le navigateur annonce parfois l'installation quelques secondes après le chargement : on l'attend jusqu'à 10 s.
      if (!capable && waited < 10_000) { timer = window.setTimeout(check, 500); return; }
      if (!shouldPropose({ installed: isInstalled(), capable, shownThisSession: shownThisSession(), pref: readPref(), now: Date.now() })) return;
      // Une autre fenêtre est ouverte (caméra du pointage…) : on attend qu'elle se ferme, au plus 2 minutes.
      if (otherDialogOpen()) { if (waited < 120_000) timer = window.setTimeout(check, 1000); return; }
      markShown(); setIos(!deferredPrompt && iosSafari); setOpen(true);
    };
    timer = window.setTimeout(check, 3000);
    return () => window.clearTimeout(timer);
  }, []);

  const later = () => { savePref(laterPref(Date.now())); setOpen(false); };
  const never = () => { savePref({ state: 'never' }); setOpen(false); };
  async function install() {
    const prompt = deferredPrompt;
    if (!prompt) { setIos(true); return; }
    deferredPrompt = null; changed();
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === 'accepted') { savePref({ state: 'installed' }); setOpen(false); setDone(true); window.setTimeout(() => setDone(false), 4000); return; }
    } catch { /* le navigateur a retiré l'invitation */ }
    later();
  }

  return <>
    <Modal open={open} size="sm" title="Installer KIT-Pulse sur cet appareil" onClose={later}
      footer={ios ? <Button onClick={later}>J’ai compris</Button> : <><Button variant="secondary" onClick={later}>Plus tard</Button><Button icon="download" onClick={() => { void install(); }}>Installer</Button></>}>
      <div className="install-offer">
        <img src="/icons/icon-192.png" alt="" width="64" height="64" />
        {ios ? <ol>
          <li>Touchez <strong>Partager</strong> <ShareIcon /> en bas de Safari.</li>
          <li>Choisissez <strong>« Sur l’écran d’accueil »</strong>, puis <strong>Ajouter</strong>.</li>
        </ol> : <p>Ouvrez KIT-Pulse en un geste depuis votre écran d’accueil, comme une application, sans retaper l’adresse.</p>}
        <button type="button" className="link-btn install-never" onClick={never}>Ne plus me proposer</button>
      </div>
    </Modal>
    {done && <Notice tone="ok">KIT-Pulse est installé sur cet appareil</Notice>}
  </>;
}
