import packageJson from '../../package.json';
import { runtimeEnvironment } from './environment.dynamic';

export const environment = {
  production: true,
  apiBaseUrl: runtimeEnvironment.apiBaseUrl ?? '/api',
  websocketUrl: runtimeEnvironment.websocketUrl ?? '/ws',
  keycloakUrl: runtimeEnvironment.keycloakUrl ?? 'https://keycloak.irtsysx.fr/auth',
  keycloakRealm: runtimeEnvironment.keycloakRealm ?? 'SystemX360',
  keycloakClientId: runtimeEnvironment.keycloakClientId ?? 'storylines',
  authEnabled: runtimeEnvironment.authEnabled ?? true,
  appVersion: packageJson.version,
};
