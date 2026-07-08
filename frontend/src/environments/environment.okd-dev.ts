import packageJson from '../../package.json';
import { runtimeEnvironment } from './environment.dynamic';

export const environment = {
  production: true,
  apiBaseUrl: runtimeEnvironment.apiBaseUrl ?? '/api',
  websocketUrl: runtimeEnvironment.websocketUrl ?? '/ws/ws',
  keycloakUrl: runtimeEnvironment.keycloakUrl ?? 'https://keycloak.irtsysx.fr/auth',
  keycloakRealm: runtimeEnvironment.keycloakRealm ?? 'smite',
  keycloakClientId: runtimeEnvironment.keycloakClientId ?? 'okd-dev-techlab-rte-dev',
  authEnabled: runtimeEnvironment.authEnabled ?? true,
  appVersion: packageJson.version,
};
