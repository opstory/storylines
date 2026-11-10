import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { environment } from '../../environments/environment';
import { Organization } from '../models/organizations';

@Injectable({ providedIn: 'root' })
export class OrganizationStoreService {
  private userOrganization = <Organization>{};
  private _resolveUserOrganization!: () => void;
  private _rejectUserOrganization!: (err: any) => void;
  private userOrganizationLoaded = false;

  constructor(
    private http: HttpClient,
    private snackBar: MatSnackBar
  ) {
    console.log('OrganizationStoreService initialized');
    this.getUserOrganization();
  }

  private userOrganizationSubject = new Promise<void>((resolve, reject) => {
    this._resolveUserOrganization = resolve;
    this._rejectUserOrganization = reject;
  });

  private getUserOrganization(): void {
    if (this.userOrganizationLoaded) return;
    const apiUrl = environment.apiBaseUrl;
    this.http.get<Organization>(`${apiUrl}/userOrganization`).subscribe({
      next: organization => {
        this.userOrganization = organization;
        this.userOrganizationLoaded = true;
        this._resolveUserOrganization();
      },
      error: error => {
        this.userOrganizationLoaded = true;
        // Check if it's a 400 error indicating user has no organization
        if (error?.status === 400 && error?.error?.detail?.includes('not associated')) {
          // User is not associated with any organization - resolve with empty organization
          this.userOrganization = { _id: '', name: '' };
          this._resolveUserOrganization();
        } else {
          this._rejectUserOrganization(error);
          if (error?.error?.detail)
            this.snackBar.open(
              'Error retrieving the user organization: ' + error.error.detail,
              'Close',
              { duration: 15000 }
            );
          else
            this.snackBar.open('Server connection error: ' + error.message, 'Close', {
              duration: 15000,
            });
          console.error('Error fetching user organization:', error);
        }
      },
    });
  }

  async getUserOrganizationId(force: boolean = false): Promise<string | null> {
    if (force) {
      this.userOrganizationLoaded = false;
      this.getUserOrganization();
    }
    if (this.userOrganizationLoaded) return this.userOrganization._id || null;
    await this.userOrganizationSubject;
    return this.userOrganization._id || null;
  }
  async getUserOrganizationName(): Promise<string> {
    if (this.userOrganizationLoaded) return this.userOrganization.name;
    await this.userOrganizationSubject;
    return this.userOrganization.name;
  }

  async getUserOrganizations(): Promise<Organization[]> {
    const apiUrl = environment.apiBaseUrl;
    return firstValueFrom(this.http.get<Organization[]>(`${apiUrl}/userOrganizations`));
  }

  /** User IDs of everyone with access to the active organization (used for @-mentions). */
  async getOrganizationUsers(): Promise<string[]> {
    const organizationId = await this.getUserOrganizationId();
    if (!organizationId) return [];
    const apiUrl = environment.apiBaseUrl;
    return firstValueFrom(this.http.get<string[]>(`${apiUrl}/organizations/${organizationId}/users`));
  }

  /**
   * Resolve the organization a workspace belongs to and make it the active one.
   *
   * Workspace links carry no organization (/workspaces/:id/cards/:id), so a link
   * shared between organizations would otherwise be requested under whichever
   * organization happens to be active and come back 404. Returns the id of the
   * organization that owns the workspace.
   */
  async activateOrganizationForWorkspace(workspaceId: string): Promise<string> {
    const apiUrl = environment.apiBaseUrl;
    const activeOrganizationId = await this.getUserOrganizationId();

    const organization = await firstValueFrom(
      this.http.get<Organization>(`${apiUrl}/workspaces/${workspaceId}/organization`)
    );

    if (organization._id !== activeOrganizationId) {
      await this.switchActiveOrganization(organization);
    }

    return organization._id;
  }

  async switchActiveOrganization(organization: Organization): Promise<void> {
    const apiUrl = environment.apiBaseUrl;
    await firstValueFrom(
      this.http.patch(`${apiUrl}/auth/me/active-organization`, { organization_id: organization._id })
    );
    // Update the cache directly (rather than a forced refetch) so callers see
    // the new active organization immediately, with no round trip or race
    // against the promise-once-resolved pattern used by getUserOrganizationId.
    this.userOrganization = organization;
    this.userOrganizationLoaded = true;
  }
}
