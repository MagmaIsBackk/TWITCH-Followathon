import { envSchema } from '../server/env.js';
import { scopes } from '../server/twitch.js';
export const testEnv = () => envSchema.parse({ SESSION_SECRET: 's'.repeat(48), SETUP_KEY: 'k'.repeat(32), DATABASE_PATH: ':memory:', NODE_ENV: 'test',
  TWITCH_CLIENT_ID: 'client', TWITCH_CLIENT_SECRET: 'secret', APP_URL: 'http://localhost:3000' });
export function twitchMock() {
  const state = { user: '123', refreshes: 0, revoked: false, expired: false, pending: false, tokenStatus: 200, calls: [] as string[] };
  const request: typeof fetch = async (input, init) => {
    const url = String(input); state.calls.push(url);
    if (url.endsWith('/token')) {
      const params = init?.body as URLSearchParams;
      if (params.get('grant_type') === 'refresh_token') { state.refreshes++; state.expired = false; }
      if (state.pending && params.get('device_code')) return Response.json({ status: 400, message: 'authorization_pending' }, { status: 400 });
      return Response.json({ access_token: 'private-access', refresh_token: 'private-refresh', expires_in: 14400 }, { status: state.tokenStatus });
    }
    if (url.endsWith('/oauth2/device')) return Response.json({ device_code: 'device', user_code: 'ABCDEFGH', verification_uri: 'https://www.twitch.tv/activate?device-code=ABCDEFGH', expires_in: 1800, interval: 5 });
    if (url.endsWith('/validate')) return state.revoked || state.expired ? Response.json({}, { status: 401 }) : Response.json({ client_id: 'client', user_id: state.user, scopes });
    if (url.endsWith('/users')) return Response.json({ data: [{ id: state.user, login: `user${state.user}`, display_name: `User${state.user}`, profile_image_url: 'https://static-cdn.jtvnw.net/avatar.png' }] });
    if (url.endsWith('/revoke')) return new Response('', { status: 200 });
    if (url.endsWith('/eventsub/subscriptions')) { const body = JSON.parse(String(init?.body)); return Response.json({ data: [{ id: `sub-${body.type}` }] }); }
    throw new Error('Unexpected request');
  };
  return { state, request };
}
