import {
  PublicClientApplication,
  EventType,
  AuthenticationResult,
  InteractionRequiredAuthError,
} from '@azure/msal-browser';
import { msalConfig, loginRequest } from './msalConfig';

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

export async function acquireAccessToken(): Promise<string> {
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
