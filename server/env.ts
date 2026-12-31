import 'dotenv/config';
import { z } from 'zod';
export const envSchema = z.object({
  TWITCH_CLIENT_ID: z.string().default(''), TWITCH_CLIENT_SECRET: z.string().default(''),
  SESSION_SECRET: z.string().min(32, 'Lancez npm run setup pour créer SESSION_SECRET.'),
  SETUP_KEY: z.string().min(24, 'Lancez npm run setup pour créer SETUP_KEY.'),
  APP_URL: z.string().url().default('http://localhost:3000'), PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('127.0.0.1'), DATABASE_PATH: z.string().default('./data/followathon.sqlite'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'), TRUST_PROXY: z.enum(['0', '1']).default('0')
});
export type Env = z.infer<typeof envSchema>;
