import packageJson from '../../package.json';
import { runtimeEnvironment } from './environment.dynamic';

export const environment = {
  production: false,
  apiBaseUrl: runtimeEnvironment.apiBaseUrl ?? 'http://localhost:8080/api',
  websocketUrl: runtimeEnvironment.websocketUrl ?? 'ws://localhost:8080/ws',
  keycloakUrl: runtimeEnvironment.keycloakUrl ?? 'http://localhost:8085',
  keycloakRealm: runtimeEnvironment.keycloakRealm ?? 'master',
  keycloakClientId: runtimeEnvironment.keycloakClientId ?? 'storylines-app',
  authEnabled: runtimeEnvironment.authEnabled ?? true,
  appVersion: packageJson.version,
};
