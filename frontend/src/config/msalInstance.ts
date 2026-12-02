import {
  PublicClientApplication,
  EventType,
  AuthenticationResult,
  InteractionRequiredAuthError,
} from '@azure/msal-browser';
import { msalConfig, loginRequest, graphPhotoRequest } from './msalConfig';

export const msalInstance = new PublicClientApplication(msalConfig);

msalInstance.addEventCallback((event) => {
  if (event.eventType === EventType.LOGIN_SUCCESS && event.payload) {
    msalInstance.setActiveAccount((event.payload as AuthenticationResult).account);
  }
});

export const msalReady = msalInstance
  .initialize()
  .then(() => msalInstance.handleRedirectPromise())
  .then((result) => {
    if (result?.account) {
      msalInstance.setActiveAccount(result.account);
      return { isRedirectReturn: true };
    }
    const existing = msalInstance.getAllAccounts();
    if (existing.length > 0) {
      msalInstance.setActiveAccount(existing[0]);
    }
    return { isRedirectReturn: false };
  });

// Varias llamadas HTTP en paralelo (p. ej. Promise.all de refreshData) pueden quedarse
// sin token al mismo tiempo. Sin esto, cada una dispara su propio acquireTokenRedirect
// y, si ese redirect no llega a navegar (proxy corporativo, etc.), ninguna de las
// llamadas en espera resuelve ni rechaza nunca — la UI queda colgada para siempre.
let inFlightTokenRequest: Promise<string> | null = null;
const ACQUIRE_TOKEN_TIMEOUT_MS = 20_000;

export async function acquireAccessToken(): Promise<string> {
  if (!inFlightTokenRequest) {
    inFlightTokenRequest = acquireAccessTokenInternal().finally(() => {
      inFlightTokenRequest = null;
    });
  }
  const shared = inFlightTokenRequest;

  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error('Tiempo de espera agotado renovando la sesión de Microsoft Entra ID. Recarga la página.')), ACQUIRE_TOKEN_TIMEOUT_MS);
  });

  return Promise.race([shared, timeout]);
}

async function acquireAccessTokenInternal(): Promise<string> {
  await msalReady;
  const account = msalInstance.getActiveAccount();
  if (!account) {
    throw new Error('No hay una sesión activa de Microsoft Entra ID.');
  }
  try {
    const result = await msalInstance.acquireTokenSilent({ ...loginRequest, account });
    return result.accessToken;
  } catch (err) {
    const isRecoverable = err instanceof InteractionRequiredAuthError || (err as { errorCode?: string })?.errorCode === 'timed_out';
    if (isRecoverable) {
      await msalInstance.acquireTokenRedirect(loginRequest);
      throw new Error('Redirigiendo para renovar sesión de Microsoft Entra ID...');
    }
    throw err;
  }
}

export async function fetchUserPhotoUrl(): Promise<string | null> {
  await msalReady;
  const account = msalInstance.getActiveAccount();
  if (!account) return null;
  try {
    const result = await msalInstance.acquireTokenSilent({ ...graphPhotoRequest, account });
    const res = await fetch('https://graph.microsoft.com/v1.0/me/photo/$value', {
      headers: { Authorization: `Bearer ${result.accessToken}` },
    });
    if (!res.ok) {
      console.warn('[Graph photo] HTTP', res.status, await res.text().catch(() => ''));
      return null;
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch (err) {
    console.warn('[Graph photo] token/fetch error', err);
    return null;
  }
}
