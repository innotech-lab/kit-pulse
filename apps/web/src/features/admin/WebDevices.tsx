import { useEffect, useState } from 'react';
import type { WebDevice, WebDeviceDetail } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import { useNotifications } from '../../ui/notificationsStore.tsx';
import { Button, Card, Empty, Loading, Modal, Notice, Tag, useAutoRefresh, useConfirm } from '../../ui/components.tsx';

const label: Record<WebDevice['status'], string> = { PENDING: 'En attente', APPROVED: 'Approuvé', REVOKED: 'Révoqué' };
const date = (value: string | null) => value ? new Date(value).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : 'Jamais';

export function WebDevices() {
  const [items, setItems] = useState<WebDevice[] | null>(null);
  const [detail, setDetail] = useState<WebDeviceDetail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const { confirm, dialog } = useConfirm();
  const notifications = useNotifications();
  async function refresh() {
    try { setItems(await api<WebDevice[]>('GET', '/devices/web')); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
  }
  useEffect(() => { void refresh(); }, []);
  useAutoRefresh(refresh);
  async function open(id: number) {
    setBusy(id); setError('');
    try { setDetail(await api<WebDeviceDetail>('GET', `/devices/web/${id}`)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } finally { setBusy(null); }
  }
  async function change(device: WebDevice, action: 'approve' | 'revoke') {
    if (action === 'revoke' && !(await confirm({ title: 'Révoquer cet appareil ?', message: `L’appareil ${device.label} de ${device.ownerName} sera révoqué.`, confirmLabel: 'Révoquer', danger: true }))) return;
    setBusy(device.id); setError(''); setNotice('');
    try { await api('POST', `/devices/web/${device.id}/${action}`); setNotice(action === 'approve' ? 'Appareil approuvé' : 'Appareil révoqué'); await refresh(); void notifications.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { setBusy(null); }
  }
  return <>
    <Card title="Appareils (pointage web)" meta={items ? `${items.length} appareils` : undefined}>
      {error && <Notice tone="danger">{error}</Notice>}{notice && <Notice tone="ok">{notice}</Notice>}
      {!items ? <Loading /> : items.length === 0 ? <Empty title="Aucun appareil web enregistré" /> : <div className="table-scroll"><table><thead><tr><th>Appareil</th><th>Propriétaire</th><th>Statut</th><th>Dernière utilisation</th><th>Actions</th></tr></thead><tbody>{items.map((device) => <tr key={device.id}>
        <td><Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => void open(device.id)}>{device.label}</Button></td><td>{device.ownerName}</td><td><Tag tone={device.status === 'APPROVED' ? 'ok' : device.status === 'PENDING' ? 'warn' : 'danger'}>{label[device.status]}</Tag></td><td>{date(device.lastSeenAt)}</td><td><div className="feature-actions">{device.status !== 'APPROVED' && <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void change(device, 'approve')}>Approuver</Button>}{device.status !== 'REVOKED' && <Button size="sm" variant="danger" disabled={busy !== null} onClick={() => void change(device, 'revoke')}>Révoquer</Button>}</div></td>
      </tr>)}</tbody></table></div>}
    </Card>
    <Modal open={!!detail} title={detail?.label ?? 'Appareil'} meta={detail ? `Propriétaire : ${detail.ownerName}` : undefined} dismissible onClose={() => setDetail(null)}>
      {detail && <><p>Statut : <Tag tone={detail.status === 'APPROVED' ? 'ok' : detail.status === 'PENDING' ? 'warn' : 'danger'}>{label[detail.status]}</Tag></p><p>Dernière utilisation : {date(detail.lastSeenAt)}</p><h3>Utilisé par</h3>{detail.usedBy.length === 0 ? <Empty title="Aucun pointage enregistré" /> : <ul className="feature-list">{detail.usedBy.map((u) => <li key={u.userId}><strong>{u.fullName}</strong><p>{u.punches} pointage{u.punches > 1 ? 's' : ''} · dernière fois : {date(u.lastAt)}</p></li>)}</ul>}</>}
    </Modal>
    {dialog}
  </>;
}
