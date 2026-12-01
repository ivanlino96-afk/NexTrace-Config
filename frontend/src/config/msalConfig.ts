import { Configuration, LogLevel } from '@azure/msal-browser';

const AZURE_TENANT_ID = '21942f3d-edf7-4805-9a5b-e03d208249c5';
const AZURE_CLIENT_ID = '05225fbb-4ec7-4cd2-8309-09d7a183901e';

const API_SCOPE = `api://${AZURE_CLIENT_ID}/access_as_user`;

export const msalConfig: Configuration = {
  auth: {
    clientId: AZURE_CLIENT_ID,
    authority: `https://login.microsoftonline.com/${AZURE_TENANT_ID}`,
    redirectUri: window.location.origin,
    postLogoutRedirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: 'sessionStorage',
  },
  system: {
    loggerOptions: {
      loggerCallback: (level, message) => {
        if (level <= LogLevel.Error) console.error('[MSAL]', message);
      },
      logLevel: LogLevel.Verbose,
    },
  },
};

export const loginRequest = { scopes: [API_SCOPE] };

export const graphPhotoRequest = { scopes: ['User.Read'] };
