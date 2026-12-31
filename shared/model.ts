export type Config = {
  initialSeconds: number; maxEnabled: boolean; maxSeconds: number;
  rules: { follow: number; tier1: number; tier2: number; tier3: number; resub: number; gift: number; bits: number; bitsUnit: number };
  overlay: { title: string; size: number; font: 'monospace' | 'sans-serif' | 'serif'; color: string; shadow: boolean; outline: number; showEvent: boolean; animations: boolean };
};
export const defaultConfig: Config = {
  initialSeconds: 172800, maxEnabled: true, maxSeconds: 259200,
  rules: { follow: 60, tier1: 300, tier2: 600, tier3: 1200, resub: 300, gift: 300, bits: 60, bitsUnit: 100 },
  overlay: { title: 'SUBATHON', size: 96, font: 'monospace', color: '#ffffff', shadow: true, outline: 0, showEvent: true, animations: true }
};
export type Timer = { status: 'running' | 'paused' | 'stopped' | 'finished'; remainingMs: number; endAt: number | null };
export type Snapshot = Timer & { serverNow: number; overlay: Config['overlay'] };
export type EventKind = 'follow' | 'tier1' | 'tier2' | 'tier3' | 'resub' | 'gift' | 'bits';
export const eventKinds = ['follow', 'tier1', 'tier2', 'tier3', 'resub', 'gift', 'bits'] as const;
export const labels: Record<string, string> = { follow: 'Follow', tier1: 'Sub Tier 1', tier2: 'Sub Tier 2', tier3: 'Sub Tier 3', resub: 'Resub', gift: 'Gift Sub', bits: 'Bits', manual: 'Ajout manuel', remove: 'Retrait manuel', set: 'Durée définie', start: 'Démarrage', resume: 'Reprise', pause: 'Pause', stop: 'Arrêt', reset: 'Réinitialisation', config: 'Configuration' };
export type HistoryEvent = { id: number; eventId: string | null; at: number; user: string; kind: string; quantity: number; addedMs: number; requestedMs: number; test: boolean; channel: string | null };
export type Alert = Pick<HistoryEvent, 'id' | 'user' | 'kind' | 'quantity' | 'addedMs' | 'test' | 'channel'>;
export function formatTime(ms: number) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(v => String(v).padStart(2, '0')).join(':');
}
