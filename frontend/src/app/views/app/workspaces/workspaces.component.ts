import {
  AfterViewInit,
  Component,
  EnvironmentInjector,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  runInInjectionContext,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  ButtonComponent,
  DatepickerComponent,
  DropdownDirective,
  DropdownItemConfig,
  DropdownMenuComponent,
  DropdownMenuHeaderDirective,
  DropdownTriggerDirective,
  IconButtonComponent,
  IconComponent,
  ModalDirective,
  SearchbarComponent,
  SelectComponent,
  TagComponent,
  TextInputComponent,
} from '@design-system-rte/angular';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription, firstValueFrom, forkJoin } from 'rxjs';
import { ApiService } from '../../../services/api.service';
import { AdminService } from '../../../services/admin.service';
import { AuthService } from '../../../services/auth.service';
import { OrganizationStoreService } from '../../../services/organization-store.service';
import { ModalStackService } from '../../../services/modal-stack.service';
import { Organization, Workspace } from '../../../models/organizations';
import { UserInfo } from '../../../models/user';
import { ErrorMessageComponent } from '../../../components/error-message/error-message.component';
import { SplitButtonComponent } from '../../../components/split-button/split-button.component';
import { UserNamePipe } from '../../../shared/user-name.pipe';
import { WorkspaceAction } from '../../../edition/edition.model';
import { EDITION } from '@edition';

type WorkspaceSort = 'lastModified' | 'lastVisited' | 'nameAsc' | 'nameDesc';

const SORTS: { id: WorkspaceSort; labelKey: string }[] = [
  { id: 'lastModified', labelKey: 'workspaces.sortLastModified' },
  { id: 'lastVisited', labelKey: 'workspaces.sortLastVisited' },
  { id: 'nameAsc', labelKey: 'workspaces.sortNameAsc' },
  { id: 'nameDesc', labelKey: 'workspaces.sortNameDesc' },
];
const SORT_STORAGE_KEY = 'storylines.workspaces.sort';
const ALL_ORGANIZATIONS = 'all';

interface LastModified {
  at: string | null;
  by: string | null;
}

interface OrganizationGroup {
  organization: Organization;
  workspaces: Workspace[];
}

// An organization as displayed, with only its workspaces that pass the filters
interface OrganizationView extends OrganizationGroup {
  lastModified: LastModified;
}

@Component({
  selector: 'app-workspaces',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatProgressSpinnerModule,
    MatTooltipModule,
    TranslateModule,
    ButtonComponent,
    DatepickerComponent,
    DropdownDirective,
    DropdownMenuComponent,
    DropdownMenuHeaderDirective,
    DropdownTriggerDirective,
    IconButtonComponent,
    IconComponent,
    ModalDirective,
    SearchbarComponent,
    SelectComponent,
    TagComponent,
    TextInputComponent,
    ErrorMessageComponent,
    SplitButtonComponent,
    UserNamePipe,
  ],
  templateUrl: './workspaces.component.html',
  styleUrl: './workspaces.component.scss',
})
export class WorkspacesComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('createWorkspaceModal') createWorkspaceModal!: ModalDirective;
  @ViewChild('editOrganizationModal') editOrganizationModal!: ModalDirective;

  groups: OrganizationGroup[] = [];
  visibleGroups: OrganizationView[] = [];
  preferredWorkspaceId: string | null = null;
  errorMessage: string | null = null;
  noOrganizationAssigned = false;
  preferredWorkspaceNotFound = false;
  loading = true;
  isAdmin = false;

  // Sort and filters
  sort: WorkspaceSort = 'lastModified';
  sortMenuItems: DropdownItemConfig[] = [];
  organizationFilter = ALL_ORGANIZATIONS;
  organizationOptions: { value: string; label: string }[] = [];
  modifiedSince: Date | null = null;
  searchTerm = '';
  private expandedOrganizationIds = new Set<string>();

  workspaceActions = EDITION.workspaceActions;
  setDefaultMenuItems: DropdownItemConfig[] = [];
  unsetDefaultMenuItems: DropdownItemConfig[] = [];

  // Admin dialogs
  dialogOrganization: Organization | null = null;
  dialogOrganizationOptions: { value: string; label: string }[] = [];
  newWorkspaceName = '';
  organizationName = '';
  saving = false;
  private modalDisposers = new Map<ModalDirective, () => void>();

  private userInfo: UserInfo | null = null;
  private subscriptions: Subscription[] = [];
  private readonly modalStackService = inject(ModalStackService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly editionMenuItems = EDITION.workspaceMenuItems ?? [];

  constructor(
    private apiService: ApiService,
    private adminService: AdminService,
    private organizationStore: OrganizationStoreService,
    private authService: AuthService,
    private router: Router,
    private route: ActivatedRoute,
    private snackBar: MatSnackBar,
    private translate: TranslateService
  ) {}

  ngOnInit() {
    this.sort = this.readStoredSort();
    this.buildMenus();
    this.subscriptions.push(
      this.translate.onLangChange.subscribe(() => {
        this.buildMenus();
        this.buildOrganizationOptions();
      })
    );
    this.loadWorkspaces();
  }

  ngAfterViewInit() {
    // The DS modal has no output for the closes it triggers itself (close icon, backdrop,
    // Escape), so close() is wrapped to stop pausing keyboard shortcuts on every close
    for (const modal of [this.createWorkspaceModal, this.editOrganizationModal]) {
      const close = modal.close.bind(modal);
      modal.close = () => {
        close();
        this.modalDisposers.get(modal)?.();
        this.modalDisposers.delete(modal);
      };
    }
  }

  ngOnDestroy() {
    this.subscriptions.forEach(sub => sub.unsubscribe());
    this.modalDisposers.forEach(dispose => dispose());
  }

  async loadWorkspaces() {
    this.loading = true;
    this.errorMessage = null;
    this.noOrganizationAssigned = false;
    this.preferredWorkspaceNotFound = false;

    try {
      const [userInfo, organizations, activeOrganizationId] = await Promise.all([
        this.authService.getUserInfo(),
        this.organizationStore.getUserOrganizations(),
        this.organizationStore.getUserOrganizationId(),
      ]);
      this.userInfo = userInfo;
      this.isAdmin = userInfo?.is_admin || false;
      this.preferredWorkspaceId = userInfo?.preferred_workspace || null;

      if (organizations.length === 0) {
        this.groups = [];
        this.noOrganizationAssigned = true;
        return;
      }

      const workspaceLists = await firstValueFrom(
        forkJoin(organizations.map(organization => this.apiService.getWorkspaces(organization._id)))
      );
      this.groups = organizations.map((organization, index) => ({
        organization,
        workspaces: workspaceLists[index],
      }));

      const preferredExists = this.groups.some(group =>
        group.workspaces.some(workspace => workspace._id === this.preferredWorkspaceId)
      );
      const jumpToDefault = this.route.snapshot.queryParams['jumpToDefaultWorkspace'] !== 'false';
      if (this.preferredWorkspaceId && preferredExists && jumpToDefault) {
        this.router.navigate(['/workspaces', this.preferredWorkspaceId]);
        return;
      }
      this.preferredWorkspaceNotFound = !!this.preferredWorkspaceId && !preferredExists;

      // Only the active organization starts unfolded
      if (this.expandedOrganizationIds.size === 0)
        this.expandedOrganizationIds.add(activeOrganizationId || organizations[0]._id);

      this.buildOrganizationOptions();
      this.refreshView();
    } catch (error: any) {
      console.error('Error loading workspaces:', error);
      this.errorMessage = error?.error?.detail || this.translate.instant('workspaces.loadError');
    } finally {
      this.loading = false;
    }
  }

  // Sort and filters

  private buildMenus() {
    this.sortMenuItems = SORTS.map(sort => ({
      id: sort.id,
      label: this.translate.instant(sort.labelKey),
      selected: sort.id === this.sort,
      ...(sort.id === this.sort ? { leftIcon: 'check' } : { hasIndent: true }),
    }));
    // Menu items provided by the edition (see src/app/edition), after the core ones
    const editionItems: DropdownItemConfig[] = this.editionMenuItems.map(item => ({
      id: `edition:${item.id}`,
      label: this.translate.instant(item.labelKey),
      ...(item.icon ? { leftIcon: item.icon } : {}),
    }));
    this.setDefaultMenuItems = [
      {
        id: 'setDefault',
        label: this.translate.instant('workspaces.setDefault'),
        leftIcon: 'star',
      },
      ...editionItems,
    ];
    this.unsetDefaultMenuItems = [
      {
        id: 'unsetDefault',
        label: this.translate.instant('workspaces.unsetDefault'),
        leftIcon: 'star',
      },
      ...editionItems,
    ];
  }

  private buildOrganizationOptions() {
    this.organizationOptions = [
      { value: ALL_ORGANIZATIONS, label: this.translate.instant('workspaces.allOrganizations') },
      ...this.groups.map(group => ({
        value: group.organization._id,
        label: group.organization.name,
      })),
    ];
  }

  onSortMenuEvent(event: any) {
    const sort = SORTS.find(option => option.id === (event?.id || event?.item?.id));
    if (!sort) return;
    this.sort = sort.id;
    try {
      localStorage.setItem(SORT_STORAGE_KEY, sort.id);
    } catch {
      // Storage unavailable: the sort just isn't remembered
    }
    this.buildMenus();
    this.refreshView();
  }

  private readStoredSort(): WorkspaceSort {
    try {
      const stored = localStorage.getItem(SORT_STORAGE_KEY);
      if (SORTS.some(sort => sort.id === stored)) return stored as WorkspaceSort;
    } catch {
      // Storage unavailable: fall back to the default sort
    }
    return 'lastModified';
  }

  onOrganizationFilterChange(value: string | string[]) {
    this.organizationFilter = (Array.isArray(value) ? value[0] : value) || ALL_ORGANIZATIONS;
    this.refreshView();
  }

  onModifiedSinceChange(date: Date | null) {
    this.modifiedSince = date;
    this.refreshView();
  }

  onSearchChange(term: string) {
    this.searchTerm = term;
    this.refreshView();
  }

  isExpanded(organizationId: string): boolean {
    // A search or an organization filter shows its matches even in organizations folded away
    return (
      !!this.searchTerm.trim() ||
      this.organizationFilter !== ALL_ORGANIZATIONS ||
      this.expandedOrganizationIds.has(organizationId)
    );
  }

  toggleOrganization(organizationId: string) {
    if (this.expandedOrganizationIds.has(organizationId))
      this.expandedOrganizationIds.delete(organizationId);
    else this.expandedOrganizationIds.add(organizationId);
  }

  private refreshView() {
    const term = normalize(this.searchTerm.trim());
    const since = this.modifiedSince ? startOfDay(this.modifiedSince).getTime() : null;

    this.visibleGroups = this.groups
      .filter(
        group =>
          this.organizationFilter === ALL_ORGANIZATIONS ||
          group.organization._id === this.organizationFilter
      )
      .map(group => {
        // An organization matching the search shows all its workspaces
        const organizationMatches = !!term && normalize(group.organization.name).includes(term);
        const workspaces = group.workspaces
          .filter(
            workspace => !term || organizationMatches || normalize(workspace.name).includes(term)
          )
          .filter(workspace => since === null || timestamp(workspace.last_modified_at) >= since)
          .sort((a, b) => this.compareWorkspaces(a, b));
        return { ...group, workspaces, lastModified: latestModification(workspaces) };
      })
      .filter(view => view.workspaces.length > 0 || (!term && since === null))
      .sort((a, b) => this.compareOrganizations(a, b));
  }

  private compareWorkspaces(a: Workspace, b: Workspace): number {
    switch (this.sort) {
      case 'lastModified':
        return timestamp(b.last_modified_at) - timestamp(a.last_modified_at) || byName(a, b);
      case 'lastVisited':
        return timestamp(b.last_visited_at) - timestamp(a.last_visited_at) || byName(a, b);
      case 'nameDesc':
        return byName(b, a);
      default:
        return byName(a, b);
    }
  }

  // Organizations follow their most recent workspace for the date sorts
  private compareOrganizations(a: OrganizationView, b: OrganizationView): number {
    const byOrganizationName = a.organization.name.localeCompare(b.organization.name);
    const latest = (view: OrganizationView, field: 'last_modified_at' | 'last_visited_at') =>
      Math.max(-Infinity, ...view.workspaces.map(workspace => timestamp(workspace[field])));
    switch (this.sort) {
      case 'lastModified':
        return latest(b, 'last_modified_at') - latest(a, 'last_modified_at') || byOrganizationName;
      case 'lastVisited':
        return latest(b, 'last_visited_at') - latest(a, 'last_visited_at') || byOrganizationName;
      case 'nameDesc':
        return -byOrganizationName;
      default:
        return byOrganizationName;
    }
  }

  countLabel(key: string, count: number | undefined): string {
    const value = count ?? 0;
    return this.translate.instant(value === 1 ? `${key}One` : key, { count: value });
  }

  // Workspace actions

  openWorkspace(workspace: Workspace) {
    this.router.navigate(['/workspaces', workspace._id]);
  }

  onWorkspaceAction(workspace: Workspace, action: WorkspaceAction) {
    if (action.path) this.router.navigate(['/workspaces', workspace._id, action.path]);
    else if (action.unavailableUrl) window.open(action.unavailableUrl, '_blank', 'noopener');
  }

  onWorkspaceMenuItem(workspace: Workspace, itemId: string) {
    if (itemId === 'setDefault') this.setPreferredWorkspace(workspace);
    else if (itemId === 'unsetDefault') this.setPreferredWorkspace(null);
    else {
      const item = this.editionMenuItems.find(menuItem => `edition:${menuItem.id}` === itemId);
      if (item) runInInjectionContext(this.injector, () => item.run(workspace));
    }
  }

  private setPreferredWorkspace(workspace: Workspace | null) {
    // An empty id clears the preference (null leaves it unchanged server side)
    this.apiService.setPreferredWorkspace(workspace?._id ?? '').subscribe({
      next: () => {
        this.preferredWorkspaceId = workspace?._id ?? null;
        this.preferredWorkspaceNotFound = false;
        // Keep the cached user info in step, as the settings page does
        if (this.userInfo) this.userInfo.preferred_workspace = this.preferredWorkspaceId;
        this.snackBar.open(
          workspace
            ? this.translate.instant('workspaces.defaultSet', { workspace: workspace.name })
            : this.translate.instant('workspaces.defaultCleared'),
          this.translate.instant('common.close'),
          { duration: 3000 }
        );
      },
      error: error => {
        console.error('Error updating the default workspace:', error);
        this.showError('workspaces.defaultError');
      },
    });
  }

  // Admin dialogs

  openCreateWorkspace(organization: Organization) {
    this.dialogOrganization = organization;
    this.dialogOrganizationOptions = [{ value: organization._id, label: organization.name }];
    this.newWorkspaceName = '';
    this.openModal(this.createWorkspaceModal);
  }

  createWorkspace() {
    const name = this.newWorkspaceName.trim();
    const organization = this.dialogOrganization;
    if (!name || !organization || this.saving) return;

    this.saving = true;
    this.adminService.createWorkspace({ name, organization_id: organization._id }).subscribe({
      next: () => {
        this.saving = false;
        this.createWorkspaceModal.close();
        this.expandedOrganizationIds.add(organization._id);
        this.snackBar.open(
          this.translate.instant('workspaces.workspaceCreated', { workspace: name }),
          this.translate.instant('common.close'),
          { duration: 3000 }
        );
        this.reloadOrganization(organization);
      },
      error: error => {
        this.saving = false;
        console.error('Error creating workspace:', error);
        this.showError('workspaces.createError', error?.error?.detail);
      },
    });
  }

  openEditOrganization(organization: Organization) {
    this.dialogOrganization = organization;
    this.organizationName = organization.name;
    this.openModal(this.editOrganizationModal);
  }

  saveOrganization() {
    const name = this.organizationName.trim();
    const organization = this.dialogOrganization;
    if (!name || !organization || this.saving) return;
    if (name === organization.name) {
      this.editOrganizationModal.close();
      return;
    }

    this.saving = true;
    this.adminService.updateOrganization(organization._id, name).subscribe({
      next: () => {
        this.saving = false;
        this.editOrganizationModal.close();
        organization.name = name;
        this.buildOrganizationOptions();
        this.refreshView();
        this.snackBar.open(
          this.translate.instant('workspaces.organizationRenamed'),
          this.translate.instant('common.close'),
          { duration: 3000 }
        );
      },
      error: error => {
        this.saving = false;
        console.error('Error renaming organization:', error);
        this.showError('workspaces.renameError', error?.error?.detail);
      },
    });
  }

  private reloadOrganization(organization: Organization) {
    this.apiService.getWorkspaces(organization._id).subscribe({
      next: workspaces => {
        const group = this.groups.find(g => g.organization._id === organization._id);
        if (group) group.workspaces = workspaces;
        this.refreshView();
      },
      error: error => console.error('Error reloading workspaces:', error),
    });
  }

  private openModal(modal: ModalDirective) {
    modal.showModal();
    if (!this.modalDisposers.has(modal))
      this.modalDisposers.set(modal, this.modalStackService.registerCustomModal());
  }

  private showError(key: string, detail?: string) {
    this.snackBar.open(
      detail || this.translate.instant(key),
      this.translate.instant('common.close'),
      {
        duration: 5000,
        panelClass: ['error-snackbar'],
      }
    );
  }
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function timestamp(value: string | null | undefined): number {
  return value ? new Date(value).getTime() : -Infinity;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function byName(a: Workspace, b: Workspace): number {
  return a.name.localeCompare(b.name, undefined, { numeric: true });
}

function latestModification(workspaces: Workspace[]): LastModified {
  const latest = workspaces.reduce<Workspace | null>(
    (best, workspace) =>
      timestamp(workspace.last_modified_at) > timestamp(best?.last_modified_at) ? workspace : best,
    null
  );
  return { at: latest?.last_modified_at ?? null, by: latest?.last_modified_by ?? null };
}
