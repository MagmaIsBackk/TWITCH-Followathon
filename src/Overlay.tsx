import { formatTime, labels, type Snapshot, type Alert } from '../shared/model';
import { useLive } from './live';
export function TimerDisplay({ snapshot, alert }: { snapshot?: Snapshot; alert?: Alert }) {
  const o = snapshot?.overlay;
  return <div className="overlay-display" style={o ? { color: o.color, fontFamily: o.font, textShadow: o.shadow ? '0 3px 18px #000b' : 'none' } : undefined}>
    <div className="overlay-title">{o?.title || (o ? '' : 'SUBATHON')}</div>
    <div className="overlay-digits" style={{ fontSize: o?.size ?? 96, WebkitTextStroke: `${o?.outline ?? 0}px #000` }}>{snapshot ? formatTime(snapshot.remainingMs) : '—:—:—'}</div>
    {o?.showEvent && alert && <div key={alert.id} className={o.animations ? 'overlay-alert animate' : 'overlay-alert'}>
      <strong>+{formatTime(alert.addedMs)}</strong>
      <p>{alert.test && <b>[TEST] </b>}Merci {alert.user} pour {alert.quantity > 1 ? `${alert.quantity} ` : ''}{labels[alert.kind] || alert.kind}{alert.channel && <> chez <b>{alert.channel}</b></>} !</p>
    </div>}
  </div>;
}
export default function Overlay() {
  const live = useLive(true);
  return <div className="overlay-root"><TimerDisplay snapshot={live.snapshot} alert={live.alert}/>{!live.connected && <small className="overlay-offline">Reconnexion…</small>}</div>;
}
