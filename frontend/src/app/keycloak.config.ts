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
    features: [
      // Refresh the expired token, however long the user has been inactive, and never log out from here. By
      // default the token is only refreshed after user activity in the last 5 minutes, and the user is logged
      // out otherwise, or when the refresh fails: operators keep the app open on a screen they don't touch,
      // Chrome delays the timers of background tabs (AuthService's refresh comes too late) and a refresh can
      // fail on wake before the network is back. The Keycloak server decides when a session ends: then the
      // refresh is refused and keycloak-js sends the user to the login page (onLoad 'login-required').
      withAutoRefreshToken({
        sessionTimeout: Number.POSITIVE_INFINITY,
        onInactivityTimeout: 'none',
      }),
    ],
    providers: [
      AutoRefreshTokenService,
      UserActivityService,
      {
        provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
        useValue: [allRequestsCondition],
      },
    ],
  });
