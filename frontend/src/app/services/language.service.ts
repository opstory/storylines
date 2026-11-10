import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { TranslateService, TranslationObject } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { BehaviorSubject } from 'rxjs';
import { EDITION } from '@edition';

export type AppLanguage = 'en' | 'fr';

const LANGUAGE_STORAGE_KEY = 'storylines.language';
const DEFAULT_LANGUAGE: AppLanguage = 'en';
const SUPPORTED_LANGUAGES: AppLanguage[] = ['en', 'fr'];
const LOCALES: Record<AppLanguage, string> = {
  en: 'en-US',
  fr: 'fr-FR',
};

@Injectable({
  providedIn: 'root',
})
export class LanguageService {
  private readonly document = inject(DOCUMENT);
  private readonly translate = inject(TranslateService);
  private readonly http = inject(HttpClient);
  private readonly editionTranslationsLoaded = new Set<AppLanguage>();
  private readonly currentLanguageSubject = new BehaviorSubject<AppLanguage>(DEFAULT_LANGUAGE);

  readonly currentLanguage$ = this.currentLanguageSubject.asObservable();

  async initialize(): Promise<void> {
    this.translate.addLangs(SUPPORTED_LANGUAGES);
    this.translate.setDefaultLang(DEFAULT_LANGUAGE);

    const initialLanguage = this.resolveInitialLanguage();
    await this.useLanguage(initialLanguage);
  }

  async setLanguage(language: AppLanguage): Promise<void> {
    await this.useLanguage(language);
  }

  getCurrentLanguage(): AppLanguage {
    return this.currentLanguageSubject.value;
  }

  getCurrentLocale(): string {
    return LOCALES[this.getCurrentLanguage()];
  }

  formatDate(date: Date, options?: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(this.getCurrentLocale(), options).format(date);
  }

  private async useLanguage(language: AppLanguage): Promise<void> {
    await firstValueFrom(this.translate.use(language));
    await this.loadEditionTranslations(language);
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    this.document.documentElement.lang = language;
    this.currentLanguageSubject.next(language);
  }

  // Merges the translation files the edition adds (/i18n/<lang>/<name>.json) on top of the core ones
  private async loadEditionTranslations(language: AppLanguage): Promise<void> {
    if (this.editionTranslationsLoaded.has(language)) return;

    for (const name of EDITION.extraTranslations) {
      const translations = await firstValueFrom(
        this.http.get<TranslationObject>(`/i18n/${language}/${name}.json`)
      );
      this.translate.setTranslation(language, translations, true);
    }
    this.editionTranslationsLoaded.add(language);
  }

  private resolveInitialLanguage(): AppLanguage {
    const storedLanguage = this.normalizeLanguage(localStorage.getItem(LANGUAGE_STORAGE_KEY));
    if (storedLanguage) {
      return storedLanguage;
    }

    const browserLanguages = [navigator.language, ...(navigator.languages ?? [])];
    for (const browserLanguage of browserLanguages) {
      const normalized = this.normalizeLanguage(browserLanguage);
      if (normalized) {
        return normalized;
      }
    }

    return DEFAULT_LANGUAGE;
  }

  private normalizeLanguage(language: string | null | undefined): AppLanguage | null {
    if (!language) {
      return null;
    }

    const normalizedLanguage = language.toLowerCase();
    if (normalizedLanguage.startsWith('fr')) {
      return 'fr';
    }

    if (normalizedLanguage.startsWith('en')) {
      return 'en';
    }

    return null;
  }
}
