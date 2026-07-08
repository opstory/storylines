import fs from 'node:fs';
import path from 'node:path';

const outputPath = path.resolve('src/environments/environment.dynamic.ts');

const readString = value => {
  if (value === undefined || value === null || value === '') return undefined;

  return value;
};

const readBoolean = value => {
  if (value === undefined || value === null || value === '') return undefined;

  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
};

const overrides = {
  apiBaseUrl: readString(process.env.FRONTEND_API_BASE_URL),
  websocketUrl: readString(process.env.FRONTEND_WEBSOCKET_URL),
  keycloakUrl: readString(process.env.FRONTEND_KEYCLOAK_URL),
  keycloakRealm: readString(process.env.KEYCLOAK_REALM),
  keycloakClientId: readString(process.env.KEYCLOAK_CLIENT_ID),
  authEnabled: readBoolean(process.env.FRONTEND_AUTH_ENABLED),
};

const definedOverrides = Object.entries(overrides).filter(([, value]) => value !== undefined);

const content = `export interface DynamicEnvironmentOverrides {
  apiBaseUrl?: string;
  websocketUrl?: string;
  keycloakUrl?: string;
  keycloakRealm?: string;
  keycloakClientId?: string;
  authEnabled?: boolean;
}

export const runtimeEnvironment: DynamicEnvironmentOverrides = {
${definedOverrides
  .map(([key, value]) => `  ${key}: ${typeof value === 'string' ? JSON.stringify(value) : value},`)
  .join('\n')}
};
`;

fs.writeFileSync(outputPath, content);
