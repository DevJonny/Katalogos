const CLIENT_ID_KEY = 'katalogos_ext_google_client_id';
const TOKEN_KEY = 'katalogos_ext_google_token';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';

interface StoredToken {
  accessToken: string;
  expiresAt: number;
}

export async function getSavedExtClientId(): Promise<string> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const res = await chrome.storage.local.get(CLIENT_ID_KEY);
    return (res[CLIENT_ID_KEY] as string | undefined) ?? '';
  }
  return localStorage.getItem(CLIENT_ID_KEY) ?? '';
}

export async function saveExtClientId(clientId: string): Promise<void> {
  const trimmed = clientId.trim();
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [CLIENT_ID_KEY]: trimmed });
  } else {
    localStorage.setItem(CLIENT_ID_KEY, trimmed);
  }
}

export function getExtensionRedirectUri(): string {
  if (typeof chrome !== 'undefined' && chrome.identity?.getRedirectURL) {
    return chrome.identity.getRedirectURL('oauth2');
  }
  return 'https://<extension-id>.chromiumapp.org/oauth2';
}

export async function getCachedToken(): Promise<string | null> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return null;
  const res = await chrome.storage.local.get(TOKEN_KEY);
  const stored = res[TOKEN_KEY] as StoredToken | undefined;
  if (stored && Date.now() < stored.expiresAt - 60_000) {
    return stored.accessToken;
  }
  return null;
}

export async function clearCachedToken(): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.remove(TOKEN_KEY);
  }
}

/**
 * Cross-browser (Chrome + Microsoft Edge) OAuth 2.0 implicit token flow using
 * chrome.identity.launchWebAuthFlow.
 */
export async function authenticateWithGoogle(
  clientId: string,
  interactive = true,
): Promise<string> {
  const cached = await getCachedToken();
  if (cached) return cached;

  if (!clientId.trim()) {
    throw new Error('Enter your Google OAuth Web Client ID in the Sync tab first.');
  }
  if (typeof chrome === 'undefined' || !chrome.identity?.launchWebAuthFlow) {
    throw new Error('chrome.identity API is unavailable outside an extension context.');
  }

  const redirectUri = getExtensionRedirectUri();
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId.trim());
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set('scope', CALENDAR_SCOPE);
  if (interactive) {
    authUrl.searchParams.set('prompt', 'select_account');
  }

  const responseUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl.toString(),
    interactive,
  });

  if (!responseUrl) {
    throw new Error('Google sign-in was cancelled.');
  }

  const hash = new URL(responseUrl).hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);
  const accessToken = params.get('access_token');
  const expiresIn = Number(params.get('expires_in') ?? '3500');

  if (!accessToken) {
    throw new Error(params.get('error_description') || params.get('error') || 'No access token returned.');
  }

  const stored: StoredToken = {
    accessToken,
    expiresAt: Date.now() + expiresIn * 1000,
  };
  await chrome.storage.local.set({ [TOKEN_KEY]: stored });
  return accessToken;
}
