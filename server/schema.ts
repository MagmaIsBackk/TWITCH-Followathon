import { z } from 'zod';
import type { Config } from '../shared/model.js';
const seconds = z.number().int().min(0).max(31_536_000);
export const configSchema: z.ZodType<Config> = z.object({
  initialSeconds: seconds, maxEnabled: z.boolean(), maxSeconds: seconds.min(1),
  rules: z.object({ follow: seconds, tier1: seconds, tier2: seconds, tier3: seconds,
    resub: seconds, gift: seconds, bits: seconds, bitsUnit: z.number().int().min(1).max(1_000_000) }).strict(),
  overlay: z.object({ title: z.string().max(80), size: z.number().int().min(24).max(240),
    font: z.enum(['monospace', 'sans-serif', 'serif']), color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    shadow: z.boolean(), outline: z.number().int().min(0).max(8), showEvent: z.boolean(), animations: z.boolean() }).strict()
}).strict();
