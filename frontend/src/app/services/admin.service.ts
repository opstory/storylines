import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { UserProfile, UpdateUserAdmin } from '../models/user';
import { environment } from '../../environments/environment';

// Add workspace-related interfaces
export interface WorkspaceAdmin {
  _id: string;
  name: string;
  organization_id: string;
  organization_name: string;
  nb_cards: number;
  nb_storylines: number;
  created_at?: string;
}

export interface WorkspaceCreation {
  name: string;
  organization_id: string;
}

export interface WorkspaceUpdate {
  name?: string;
  organization_id?: string;
}

export interface Organization {
  _id: string;
  name: string;
}

export interface UserPage {
  users: UserProfile[];
  // Number of users matching the search, across all pages
  total: number;
}

@Injectable({
  providedIn: 'root',
})
export class AdminService {
  private apiUrl = environment.apiBaseUrl;

  constructor(private http: HttpClient) {}

  // User management methods
  // One page of users sorted by identifier, optionally filtered on it (1-based page)
  getUsers(search: string, page: number, pageSize: number): Observable<UserPage> {
    let params = new HttpParams().set('page', page).set('page_size', pageSize);
    if (search.trim()) params = params.set('search', search.trim());

    return this.http
      .get<UserProfile[]>(`${this.apiUrl}/admin/users`, { params, observe: 'response' })
      .pipe(
        map(response => ({
          users: response.body ?? [],
          total: Number(response.headers.get('X-Total-Count') ?? response.body?.length ?? 0),
        }))
      );
  }

  createUser(userId: string): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${this.apiUrl}/admin/users/${userId}`, {});
  }

  updateUserAdminStatus(userId: string, isAdmin: boolean): Observable<UserProfile> {
    const updateData: UpdateUserAdmin = { is_admin: isAdmin };
    return this.http.patch<UserProfile>(`${this.apiUrl}/admin/users/${userId}/admin`, updateData);
  }

  updateUserOrganizations(userId: string, organizationIds: string[]): Observable<UserProfile> {
    const updateData = { organization_ids: organizationIds };
    return this.http.patch<UserProfile>(
      `${this.apiUrl}/admin/users/${userId}/organizations`,
      updateData
    );
  }

  deleteUser(userId: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/admin/users/${userId}`);
  }

  // Organization management methods
  getAllOrganizations(): Observable<Organization[]> {
    return this.http.get<Organization[]>(`${this.apiUrl}/admin/organizations`);
  }

  createOrganization(name: string): Observable<Organization> {
    return this.http.post<Organization>(`${this.apiUrl}/admin/organizations`, { name });
  }

  updateOrganization(orgId: string, name: string): Observable<Organization> {
    return this.http.patch<Organization>(`${this.apiUrl}/admin/organizations/${orgId}`, { name });
  }

  deleteOrganization(orgId: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/admin/organizations/${orgId}`);
  }

  // Workspace management methods
  getAllWorkspaces(): Observable<WorkspaceAdmin[]> {
    return this.http.get<WorkspaceAdmin[]>(`${this.apiUrl}/admin/workspaces`);
  }

  createWorkspace(workspaceData: WorkspaceCreation): Observable<WorkspaceAdmin> {
    return this.http.post<WorkspaceAdmin>(`${this.apiUrl}/admin/workspaces`, workspaceData);
  }

  updateWorkspace(workspaceId: string, workspaceData: WorkspaceUpdate): Observable<WorkspaceAdmin> {
    return this.http.patch<WorkspaceAdmin>(
      `${this.apiUrl}/admin/workspaces/${workspaceId}`,
      workspaceData
    );
  }

  deleteWorkspace(workspaceId: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/admin/workspaces/${workspaceId}`);
  }

  // Export/Import methods
  exportData(): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/admin/export`, {
      responseType: 'blob',
    });
  }

  importData(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post(`${this.apiUrl}/admin/import`, formData);
  }
}
