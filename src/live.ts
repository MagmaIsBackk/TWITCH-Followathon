import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import type { Snapshot, Alert } from '../shared/model';
export function useLive(overlay = false) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [connected, setConnected] = useState(false);
  const [alert, setAlert] = useState<Alert>();
  useEffect(() => {
    const socket = io({ auth: { role: overlay ? 'overlay' : 'dashboard' } });
    const seen = new Set<number>(); const queue: Alert[] = []; let active = false; let timeout: ReturnType<typeof setTimeout>;
    function advance() {
      const next = queue.shift(); setAlert(next); active = !!next;
      if (next) timeout = setTimeout(advance, 5500);
    }
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('snapshot', (s: Snapshot) => setSnapshot(s));
    socket.on('alert', (a: Alert) => {
      if (seen.has(a.id)) return; seen.add(a.id); if (seen.size > 1000) seen.delete(seen.values().next().value!);
      if (queue.length < 50) queue.push(a); if (!active) advance();
    });
    return () => { clearTimeout(timeout); socket.disconnect(); };
  }, [overlay]);
  return { snapshot, connected, alert };
}
