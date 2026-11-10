import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideKeycloakAngular } from './keycloak.config';
import { includeBearerTokenInterceptor } from 'keycloak-angular';
import { provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { CardsService } from './services/cards.service';
import { StorylineService } from './services/storyline.service';
import { LanguageService } from './services/language.service';
import { environment } from '../environments/environment';

const authProviders = environment.authEnabled ? [provideKeycloakAngular()] : [];
const httpClientFeatures = environment.authEnabled
  ? [withInterceptors([includeBearerTokenInterceptor])]
  : [];

export const appConfig: ApplicationConfig = {
  providers: [
    ...authProviders,
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideNativeDateAdapter(),
    provideHttpClient(...httpClientFeatures),
    ...provideTranslateService(),
    ...provideTranslateHttpLoader({
      prefix: '/i18n/',
      suffix: '/translations.json',
      enforceLoading: true,
    }),
    provideAppInitializer(() => inject(LanguageService).initialize()),
    CardsService,
    StorylineService,
  ],
};
