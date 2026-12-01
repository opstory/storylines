import { OnDestroy, OnInit, Component, inject } from '@angular/core';
import { ApiService, ApiKey, ApiKeyCreation, ApiKeyLevel } from '../../../services/api.service';
import { OrganizationStoreService } from '../../../services/organization-store.service';
import { AuthService } from '../../../services/auth.service';
import { NotificationService } from '../../../services/notification.service';
import { WorkspacePanelsService } from '../../../services/resizable-panels.service';
import { CardHoverService } from '../../../services/card-hover.service';
import { AdminService } from '../../../services/admin.service';
import { ActivatedRoute } from '@angular/router';
import { UserInfo } from '../../../models/user';
import { NotificationSettings } from '../../../models/notification';
import { Organization, Workspace } from '../../../models/organizations';
import { CommonModule } from '@angular/common';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NgxJdenticonModule } from 'ngx-jdenticon';
import { MatExpansionModule } from '@angular/material/expansion';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import {
  SidebarNavigationComponent,
  SidebarSection,
} from '../../../shared/components/sidebar-navigation/sidebar-navigation.component';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { AdminUsersComponent } from './admin/user/admin-users.component';
import { AdminOrganizationsComponent } from './admin/organization/admin-organizations.component';
import { AdminDataComponent } from './admin/data/admin-data.component';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppLanguage, LanguageService } from '../../../services/language.service';
import { Subscription } from 'rxjs';
import { EDITION } from '@edition';
import { environment } from '../../../../environments/environment';
import { AdminSection } from '../../../edition/edition.model';

@Component({
  selector: 'app-settings',
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss'],
  imports: [
    SharedMaterialModule,
    CommonModule,
    NgxJdenticonModule,
    SidebarNavigationComponent,
    MatExpansionModule,
    ReactiveFormsModule,
    AdminUsersComponent,
    AdminOrganizationsComponent,
    AdminDataComponent,
  ],
})
export class SettingsComponent implements OnInit, OnDestroy {
  // Page navigation
  selectedSection: string = 'profile';
  sections: SidebarSection[] = [];
  // Administration pages the edition adds, at /settings?section=admin-<id>
  readonly editionAdminSections: AdminSection[] = EDITION.adminSections ?? [];
  readonly availableLanguages: AppLanguage[] = ['en', 'fr'];
  selectedLanguage: AppLanguage = 'en';
  canEditProfile: boolean;

  // Profile
  userInfo: UserInfo | null = null;

  // API Keys
  apiKeys: ApiKey[] | null = null;
  newApiKeyName: string = '';
  readonly dialog = inject(MatDialog);
  readonly snackBar = inject(MatSnackBar);
  isLoadingKeys: boolean = false;
  isCreatingKey: boolean = false;
  isDeletingKey: string | null = null;

  // MCP server, used by AI assistants with an API key (shown with the API keys)
  readonly mcpUrl = new URL(`${environment.apiBaseUrl}/mcp`, window.location.origin).toString();

  // Notifications
  notificationSettings: NotificationSettings = {
    enabled: false,
  };
  notificationPermissionStatus: NotificationPermission = 'default';
  snoozeDuration: number = 5;

  // Workspaces
  workspaces: Workspace[] = [];
  isLoadingWorkspaces: boolean = false;
  preferredWorkspaceId: string | null = null;
  highlightLinkedCards = false;
  userOrganizationId: string | null = null;

  // For checking self-admin removal (may be used in templates)
  currentUserId: string | null = null;

  // Admin form properties
  organizationForm: FormGroup;
  userForm: FormGroup;

  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly translate = inject(TranslateService);
  private readonly languageService = inject(LanguageService);
  private readonly cardHoverService = inject(CardHoverService);
  private languageSubscription?: Subscription;

  constructor(
    private apiService: ApiService,
    private authService: AuthService,
    private notificationService: NotificationService,
    private panelsService: WorkspacePanelsService,
    private organizationStore: OrganizationStoreService,
    private adminService: AdminService,
    private fb: FormBuilder,
    private router: Router
  ) {
    this.canEditProfile = this.authService.isAuthEnabled();
    this.selectedLanguage = this.languageService.getCurrentLanguage();
    this.updateSections();

    this.authService.getUserInfo().then(info => {
      this.userInfo = info;
      this.snoozeDuration = this.notificationService.snoozeDuration;
      this.preferredWorkspaceId = info?.preferred_workspace || null;
      this.highlightLinkedCards = !!info?.highlight_linked_cards;
    });

    this.notificationSettings = this.notificationService.getSettings();
    this.notificationPermissionStatus = this.notificationService.getNotificationPermission();

    // Initialize admin forms
    this.organizationForm = this.fb.group({
      name: ['', Validators.required],
    });
    this.userForm = this.fb.group({
      user_id: ['', Validators.required],
    });
  }

  async ngOnInit() {
    this.languageSubscription = this.languageService.currentLanguage$.subscribe(language => {
      this.selectedLanguage = language;
      this.updateSections();
    });

    // Keep the selected section in sync with the `section` query parameter,
    // so refreshing/sharing a link and using the browser back/forward
    // buttons all land on the right panel.
    this.activatedRoute.queryParams.subscribe(params => {
      this.selectedSection = params['section'] || 'profile';
    });

    this.loadApiKeys();
    this.loadWorkspaces();

    // Get current user info to check for self-admin removal
    try {
      const userInfo = await this.authService.getUserInfo();
      this.currentUserId = userInfo?.username || null;
    } catch (error) {
      console.error('Error getting current user info:', error);
    }
  }

  ngOnDestroy(): void {
    this.languageSubscription?.unsubscribe();
  }

  async changeLanguage(language: AppLanguage): Promise<void> {
    await this.languageService.setLanguage(language);
    this.openTranslatedSnackBar('settings.profile.languageUpdated');
  }

  getApiKeyLevelLabel(level: ApiKeyLevel): string {
    return this.translate.instant(`settings.apiKeys.levels.${level}`);
  }

  getApiKeyScopeLabel(key: ApiKey): string {
    if (key.level === 'admin') {
      return this.translate.instant('settings.apiKeys.scopeAdministration');
    }
    if (key.level === 'user') {
      return this.translate.instant('settings.apiKeys.scopeAllOrganizations');
    }
    if (key.level === 'workspace') {
      return `${key.organization_name} / ${key.workspace_name}`;
    }
    return key.organization_name || '';
  }

  selectSection(sectionId: string): void {
    this.router.navigate([], {
      relativeTo: this.activatedRoute,
      queryParams: { section: sectionId },
      queryParamsHandling: 'merge',
    });
  }

  // The edition's administration page shown, if the selected section is one
  editionAdminSection(sectionId: string): AdminSection | null {
    return this.editionAdminSections.find(section => `admin-${section.id}` === sectionId) ?? null;
  }

  private updateSections(): void {
    this.sections = [
      {
        title: this.translate.instant('settings.nav.settings'),
        icon: 'settings',
        links: [
          { id: 'profile', label: this.translate.instant('settings.nav.profile'), icon: 'person' },
          {
            id: 'api-keys',
            label: this.translate.instant('settings.nav.apiKeys'),
            icon: 'vpn_key',
          },
          {
            id: 'notifications',
            label: this.translate.instant('settings.nav.notifications'),
            icon: 'notifications',
          },
          {
            id: 'workspaces',
            label: this.translate.instant('settings.nav.workspaces'),
            icon: 'workspaces',
          },
        ],
      },
      {
        title: this.translate.instant('settings.nav.administration'),
        icon: 'admin_panel_settings',
        isAdmin: true,
        links: [
          {
            id: 'admin-users',
            label: this.translate.instant('settings.nav.users'),
            icon: 'people',
          },
          {
            id: 'admin-organizations',
            label: this.translate.instant('settings.nav.organizations'),
            icon: 'business',
          },
          { id: 'admin-data', label: this.translate.instant('settings.nav.data'), icon: 'storage' },
          ...this.editionAdminSections.map(section => ({
            id: `admin-${section.id}`,
            label: this.translate.instant(section.labelKey),
            icon: section.icon,
          })),
        ],
      },
    ];
  }

  private openTranslatedSnackBar(key: string, params?: Record<string, string>): void {
    this.snackBar.open(
      this.translate.instant(key, params),
      this.translate.instant('common.close'),
      {
        duration: 3000,
      }
    );
  }

  loadApiKeys(): void {
    this.isLoadingKeys = true;
    this.apiService.getApiKeys().subscribe({
      next: keys => {
        this.apiKeys = keys;
        this.isLoadingKeys = false;
      },
      error: error => {
        console.error('Error loading API keys:', error);
        this.isLoadingKeys = false;
        this.openTranslatedSnackBar('settings.apiKeys.loadError');
      },
    });
  }

  loadWorkspaces(): void {
    this.isLoadingWorkspaces = true;
    this.organizationStore.getUserOrganizationId().then(orgId => {
      this.userOrganizationId = orgId;
      if (!orgId) {
        this.isLoadingWorkspaces = false;
        return;
      }

      this.apiService.getWorkspaces(orgId).subscribe({
        next: (workspaces: Workspace[]) => {
          this.workspaces = workspaces;
          this.isLoadingWorkspaces = false;
        },
        error: error => {
          console.error('Error loading workspaces:', error);
          this.isLoadingWorkspaces = false;
        },
      });
    });
  }

  updatePreferredWorkspace(workspaceId: string | null): void {
    this.apiService.setPreferredWorkspace(workspaceId).subscribe({
      next: () => {
        this.preferredWorkspaceId = workspaceId;
        if (this.userInfo) {
          this.userInfo.preferred_workspace = workspaceId;
        }
        const workspaceName =
          workspaceId && this.workspaces
            ? this.workspaces.find(w => w._id === workspaceId)?.name
            : null;
        const messageKey = workspaceName
          ? 'settings.workspaces.updateSuccess'
          : 'settings.workspaces.clearedSuccess';
        this.openTranslatedSnackBar(messageKey, workspaceName ? { workspaceName } : undefined);
      },
      error: error => {
        console.error('Error updating preferred workspace:', error);
        this.openTranslatedSnackBar('settings.workspaces.updateError');
      },
    });
  }

  updateHighlightLinkedCards(enabled: boolean): void {
    // Applied right away, and rolled back if the backend rejects it
    this.highlightLinkedCards = enabled;
    this.cardHoverService.setHoverEnabled(enabled);

    this.apiService.updateUserPreferences({ highlight_linked_cards: enabled }).subscribe({
      next: () => {
        if (this.userInfo) this.userInfo.highlight_linked_cards = enabled;
      },
      error: error => {
        console.error('Error updating highlight linked cards:', error);
        this.highlightLinkedCards = !enabled;
        this.cardHoverService.setHoverEnabled(!enabled);
        this.openTranslatedSnackBar('settings.workspaces.highlightLinkedCardsError');
      },
    });
  }

  async copyMcpText(text: string): Promise<void> {
    const success = await copyTextToClipboard(text);
    this.snackBar.open(
      this.translate.instant(success ? 'settings.mcp.copied' : 'common.copyError'),
      this.translate.instant('common.close'),
      { duration: success ? 2000 : 3000 }
    );
  }

  openAddKeyModal(): void {
    const dialogRef = this.dialog.open(NewApiKeyDialog, {
      data: { title: this.translate.instant('settings.apiKeys.newKeyDialog.title') },
      width: '600px',
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        result.title = result.title.trim();
        this.addApiKey(result);
      }
    });
  }

  addApiKey(data: ApiKeyCreation): void {
    this.isCreatingKey = true;
    this.apiService.postApiKey(data).subscribe({
      next: api_key => {
        this.newApiKeyName = '';

        // Open the dialog to display the API key
        this.dialog.open(DisplayKeyDialog, {
          data: api_key,
          width: '600px',
        });
        this.loadApiKeys();
      },
      error: error => {
        console.error('Error creating API key:', error);
        this.openTranslatedSnackBar('settings.apiKeys.createError');
        this.isCreatingKey = false;
      },
      complete: () => {
        this.isCreatingKey = false;
      },
    });
  }

  deleteKey(key: ApiKey): void {
    this.isDeletingKey = key.id;
    this.apiService.deleteApiKey(key.id).subscribe({
      next: () => {
        if (this.apiKeys === null) return;
        this.apiKeys = this.apiKeys.filter(k => k.id !== key.id);
        this.isDeletingKey = null;

        // Display success message
        this.openTranslatedSnackBar('settings.apiKeys.deleteSuccess');
      },
      error: error => {
        console.error('Error deleting API key:', error);
        this.isDeletingKey = null;
        this.openTranslatedSnackBar('settings.apiKeys.deleteError');
      },
    });
  }

  // Notification methods
  async toggleNotifications(): Promise<void> {
    if (!this.notificationSettings.enabled) {
      // Turning on notifications - request permission
      const hasPermission = await this.notificationService.requestNotificationPermission();
      if (!hasPermission) {
        this.openTranslatedSnackBar('settings.notifications.permissionDenied');
        return;
      }
      this.notificationPermissionStatus = this.notificationService.getNotificationPermission();
    }

    this.notificationSettings.enabled = !this.notificationSettings.enabled;
    this.notificationService.updateSettings(this.notificationSettings);

    const message = this.notificationSettings.enabled
      ? 'settings.notifications.enabledMessage'
      : 'settings.notifications.disabledMessage';

    this.openTranslatedSnackBar(message);
  }

  async requestNotificationPermission(): Promise<void> {
    const hasPermission = await this.notificationService.requestNotificationPermission();
    this.notificationPermissionStatus = this.notificationService.getNotificationPermission();

    if (hasPermission) this.openTranslatedSnackBar('settings.notifications.permissionGranted');
    else this.openTranslatedSnackBar('settings.notifications.permissionRejected');
  }

  updateSnoozeDuration(): void {
    if (this.snoozeDuration < 1 || this.snoozeDuration > 180) {
      this.openTranslatedSnackBar('settings.notifications.snoozeRangeError');
      return;
    }

    // Update in service
    this.notificationService.setSnoozeDuration(this.snoozeDuration);

    // Update in backend
    this.apiService.updateUserPreferences({ snooze_duration: this.snoozeDuration }).subscribe({
      next: () => {
        this.openTranslatedSnackBar('settings.notifications.snoozeUpdateSuccess');
      },
      error: error => {
        console.error('Error updating snooze duration:', error);
        this.openTranslatedSnackBar('settings.notifications.updateError');
      },
    });
  }

  editProfile(): void {
    this.authService.openProfile();
  }

  resetLayout(): void {
    this.panelsService.resetToDefaults();
    this.openTranslatedSnackBar('settings.workspaces.resetLayoutSuccess');
  }
}

@Component({
  selector: 'new-key-dialog',
  templateUrl: 'new-key-dialog.html',
  imports: [
    CommonModule,
    SharedMaterialModule,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose,
  ],
})
export class NewApiKeyDialog {
  readonly dialogRef = inject(MatDialogRef<NewApiKeyDialog>);
  readonly data = inject<{ title: string }>(MAT_DIALOG_DATA);
  title: string = '';

  level: ApiKeyLevel | null = null;
  organizationId: string | null = null;
  workspaceId: string | null = null;
  organizations: Organization[] = [];
  workspaces: Workspace[] = [];
  isLoadingWorkspaces = false;
  isAdmin = false;

  constructor(
    private organizationStore: OrganizationStoreService,
    private apiService: ApiService,
    private authService: AuthService
  ) {}

  async ngOnInit() {
    this.organizations = await this.organizationStore.getUserOrganizations();
    // Only admins may create admin-level keys
    const userInfo = await this.authService.getUserInfo();
    this.isAdmin = userInfo?.is_admin || false;
  }

  onNoClick(): void {
    this.dialogRef.close();
  }

  onLevelChange(): void {
    this.organizationId = null;
    this.workspaceId = null;
    this.workspaces = [];
  }

  onOrganizationChange(): void {
    this.workspaceId = null;
    this.workspaces = [];
    if (this.level !== 'workspace' || !this.organizationId) return;

    this.isLoadingWorkspaces = true;
    this.apiService.getWorkspaces(this.organizationId).subscribe({
      next: workspaces => {
        this.workspaces = workspaces;
        this.isLoadingWorkspaces = false;
      },
      error: () => {
        this.isLoadingWorkspaces = false;
      },
    });
  }

  buildResult(): ApiKeyCreation {
    return {
      title: this.title.trim(),
      level: this.level as ApiKeyLevel,
      organization_id: this.level === 'user' || this.level === 'admin' ? null : this.organizationId,
      workspace_id: this.level === 'workspace' ? this.workspaceId : null,
    };
  }

  isKeyValid(): boolean {
    if (this.title.trim().length === 0 || this.level === null) return false;
    if (this.level === 'organization') return this.organizationId !== null;
    if (this.level === 'workspace')
      return this.organizationId !== null && this.workspaceId !== null;
    return true;
  }
}

import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { copyTextToClipboard } from '../../../utils/clipboard';

@Component({
  selector: 'display-key-dialog',
  template: `
    <h2 mat-dialog-title>{{ 'settings.apiKeys.displayDialog.title' | translate }}</h2>
    <mat-dialog-content>
      <p>{{ 'settings.apiKeys.displayDialog.description' | translate }}</p>
      <mat-form-field appearance="fill" class="full-width">
        <input matInput [value]="apiKey" readonly />
        <button
          mat-icon-button
          matSuffix
          (click)="copyKey()"
          [matTooltip]="'settings.apiKeys.displayDialog.tooltip' | translate"
        >
          <mat-icon>content_copy</mat-icon>
        </button>
      </mat-form-field>
      <p>
        <strong>{{ 'settings.apiKeys.displayDialog.noteLabel' | translate }}</strong>
        {{ 'settings.apiKeys.displayDialog.note' | translate }}
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.close' | translate }}</button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .full-width {
        width: 100%;
      }
    `,
  ],
  imports: [
    CommonModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose,
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
  ],
})
export class DisplayKeyDialog {
  readonly apiKey = inject<string>(MAT_DIALOG_DATA);
  readonly snackBar = inject(MatSnackBar);
  readonly translate = inject(TranslateService);

  async copyKey() {
    const success = await copyTextToClipboard(this.apiKey);
    if (success) {
      this.snackBar.open(
        this.translate.instant('settings.apiKeys.displayDialog.copied'),
        this.translate.instant('common.close'),
        {
          duration: 2000,
        }
      );
    } else {
      this.snackBar.open(
        this.translate.instant('common.copyError'),
        this.translate.instant('common.close'),
        {
          duration: 3000,
        }
      );
    }
  }
}
