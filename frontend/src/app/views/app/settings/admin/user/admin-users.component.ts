import { AfterViewInit, Component, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NgxJdenticonModule } from 'ngx-jdenticon';
import { TranslateModule } from '@ngx-translate/core';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  of,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';
import {
  ButtonComponent,
  ModalDirective,
  PaginationComponent,
  SearchbarComponent,
} from '@design-system-rte/angular';
import { AdminService, Organization, UserPage } from '../../../../../services/admin.service';
import { ModalStackService } from '../../../../../services/modal-stack.service';
import { UserProfile } from '../../../../../models/user';
import { UserFormDialogComponent } from './user-form-dialog.component';

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [
    CommonModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
    MatProgressSpinnerModule,
    NgxJdenticonModule,
    MatTooltipModule,
    TranslateModule,
    ButtonComponent,
    ModalDirective,
    PaginationComponent,
    SearchbarComponent,
  ],
  template: `
    <div class="admin-users-section">
      <!-- User Form -->
      <h2 class="section-title">
        Users
        <button mat-raised-button color="primary" (click)="showCreateUserForm()">
          <mat-icon>add</mat-icon>
          New user
        </button>
      </h2>

      <!-- Users Table -->
      <mat-card appearance="outlined">
        <mat-card-content>
          <!-- Toolbar, part of the table: kept rendered while loading so typing isn't interrupted -->
          <div class="table-toolbar">
            <rte-searchbar
              id="admin-users-search"
              [label]="'adminUsers.searchLabel' | translate"
              [showResetButton]="true"
              [value]="searchTerm"
              (valueChange)="onSearchInput($event)"
              (clear)="onSearchInput('')"
            ></rte-searchbar>
          </div>

          <!-- Only on the first load; later page/search loads keep the current rows meanwhile -->
          <div *ngIf="loadingUsers && !hasLoaded" class="loading">
            <mat-spinner diameter="40"></mat-spinner>
            <p>Loading users...</p>
          </div>

          <div class="table-container" [class.refreshing]="loadingUsers && hasLoaded">
            <table mat-table [dataSource]="users" class="data-table" *ngIf="users.length > 0">
              <!-- Role-->
              <ng-container matColumnDef="role">
                <th mat-header-cell *matHeaderCellDef>Role</th>
                <td mat-cell *matCellDef="let user">
                  <mat-icon *ngIf="user.is_admin" class="admin-icon" title="Administrator">
                    admin_panel_settings
                  </mat-icon>
                  <mat-icon *ngIf="!user.is_admin" class="user-icon" title="User">person</mat-icon>
                </td>
              </ng-container>

              <!-- User ID-->
              <ng-container matColumnDef="user_id">
                <th mat-header-cell *matHeaderCellDef>Identifier</th>
                <td mat-cell *matCellDef="let user">
                  <div class="user-cell">
                    <svg
                      width="24"
                      height="24"
                      [data-jdenticon-value]="user.user_id"
                      class="user-avatar"
                    ></svg>
                    <span>{{ user.user_id }}</span>
                  </div>
                </td>
              </ng-container>

              <!-- Created At-->
              <ng-container matColumnDef="created_at">
                <th mat-header-cell *matHeaderCellDef>Created at</th>
                <td mat-cell *matCellDef="let user">
                  {{ user.created_at | date: "HH'h'mm - dd/MM/YYYY" }}
                </td>
              </ng-container>

              <!-- Last Connection-->
              <ng-container matColumnDef="last_connection">
                <th mat-header-cell *matHeaderCellDef>Last connection</th>
                <td mat-cell *matCellDef="let user">
                  {{
                    user.last_connection
                      ? (user.last_connection | date: "HH'h'mm - dd/MM/YYYY")
                      : '-'
                  }}
                </td>
              </ng-container>

              <!-- Admin action-->
              <ng-container matColumnDef="is_admin">
                <th mat-header-cell *matHeaderCellDef>Admin</th>
                <td mat-cell *matCellDef="let user">
                  <button
                    mat-icon-button
                    (click)="toggleAdminStatus(user)"
                    [title]="'Set ' + user.user_id + ' as administrator'"
                  >
                    <mat-icon *ngIf="user.is_admin">check_box</mat-icon>
                    <mat-icon *ngIf="!user.is_admin">check_box_outline_blank</mat-icon>
                  </button>
                </td>
              </ng-container>

              <!-- Organization Column -->
              <ng-container matColumnDef="organization_ids">
                <th mat-header-cell *matHeaderCellDef>Organizations</th>
                <td mat-cell *matCellDef="let user">
                  <mat-form-field appearance="outline" subscriptSizing="dynamic" class="org-select">
                    <mat-select
                      [value]="user.organization_ids || []"
                      multiple
                      (selectionChange)="updateUserOrganizations(user, $event)"
                    >
                      <mat-option *ngFor="let org of organizations" [value]="org._id">
                        {{ org.name }}
                      </mat-option>
                    </mat-select>
                  </mat-form-field>
                </td>
              </ng-container>

              <!-- Actions Column -->
              <ng-container matColumnDef="actions">
                <th mat-header-cell *matHeaderCellDef>Actions</th>
                <td mat-cell *matCellDef="let user">
                  <button
                    mat-icon-button
                    (click)="deleteUser(user)"
                    matTooltip="Delete"
                    color="warn"
                  >
                    <mat-icon>delete</mat-icon>
                  </button>
                </td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="userColumns; sticky: true"></tr>
              <tr mat-row *matRowDef="let row; columns: userColumns"></tr>
            </table>
          </div>

          <ng-container *ngIf="hasLoaded && !loadingUsers && users.length === 0">
            <div *ngIf="!searchTerm.trim()" class="no-data">No user found</div>
            <div *ngIf="searchTerm.trim()" class="no-data">
              {{ 'adminUsers.noMatch' | translate: { term: searchTerm.trim() } }}
            </div>
          </ng-container>

          <div class="table-footer" *ngIf="hasLoaded">
            <span class="displayed-count">
              {{ 'adminUsers.displayedCount' | translate: { shown: users.length, total: total } }}
            </span>
            <rte-pagination
              [activePage]="currentPage"
              [totalPages]="totalPages"
              [ariaLabel]="'adminUsers.paginationLabel' | translate"
              (pageChange)="onPageChange($event)"
            ></rte-pagination>
          </div>
        </mat-card-content>
      </mat-card>
    </div>

    <!-- Delete confirmation -->
    <div
      rteModal
      #deleteModal="rteModal"
      rteModalId="admin-user-delete-confirm"
      [rteModalTitle]="'adminUsers.deleteTitle' | translate"
      rteModalSize="xs"
    >
      <ng-template #customContent>
        <div class="confirm-delete-content">
          <p>{{ 'adminUsers.deleteMessage' | translate: { user: userToDelete?.user_id } }}</p>
          <p class="confirm-delete-warning">{{ 'adminUsers.deleteWarning' | translate }}</p>
        </div>
      </ng-template>

      <ng-template #primaryButton>
        <button rteButton rteButtonVariant="danger" (click)="confirmDeleteUser()">
          {{ 'common.delete' | translate }}
        </button>
      </ng-template>

      <ng-template #secondaryButton>
        <button rteButton rteButtonVariant="text" (click)="deleteModal.close()">
          {{ 'common.cancel' | translate }}
        </button>
      </ng-template>
    </div>
  `,
  styles: [
    `
      .confirm-delete-content {
        color: var(--content-primary);

        p {
          margin: 0;
        }

        .confirm-delete-warning {
          font-weight: 700;
        }
      }

      .admin-users-section {
        display: flex;
        flex-direction: column;
        gap: 24px;

        .section-title {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-weight: 500;
          margin: 0;
          margin-bottom: 16px;

          button {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-left: auto;
          }
        }

        .form-card {
          margin-bottom: 0;

          mat-card-header {
            margin-bottom: 16px;

            mat-card-title {
              font-size: 18px;
            }
          }

          form {
            display: flex;
            flex-direction: column;
            gap: 16px;

            mat-form-field {
              width: 100%;
            }
          }

          .form-actions {
            display: flex;
            gap: 12px;
            justify-content: flex-end;
          }
        }

        .loading {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 40px;
          color: var(--mat-sys-on-surface-variant);
          gap: 16px;

          p {
            margin: 0;
          }
        }

        .table-toolbar {
          display: flex;
          align-items: center;
          padding-bottom: 16px;
        }

        .table-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          padding-top: 16px;

          .displayed-count {
            color: var(--content-secondary);
            font-size: 0.9em;
          }
        }

        .no-data {
          text-align: center;
          padding: 40px;
          color: var(--mat-sys-on-surface-variant);
          font-style: italic;
        }

        .table-container {
          overflow-x: auto;
          transition: opacity 0.15s ease;

          &.refreshing {
            opacity: 0.5;
          }

          .data-table {
            width: 100%;

            th {
              background-color: var(--mat-sys-surface);
              border-bottom: 1px solid var(--mat-sys-outline-variant);
              font-weight: 600;
              position: sticky;
              top: 0;
              z-index: 10;
              padding: 12px 16px;
            }

            th:first-child {
              text-align: left;
            }

            td {
              padding: 12px 16px;
              border-bottom: 1px solid var(--mat-sys-outline-variant);
            }

            td:first-child {
              text-align: left;
            }

            .user-cell {
              display: flex;
              align-items: center;
              gap: 8px;

              .user-avatar {
                border-radius: 50%;
              }
            }

            .admin-icon {
              color: #4caf50;
            }

            .user-icon {
              color: #757575;
            }

            .org-select {
              width: 100%;

              ::ng-deep .mat-mdc-form-field {
                width: 100%;
              }
            }
          }
        }
      }
    `,
  ],
})
export class AdminUsersComponent implements OnInit, AfterViewInit, OnDestroy {
  private adminService = inject(AdminService);
  private modalStackService = inject(ModalStackService);
  private snackBar = inject(MatSnackBar);
  private fb = inject(FormBuilder);
  readonly dialog = inject(MatDialog);

  // The current page of users only: search & pagination are done server-side
  users: UserProfile[] = [];
  total = 0;
  organizations: Organization[] = [];

  readonly pageSize = 10;
  searchTerm = '';
  currentPage = 1;
  hasLoaded = false;

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.total / this.pageSize));
  }

  @ViewChild('deleteModal') deleteModal!: ModalDirective;
  userToDelete: UserProfile | null = null;
  private unregisterDeleteModal?: () => void;

  private readonly reload$ = new Subject<void>();
  private readonly searchInput$ = new Subject<string>();
  private readonly destroy$ = new Subject<void>();
  userColumns: string[] = [
    'role',
    'user_id',
    'created_at',
    'last_connection',
    'organization_ids',
    'is_admin',
    'actions',
  ];
  loadingUsers = false;

  constructor() {}

  ngOnInit() {
    // switchMap drops the response of a request superseded by a newer search or page
    this.reload$
      .pipe(
        tap(() => (this.loadingUsers = true)),
        switchMap(() =>
          this.adminService.getUsers(this.searchTerm, this.currentPage, this.pageSize).pipe(
            catchError(error => {
              console.error('Error loading users', error);
              return of(null);
            })
          )
        ),
        takeUntil(this.destroy$)
      )
      .subscribe((page: UserPage | null) => {
        this.loadingUsers = false;
        if (!page) return;

        // Past the last page, e.g. after deleting the only user on it: go to the new last page
        const lastPage = Math.max(1, Math.ceil(page.total / this.pageSize));
        if (this.currentPage > lastPage) {
          this.currentPage = lastPage;
          this.loadUsers();
          return;
        }

        this.users = page.users;
        this.total = page.total;
        this.hasLoaded = true;
      });

    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe(term => {
        this.searchTerm = term;
        this.currentPage = 1;
        this.loadUsers();
      });

    this.loadUsers();
    this.loadOrganizations();
  }

  ngAfterViewInit() {
    // The DS modal has no output for the closes it triggers itself (close icon, backdrop,
    // Escape), so its close() is wrapped to unregister the modal whatever the trigger
    const closeModal = this.deleteModal.close.bind(this.deleteModal);
    this.deleteModal.close = () => {
      closeModal();
      this.unregisterDeleteModal?.();
      this.unregisterDeleteModal = undefined;
    };
  }

  ngOnDestroy() {
    this.unregisterDeleteModal?.();
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadUsers() {
    this.reload$.next();
  }

  loadOrganizations() {
    this.adminService.getAllOrganizations().subscribe({
      next: (orgs: Organization[]) => {
        this.organizations = orgs;
      },
      error: (error: any) => {
        console.error('Error loading organizations', error);
      },
    });
  }

  onSearchInput(term: string) {
    this.searchInput$.next(term);
  }

  onPageChange(page: number) {
    this.currentPage = page;
    this.loadUsers();
  }

  showCreateUserForm() {
    const dialogRef = this.dialog.open(UserFormDialogComponent, {
      width: '400px',
      data: {},
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.createUser(result.user_id);
      }
    });
  }

  hideUserForm() {
    // No longer needed - dialog handles closing
  }

  createUser(userId: string) {
    this.adminService.createUser(userId).subscribe({
      next: () => {
        this.snackBar.open(`User "${userId}" created successfully`, 'Close', {
          duration: 3000,
        });
        this.loadUsers();
      },
      error: error => {
        console.error('Error creating user:', error);
        const errorMessage = error.error?.detail || 'Error creating the user';
        this.snackBar.open(errorMessage, 'Close', {
          duration: 3000,
        });
      },
    });
  }

  toggleAdminStatus(user: UserProfile) {
    this.updateUserAdminStatus(user, !user.is_admin);
  }

  private updateUserAdminStatus(user: UserProfile, newStatus: boolean) {
    this.adminService.updateUserAdminStatus(user.id, newStatus).subscribe({
      next: updatedUser => {
        user.is_admin = updatedUser.is_admin;
        this.snackBar.open(
          `Administrator status ${newStatus ? 'enabled' : 'disabled'} for ${user.user_id}`,
          'Close',
          { duration: 3000 }
        );
      },
      error: (error: any) => {
        console.error('Error updating admin status:', error);
        const errorMessage = error.error?.detail || error.message || 'Error updating the status';
        this.snackBar.open(errorMessage, 'Close', {
          duration: 3000,
        });
      },
    });
  }

  updateUserOrganizations(user: UserProfile, event: any): void {
    const organizationIds: string[] = event.value || [];

    this.adminService.updateUserOrganizations(user.id, organizationIds).subscribe({
      next: (updatedUser: UserProfile) => {
        const orgNames = organizationIds
          .map(id => this.organizations.find(org => org._id === id)?.name)
          .filter(Boolean)
          .join(', ');
        this.snackBar.open(
          `${user.user_id} assigned to: ${orgNames || 'no organization'}`,
          'Close',
          { duration: 3000 }
        );
        // Update user in list (a new array, so the table re-renders)
        this.users = this.users.map(u => (u.id === user.id ? updatedUser : u));
      },
      error: error => {
        console.error('Error during assignment', error);
        const errorMessage = error.error?.detail || 'Error assigning the organizations';
        this.snackBar.open(errorMessage, 'Close', {
          duration: 3000,
        });
      },
    });
  }

  deleteUser(user: UserProfile) {
    this.userToDelete = user;
    this.deleteModal.showModal();
    this.unregisterDeleteModal = this.modalStackService.registerCustomModal();
  }

  confirmDeleteUser() {
    const user = this.userToDelete;
    this.deleteModal.close();
    if (!user) return;

    this.adminService.deleteUser(user.id).subscribe({
      next: () => {
        this.snackBar.open('User deleted', 'Close', { duration: 3000 });
        this.loadUsers();
      },
      error: error => {
        console.error('Error during deletion', error);
        const errorMessage = error.error?.detail || 'Deletion failed';
        this.snackBar.open(errorMessage, 'Close', { duration: 3000 });
      },
    });
  }
}
