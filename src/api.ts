let csrf = '';
// Clipboard API can be absent when friends visit the server over a public HTTP IP.
// An async wrapper turns that case into a rejection handled by the copy buttons.
export async function copyText(value: string) {
  if (!navigator.clipboard) throw new Error('Copie automatique indisponible en HTTP.');
  await navigator.clipboard.writeText(value);
}
export function setCsrf(value: string) { csrf = value; }
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401) window.location.assign('/?error=session');
    throw new Error(data.error || 'La requête a échoué.');
  }
  return data as T;
}
