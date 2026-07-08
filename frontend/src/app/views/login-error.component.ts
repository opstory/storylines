import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../shared/shared-material.module';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-login-error',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule, TranslatePipe],
  template: `
    <div class="error-container">
      <mat-card class="error-card">
        <mat-card-content>
          <div class="error-content">
            <mat-icon class="error-icon">lock_outline</mat-icon>
            <h2>{{ 'loginError.title' | translate }}</h2>
            <p>{{ 'loginError.message' | translate }}</p>
            <p class="error-details">
              {{ 'loginError.details' | translate }}
            </p>
          </div>
        </mat-card-content>
        <mat-card-actions>
          <button mat-raised-button (click)="login()">
            <mat-icon>login</mat-icon>
            {{ 'loginError.login' | translate }}
          </button>
        </mat-card-actions>
      </mat-card>
    </div>
  `,
  styles: [
    `
      .error-container {
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 100vh;
        background: linear-gradient(135deg, #0e5a6b 0%, #d98b2b 100%);
      }

      .error-card {
        width: 100%;
        max-width: 500px;
      }

      .error-content {
        text-align: center;
      }

      .error-icon {
        font-size: 64px;
        width: 64px;
        height: 64px;
      }

      mat-card-actions {
        display: flex;
        justify-content: center;
        padding: 20px;
      }
    `,
  ],
})
export class LoginErrorComponent {
  login(): void {
    // Reload the page to trigger Keycloak login
    window.location.href = '/';
  }
}
