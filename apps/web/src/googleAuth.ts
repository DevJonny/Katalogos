const CLIENT_ID_STORAGE_KEY = 'katalogos_google_client_id';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GoogleTokenResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => GoogleTokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export function getSavedGoogleClientId(): string {
  const fromStorage = localStorage.getItem(CLIENT_ID_STORAGE_KEY)?.trim();
  if (fromStorage) return fromStorage;
  const fromEnv = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
  return fromEnv ?? '';
}

export function saveGoogleClientId(clientId: string): void {
  const trimmed = clientId.trim();
  if (trimmed) {
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
  }
}

export class GoogleOAuthSession {
  private accessToken: string | null = null;
  private expiresAt = 0;

  isSignedIn(): boolean {
    return Boolean(this.accessToken) && Date.now() < this.expiresAt - 60_000;
  }

  async requestToken(clientId: string, prompt: '' | 'consent' = ''): Promise<string> {
    if (!clientId.trim()) {
      throw new Error('Please enter a Google OAuth 2.0 Web Client ID in Settings first.');
    }

    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      throw new Error(
        'Google Identity Services script has not loaded yet. Check your internet connection and reload.',
      );
    }

    return new Promise<string>((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: clientId.trim(),
        scope: CALENDAR_SCOPE,
        callback: (response) => {
          if (response.error || !response.access_token) {
            reject(
              new Error(
                response.error_description ||
                  response.error ||
                  'Google sign-in was cancelled or denied.',
              ),
            );
            return;
          }
          this.accessToken = response.access_token;
          const ttlSeconds = response.expires_in ?? 3500;
          this.expiresAt = Date.now() + ttlSeconds * 1000;
          resolve(response.access_token);
        },
        error_callback: (err) => {
          reject(new Error(err.message || err.type || 'Google sign-in popup failed.'));
        },
      });

      client.requestAccessToken({ prompt });
    });
  }

  async getValidToken(clientId: string): Promise<string> {
    if (this.isSignedIn() && this.accessToken) {
      return this.accessToken;
    }
    return this.requestToken(clientId, '');
  }

  signOut(): void {
    const token = this.accessToken;
    this.accessToken = null;
    this.expiresAt = 0;
    if (token && window.google?.accounts?.oauth2) {
      window.google.accounts.oauth2.revoke(token);
    }
  }
}
