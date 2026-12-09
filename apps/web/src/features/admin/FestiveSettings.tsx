// Thème de fête : automatique (Noël, Nouvel An, jours fériés), désactivé, ou aperçu forcé pour tout le monde.
import { useEffect, useState } from 'react';
import type { Festive, FestiveMode } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import { Card, Notice } from '../../ui/components.tsx';
import { refreshFestive } from '../../ui/festive.tsx';

const MODES: [FestiveMode, string][] = [['auto', 'Automatique'], ['off', 'Désactivé'], ['noel', 'Noël'], ['nouvel-an', 'Jour de l’an'], ['travail', 'Travail'], ['assomption', 'Assomption'], ['toussaint', 'Toussaint'], ['aid-fitr', 'Aïd el-Fitr'], ['aid-adha', 'Aïd el-Adha']];

export function FestiveSettings() {
  const [mode, setMode] = useState<FestiveMode | null>(null), [theme, setTheme] = useState<Festive | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api<{ mode: FestiveMode; theme: Festive | null }>('GET', '/attendance/festive').then((r) => { setMode(r.mode); setTheme(r.theme); }).catch((e: Error) => setError(e.message)); }, []);
  async function choose(next: FestiveMode) {
    setBusy(true); setError('');
    try { const r = await api<{ mode: FestiveMode; theme: Festive | null }>('PUT', '/attendance/festive', { body: { mode: next } }); setMode(r.mode); setTheme(r.theme); refreshFestive(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); }
    finally { setBusy(false); }
  }
  return <Card title="Thème de fête" meta={theme ? `Actif : ${theme.name}` : 'Aucun thème en ce moment'}>
    <p className="muted" style={{ margin: 0 }}>Automatique : Noël (20–26 déc.), Jour de l’an (30 déc.–2 janv.), Fête du Travail (30 avr.–1er mai), Assomption (14–15 août), Toussaint (31 oct.–2 nov.), Aïd el-Fitr et Aïd el-Adha (calcul lunaire ; un jour férié « Aïd » enregistré ci-dessous prime). Choisir une fête l’affiche tout de suite pour tout le monde (aperçu), web et app.</p>
    <div className="segmented" role="group" aria-label="Thème de fête" style={{ justifySelf: 'start', flexWrap: 'wrap' }}>{MODES.map(([m, label]) => <button key={m} type="button" disabled={busy || mode === null} aria-pressed={mode === m} onClick={() => void choose(m)}>{label}</button>)}</div>
    {error && <Notice tone="danger">{error}</Notice>}
  </Card>;
}
