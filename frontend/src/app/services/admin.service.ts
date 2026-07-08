import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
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

@Injectable({
  providedIn: 'root',
})
export class AdminService {
  private apiUrl = environment.apiBaseUrl;

  constructor(private http: HttpClient) {}

  // User management methods
  getAllUsers(): Observable<UserProfile[]> {
    return this.http.get<UserProfile[]>(`${this.apiUrl}/admin/users`);
  }

  createUser(userId: string): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${this.apiUrl}/admin/users/${userId}`, {});
  }

  updateUserAdminStatus(userId: string, isAdmin: boolean): Observable<UserProfile> {
    const updateData: UpdateUserAdmin = { is_admin: isAdmin };
    return this.http.patch<UserProfile>(`${this.apiUrl}/admin/users/${userId}/admin`, updateData);
  }

  assignUserToOrganization(userId: string, organizationId: string | null): Observable<UserProfile> {
    const assignData = { organization_id: organizationId };
    return this.http.patch<UserProfile>(
      `${this.apiUrl}/admin/users/${userId}/organization`,
      assignData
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
