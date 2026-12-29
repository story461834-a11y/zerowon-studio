const API_URL = (process.env.STUDIO_API_URL || '').replace(/\/$/, '');
const SECRET = (process.env.STUDIO_WEBHOOK_SECRET || '').trim();

export function isSyncConfigured() {
  return Boolean(
    API_URL &&
      (SECRET || (process.env.ACTIONS_ID_TOKEN_REQUEST_URL && process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN))
  );
}

async function getEngineAuthHeaders() {
  if (process.env.ACTIONS_ID_TOKEN_REQUEST_URL && process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN && API_URL) {
    const sep = process.env.ACTIONS_ID_TOKEN_REQUEST_URL.includes('?') ? '&' : '?';
    const url = `${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}${sep}audience=${encodeURIComponent(API_URL)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      throw new Error(`Failed to mint GitHub OIDC token: HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!data?.value) throw new Error('Empty GitHub OIDC token');
    return {
      Authorization: `Bearer ${data.value}`,
      'X-Studio-Auth': 'github-oidc',
    };
  }
  if (SECRET) {
    return { 'X-Studio-Secret': SECRET };
  }
  return null;
}

export async function pullStudioContext() {
  if (!isSyncConfigured()) {
    console.log('[Sync] STUDIO_API_URL not configured or no OIDC/secret context; running repo-local.');
    return null;
  }
  try {
    const headers = await getEngineAuthHeaders();
    if (!headers) return null;
    const res = await fetch(`${API_URL}/api/engine/state`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      console.warn(`[Sync] Pull state HTTP ${res.status}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn('[Sync] Pull state failed:', err.message);
    return null;
  }
}

export async function pushStudioSync(payload) {
  if (!isSyncConfigured()) return false;
  try {
    const headers = await getEngineAuthHeaders();
    if (!headers) return false;
    const res = await fetch(`${API_URL}/api/engine/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) {
      console.warn(`[Sync] Push sync HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[Sync] Push sync failed:', err.message);
    return false;
  }
}
