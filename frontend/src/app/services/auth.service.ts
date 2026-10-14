import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import Keycloak from 'keycloak-js';
import { UserInfo } from '../models/user';
import { environment } from '../../environments/environment';
import { firstValueFrom, BehaviorSubject, Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly keycloak = inject(Keycloak, { optional: true });
  private userInfo: UserInfo | null = null;
  private apiUrl = environment.apiBaseUrl;
  private authReadySubject = new BehaviorSubject<boolean>(false);
  public authReady$ = this.authReadySubject.asObservable();
  private tokenRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private lastRefreshTime: number = 0;
  private readonly MIN_REFRESH_INTERVAL = 5000; // Minimum 5 seconds between refreshes

  constructor(
    private router: Router,
    private http: HttpClient
  ) {
    this.initializeAuthReady();
    this.initializeTokenRefresh();
  }

  private initializeAuthReady(): void {
    if (!environment.authEnabled) {
      this.authReadySubject.next(true);
      return;
    }

    // Update auth ready state whenever keycloak authentication changes
    if (this.keycloak?.authenticated && this.keycloak.token) {
      this.authReadySubject.next(true);
    }
  }

  private initializeTokenRefresh(): void {
    if (!environment.authEnabled || !this.keycloak?.authenticated || !this.keycloak.tokenParsed) {
      return;
    }

    // Start refresh mechanism
    this.scheduleTokenRefresh();
  }

  private scheduleTokenRefresh(): void {
    // Clear any existing timer
    if (this.tokenRefreshTimer) clearTimeout(this.tokenRefreshTimer);

    const tokenParsed = this.keycloak?.tokenParsed as any;
    if (!tokenParsed) return;

    const expiresAt = (tokenParsed.exp || 0) * 1000; // Convert to milliseconds
    const issuedAt = (tokenParsed.iat || 0) * 1000;
    const tokenDuration = expiresAt - issuedAt;
    const halfwayTime = tokenDuration / 2;

    // Calculate when to refresh (at halfway point)
    const refreshTime = issuedAt + halfwayTime;
    const now = Date.now();
    const timeUntilRefresh = refreshTime - now;

    // Prevent rapid successive refreshes
    const timeSinceLastRefresh = now - this.lastRefreshTime;
    if (timeSinceLastRefresh < this.MIN_REFRESH_INTERVAL) {
      const waitTime = this.MIN_REFRESH_INTERVAL - timeSinceLastRefresh;
      this.tokenRefreshTimer = setTimeout(() => {
        this.scheduleTokenRefresh();
      }, waitTime);
      return;
    }

    if (timeUntilRefresh > 0) {
      // Set timer to refresh at halfway point
      this.tokenRefreshTimer = setTimeout(async () => {
        await this.refreshToken();
        // Reschedule for the new token
        this.scheduleTokenRefresh();
      }, timeUntilRefresh);
    } else {
      // Token is already past halfway, refresh immediately
      this.refreshToken().then(() => {
        this.scheduleTokenRefresh();
      });
    }
  }

  private async refreshToken(): Promise<void> {
    try {
      // Use minValidity of 30 seconds to force a refresh
      await this.keycloak?.updateToken(30);
      this.lastRefreshTime = Date.now();
    } catch (error) {
      console.error('[AuthService] Failed to refresh token:', error);
      this.lastRefreshTime = Date.now(); // Still update to prevent rapid retries
    }
  }

  async getUserInfo(): Promise<UserInfo | null> {
    if (this.userInfo) return this.userInfo;

    try {
      // Fetch user info from backend to get admin status
      const backendUserInfo = await firstValueFrom(this.http.get<any>(`${this.apiUrl}/auth/me`));

      const profile =
        environment.authEnabled && this.keycloak ? await this.keycloak.loadUserProfile() : null;

      const username = profile?.username || backendUserInfo.id || backendUserInfo.email;
      const email = profile?.email || backendUserInfo.email || backendUserInfo.id;
      const name = profile
        ? `${profile.firstName || ''} ${profile.lastName?.toUpperCase() || ''}`.trim() ||
          profile.username ||
          email ||
          'Unknown'
        : username || email || 'Unknown';

      this.userInfo = {
        name,
        email,
        username,
        is_admin: backendUserInfo.is_admin || false,
        snooze_duration: backendUserInfo.snooze_duration || 5,
        preferred_workspace: backendUserInfo.preferred_workspace || null,
        highlight_linked_cards: backendUserInfo.highlight_linked_cards || false,
      };

      // Mark auth as ready once user info is loaded
      this.authReadySubject.next(true);
      return this.userInfo;
    } catch (error) {
      console.error('Error fetching user info:', error);
      return null;
    }
  }

  isUserLoggedIn(): boolean {
    if (!environment.authEnabled) {
      return true;
    }

    return this.keycloak?.authenticated ? true : false;
  }

  getToken(): string | null {
    return this.keycloak?.token || null;
  }

  isAuthReady(): boolean {
    if (!environment.authEnabled) {
      return true;
    }

    return this.isUserLoggedIn() && !!this.keycloak?.token;
  }

  getAuthReadyObservable(): Observable<boolean> {
    return this.authReady$;
  }

  isAuthEnabled(): boolean {
    return environment.authEnabled;
  }

  openProfile(): void {
    if (!environment.authEnabled || !this.keycloak) {
      return;
    }

    window.open(this.keycloak.createAccountUrl(), '_blank');
  }

  async logout(): Promise<void> {
    try {
      if (!environment.authEnabled) {
        this.router.navigate(['/']);
        return;
      }

      // Clear refresh timer
      if (this.tokenRefreshTimer) {
        clearInterval(this.tokenRefreshTimer);
        this.tokenRefreshTimer = null;
      }

      await this.keycloak?.logout();
      this.userInfo = null;
      this.authReadySubject.next(false);
      this.router.navigate(['/']);
    } catch (error) {
      console.error('Logout failed', error);
    }
  }
}
