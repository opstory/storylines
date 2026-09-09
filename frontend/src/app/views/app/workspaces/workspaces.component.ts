import { Component } from '@angular/core';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { ApiService } from '../../../services/api.service';
import { OrganizationStoreService } from '../../../services/organization-store.service';
import { AuthService } from '../../../services/auth.service';
import { Organization, Workspace } from '../../../models/organizations';
import { ErrorMessageComponent } from '../../../components/error-message/error-message.component';
import { CounterComponent } from '../../../components/counter/counter.component';
import { Router, ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-workspaces',
  imports: [SharedMaterialModule, ErrorMessageComponent, CounterComponent],
  templateUrl: './workspaces.component.html',
  styleUrl: './workspaces.component.scss',
})
export class WorkspacesComponent {
  displayedColumns: string[] = ['name'];

  workspaces: Workspace[] = [];
  organizations: Organization[] = [];
  userOrganizationId: string | null = null;
  userOrganizationName: string | null = null;
  userPreferredWorkspaceId: string | null = null;
  errorMessage: string | null = null;
  noOrganizationAssigned: boolean = false;
  loading: boolean = true;
  preferredWorkspaceNotFound: boolean = false;
  jumpToDefaultWorkspace: boolean = true;
  isAdmin: boolean = false;

  constructor(
    private apiService: ApiService,
    private organizationStore: OrganizationStoreService,
    private authService: AuthService,
    private router: Router,
    private route: ActivatedRoute,
    private translate: TranslateService
  ) {}

  ngOnInit() {
    this.authService.getUserInfo().then(userInfo => {
      this.isAdmin = userInfo?.is_admin || false;
    });
    this.loadOrganization();
  }

  loadOrganization() {
    this.organizationStore.getUserOrganizations().then((organizations: Organization[]) => {
      this.organizations = organizations;
    });
    this.organizationStore.getUserOrganizationId(true).then((organizationId: string | null) => {
      if (!organizationId) {
        this.noOrganizationAssigned = true;
        this.loading = false;
        return;
      }
      this.userOrganizationId = organizationId;
      this.getWorkspaces();
    });
    this.organizationStore
      .getUserOrganizationName()
      .then((organizationName: string) => {
        this.userOrganizationName = organizationName;
      })
      .catch(error => {
        this.errorMessage =
          error?.error?.detail || this.translate.instant('workspaces.serverError');
        console.error('Error fetching organization name:', error);
      })
      .finally(() => {
        if (!this.noOrganizationAssigned && !this.preferredWorkspaceNotFound) this.loading = false;
      });
  }

  selectOrganization(organization: Organization) {
    if (organization._id === this.userOrganizationId) return;

    this.organizationStore.switchActiveOrganization(organization).then(() => {
      this.userOrganizationId = organization._id;
      this.userOrganizationName = organization.name;
      this.preferredWorkspaceNotFound = false;
      this.getWorkspaces();
    });
  }

  editOrganization() {
    if (!this.userOrganizationId) return;

    this.router.navigate(['/settings'], {
      queryParams: {
        section: 'admin-organizations',
        organizationId: this.userOrganizationId,
      },
    });
  }

  refreshOrganization() {
    this.loading = true;
    this.noOrganizationAssigned = false;
    this.errorMessage = null;
    this.preferredWorkspaceNotFound = false;
    this.loadOrganization();
  }

  getWorkspaces() {
    this.workspaces = [];
    this.errorMessage = null;
    this.loading = true;
    if (this.route.snapshot.queryParams['jumpToDefaultWorkspace'] === 'false')
      this.jumpToDefaultWorkspace = false;

    if (!this.userOrganizationId) return;

    // Get user info to check for preferred workspace
    this.authService.getUserInfo().then(userInfo => {
      // Store the preferred workspace ID to display in template
      this.userPreferredWorkspaceId = userInfo?.preferred_workspace || null;
      this.apiService.getWorkspaces(this.userOrganizationId!).subscribe({
        next: (workspaces: Workspace[]) => {
          // Check if user has a preferred workspace and should jump to it
          if (userInfo?.preferred_workspace && this.jumpToDefaultWorkspace) {
            // Check if the preferred workspace exists in the list
            const preferredWs = workspaces.find(ws => ws._id === userInfo.preferred_workspace);
            if (preferredWs) {
              // Redirect to the preferred workspace
              this.router.navigate(['/workspaces', userInfo.preferred_workspace]);
            } else {
              // Preferred workspace not found in organization
              this.preferredWorkspaceNotFound = true;
              this.workspaces = workspaces;
              this.loading = false;
            }
          } else {
            // Show the workspaces list
            this.workspaces = workspaces;
            this.loading = false;
          }
        },
        error: error => {
          console.error('Error fetching workspaces:', error);
          this.errorMessage =
            error?.error?.detail || this.translate.instant('workspaces.loadError');
          this.loading = false;
        },
      });
    });
  }
}
