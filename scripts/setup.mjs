import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
if (existsSync('.env')) {
  console.log('.env existe déjà : aucun fichier modifié.');
} else {
  const content = readFileSync('.env.example', 'utf8')
    .replace('SESSION_SECRET=\n', `SESSION_SECRET=${randomBytes(48).toString('hex')}\n`)
    .replace('SETUP_KEY=\n', `SETUP_KEY=${randomBytes(24).toString('hex')}\n`);
  writeFileSync('.env', content, { mode: 0o600, flag: 'wx' });
  console.log('.env créé. Ajoutez vos identifiants Twitch. Le code de première installation est SETUP_KEY dans .env.');
}
