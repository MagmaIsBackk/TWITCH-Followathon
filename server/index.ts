import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { envSchema } from './env.js';
import { createApplication } from './app.js';
const parsed = envSchema.safeParse(process.env);
if (!parsed.success) { console.error('Configuration .env invalide :', parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n')); process.exit(1); }
// Vite's dev server exposes project files: only `npm run dev` may enable it, never .env.
const dev = process.argv.includes('--dev');
const env = { ...parsed.data, NODE_ENV: dev ? 'development' as const : 'production' as const };
if (!dev && !existsSync(resolve('dist/index.html'))) { console.error('Interface non compilée. Lancez d’abord : npm run build'); process.exit(1); }
if (!env.APP_URL.startsWith('https://')) console.warn('APP_URL en HTTP : les échanges ne sont pas chiffrés. Suffisant entre amis, à éviter pour un service public.');
const service = createApplication(env);
let vite: { close(): Promise<void> } | undefined;
if (dev) {
  const { createServer } = await import('vite');
  const devServer = await createServer({ server: { middlewareMode: true, hmr: { server: service.http },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', '*.sqlite*'] } }, appType: 'spa' });
  vite = devServer; service.app.use(devServer.middlewares);
} else {
  service.app.use(express.static(resolve('dist'), { index: false }));
  service.app.get(['/', '/rejoindre', '/dashboard', '/dashboard/events', '/dashboard/config', '/overlay'], (_req, res) => res.sendFile(resolve('dist/index.html')));
}
service.app.use(service.errors);
service.http.listen(env.PORT, env.HOST, () => { console.log(`Followathon disponible sur ${env.APP_URL} (sur ce PC : http://localhost:${env.PORT})`); void service.start(); });
let closing = false;
const shutdown = async () => { if (closing) return; closing = true; await vite?.close(); await service.close(); process.exit(0); };
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
