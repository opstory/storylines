import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { OrganizationStoreService } from './organization-store.service';
import { AuditLog, AuditLogResponse } from '../models/audit-log';

export interface CommentCreation {
  comment: string;
}

@Injectable({
  providedIn: 'root',
})
export class AuditService {
  private readonly http = inject(HttpClient);
  private readonly organizationStore = inject(OrganizationStoreService);
  private apiUrl = environment.apiBaseUrl;

  async getCardAuditLogs(
    workspaceId: string,
    cardId: string,
    limit: number = 50
  ): Promise<Observable<AuditLog[]>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    let url = `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/${cardId}/audit`;

    if (limit) {
      url += `?limit=${limit}`;
    }

    return this.http
      .get<AuditLogResponse[]>(url)
      .pipe(
        map((responses: AuditLogResponse[]) =>
          responses.map((response: AuditLogResponse) => new AuditLog(response))
        )
      );
  }

  async addComment(
    workspaceId: string,
    cardId: string,
    comment: string
  ): Promise<Observable<AuditLog>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    const url = `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/${cardId}/comments`;

    const commentData: CommentCreation = { comment };

    return this.http
      .post<AuditLogResponse>(url, commentData)
      .pipe(map((response: AuditLogResponse) => new AuditLog(response)));
  }
}
