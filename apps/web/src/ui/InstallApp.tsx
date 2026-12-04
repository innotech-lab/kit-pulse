import { useEffect, useState } from 'react';
import { Button, Modal } from './components.tsx';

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
