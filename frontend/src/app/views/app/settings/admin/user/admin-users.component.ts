import { Component, OnInit, inject } from '@angular/core';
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
import { TranslateService } from '@ngx-translate/core';
import { AdminService, Organization } from '../../../../../services/admin.service';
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
      <div *ngIf="loadingUsers" class="loading">
        <mat-spinner diameter="40"></mat-spinner>
        <p>Loading users...</p>
      </div>

      <mat-card *ngIf="!loadingUsers" appearance="outlined">
        <mat-card-content>
          <div class="table-container">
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

          <div *ngIf="!loadingUsers && users.length === 0" class="no-data">No user found</div>
        </mat-card-content>
      </mat-card>
    </div>
  `,
  styles: [
    `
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

        .no-data {
          text-align: center;
          padding: 40px;
          color: var(--mat-sys-on-surface-variant);
          font-style: italic;
        }

        .table-container {
          overflow-x: auto;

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
export class AdminUsersComponent implements OnInit {
  private adminService = inject(AdminService);
  private snackBar = inject(MatSnackBar);
  private fb = inject(FormBuilder);
  private translate = inject(TranslateService);
  readonly dialog = inject(MatDialog);

  users: UserProfile[] = [];
  organizations: Organization[] = [];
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
    this.loadUsers();
    this.loadOrganizations();
  }

  loadUsers() {
    this.loadingUsers = true;
    this.adminService.getAllUsers().subscribe({
      next: (users: UserProfile[]) => {
        this.users = users;
        this.loadingUsers = false;
      },
      error: (error: any) => {
        console.error('Error loading users', error);
        this.loadingUsers = false;
      },
    });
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
        // Update user in list
        const userIndex = this.users.findIndex(u => u.id === user.id);
        if (userIndex >= 0) {
          this.users[userIndex] = updatedUser;
        }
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
    if (confirm(this.translate.instant('adminUsers.deleteConfirm'))) {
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
}
