export interface DynamicEnvironmentOverrides {
  apiBaseUrl?: string;
  websocketUrl?: string;
  keycloakUrl?: string;
  keycloakRealm?: string;
  keycloakClientId?: string;
  authEnabled?: boolean;
}

export const runtimeEnvironment: DynamicEnvironmentOverrides = {
  authEnabled: false,
};
