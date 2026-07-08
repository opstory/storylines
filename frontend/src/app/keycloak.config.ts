import {
  provideKeycloak,
  createInterceptorCondition,
  IncludeBearerTokenCondition,
  INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
  withAutoRefreshToken,
  AutoRefreshTokenService,
  UserActivityService,
} from 'keycloak-angular';
import { environment } from '../environments/environment';

// Condition to include Bearer token for all requests
const allRequestsCondition = createInterceptorCondition<IncludeBearerTokenCondition>({
  urlPattern: /^.*$/i, // Matches all URLs
});

export const provideKeycloakAngular = () =>
  provideKeycloak({
    config: {
      realm: environment.keycloakRealm,
      url: environment.keycloakUrl,
      clientId: environment.keycloakClientId,
    },
    initOptions: {
      onLoad: 'login-required',
      checkLoginIframe: false,
    },
    features: [withAutoRefreshToken()],
    providers: [
      AutoRefreshTokenService,
      UserActivityService,
      {
        provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
        useValue: [allRequestsCondition],
      },
    ],
  });
