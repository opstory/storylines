import { Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

@Injectable({
  providedIn: 'root',
})
export class AdminGuard implements CanActivate {
  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  async canActivate(): Promise<boolean> {
    const userInfo = await this.authService.getUserInfo();

    if (userInfo && userInfo.is_admin) return true;

    // Redirect to home if not admin
    this.router.navigate(['/']);
    return false;
  }
}
