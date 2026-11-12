import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Observable, from, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { Card, CardCreation } from '../models/card';
import { DynamicCollectionFilters } from '../models/backlog-filter';
import { StorylineCreation } from '../models/storyline';
import {
  Organization,
  Workspace,
  Collection,
  CompletedPassing,
  PassingStep,
} from '../models/organizations';
import { OrganizationStoreService } from '../services/organization-store.service';

// API Keys
export type ApiKeyLevel = 'admin' | 'user' | 'organization' | 'workspace';

export interface ApiKeyCreation {
  title: string;
  level: ApiKeyLevel;
  organization_id?: string | null;
  workspace_id?: string | null;
}
export interface ApiKey extends ApiKeyCreation {
  id: string;
  key_preview?: string | null;
  organization_name?: string | null;
  workspace_name?: string | null;
}

export interface CompletedPassingCreation {
  steps: PassingStep[];
}

@Injectable({
  providedIn: 'root',
})
export class ApiService {
  private apiUrl = environment.apiBaseUrl;

  constructor(
    private http: HttpClient,
    private organizationStore: OrganizationStoreService
  ) {}

  // Cards
  async getCards(workspaceId: string): Promise<Observable<Card[]>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.get<Card[]>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards`
    );
  }

  async addCard(workspaceId: string, card: CardCreation): Promise<Observable<Card>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.post<Card>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards`,
      card
    );
  }

  async addMultipleCards(workspaceId: string, cards: CardCreation[]): Promise<Observable<Card[]>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.post<Card[]>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/batch`,
      cards
    );
  }

  async updateCard(
    workspaceId: string,
    cardId: string,
    cardUpdate: Partial<Card>
  ): Promise<Observable<Card>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.patch<Card>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/${cardId}`,
      cardUpdate
    );
  }

  async deleteCard(
    organizationId: string,
    workspaceId: string,
    cardId: string
  ): Promise<Observable<void>> {
    return this.http.delete<void>(
      `${this.apiUrl}/organizations/${organizationId}/workspaces/${workspaceId}/cards/${cardId}`
    );
  }

  async getDeletedCards(workspaceId: string): Promise<Observable<any[]>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.get<any[]>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/deleted`
    );
  }

  async restoreCard(workspaceId: string, deletedCardId: string): Promise<Observable<Card>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.post<Card>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/deleted/${deletedCardId}/restore`,
      {}
    );
  }

  async reorderCard(
    workspaceId: string,
    cardId: string,
    reorderData: { collection_id: string | null; position: number | null }
  ): Promise<Observable<Card[]>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.patch<Card[]>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/${cardId}/reorder`,
      reorderData
    );
  }

  async reorderCardsInBatch(
    workspaceId: string,
    reorderData: {
      cards: Array<{
        card_id: string;
        collection_id: string | null;
        position: number | null;
      }>;
    }
  ): Promise<Observable<Card[]>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.patch<Card[]>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/batch/reorder`,
      reorderData
    );
  }

  async updateCardsInBatch(
    workspaceId: string,
    updateData: {
      cards: Array<{
        card_id: string;
        update: Partial<Card>;
      }>;
    }
  ): Promise<Observable<Card[]>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.patch<Card[]>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/batch/update`,
      updateData
    );
  }

  async copyCards(
    workspaceId: string,
    cardIds: string[],
    targetOrganizationId: string,
    targetWorkspaceId: string
  ): Promise<Observable<Card[]>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.post<Card[]>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/cards/copy`,
      {
        card_ids: cardIds,
        target_organization_id: targetOrganizationId,
        target_workspace_id: targetWorkspaceId,
      }
    );
  }

  // Workspaces
  getWorkspaces(organizationId: String): Observable<Workspace[]> {
    return this.http.get<Workspace[]>(`${this.apiUrl}/organizations/${organizationId}/workspaces`);
  }

  async getWorkspace(workspaceId: string): Promise<Observable<Workspace>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    if (!userOrganizationId) {
      throw new Error(
        'Unable to load workspace: User is not assigned to an organization. Please contact your administrator.'
      );
    }

    return this.fetchWorkspace(userOrganizationId, workspaceId).pipe(
      catchError((error: HttpErrorResponse) => {
        // A workspace link carries no organization, so it may well point at a
        // workspace of another of the user's organizations (a shared link, or
        // the active organization changed since). Switch to the organization
        // that actually owns it and retry, rather than surfacing the 404.
        if (error.status !== 404) return throwError(() => error);

        return from(this.organizationStore.activateOrganizationForWorkspace(workspaceId)).pipe(
          switchMap(organizationId => this.fetchWorkspace(organizationId, workspaceId))
        );
      })
    );
  }

  private fetchWorkspace(organizationId: string, workspaceId: string): Observable<Workspace> {
    return this.http.get<Workspace>(
      `${this.apiUrl}/organizations/${organizationId}/workspaces/${workspaceId}`
    );
  }

  // User Preferences
  setPreferredWorkspace(workspaceId: string | null): Observable<any> {
    return this.http.patch<any>(`${this.apiUrl}/auth/me/preferences`, {
      preferred_workspace: workspaceId,
    });
  }

  // API Keys
  getApiKeys(): Observable<ApiKey[]> {
    return this.http.get<ApiKey[]>(`${this.apiUrl}/api-keys`);
  }

  postApiKey(data: ApiKeyCreation): Observable<string> {
    return this.http.post<string>(`${this.apiUrl}/api-keys`, data);
  }

  deleteApiKey(keyId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/api-keys/${keyId}`);
  }

  // Storylines
  async createStoryline(
    workspaceId: string,
    storyline: StorylineCreation
  ): Promise<Observable<any>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.post<any>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/storylines`,
      storyline
    );
  }

  async updateStoryline(
    workspaceId: string,
    storylineId: string,
    storylineUpdate: {
      name?: string;
      card_ids?: string[];
      closed?: boolean;
      content?: { [key: string]: any };
    }
  ): Promise<Observable<any>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.put<any>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/storylines/${storylineId}`,
      storylineUpdate
    );
  }

  async deleteStoryline(workspaceId: string, storylineId: string): Promise<Observable<void>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.delete<void>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/storylines/${storylineId}`
    );
  }

  // Collections
  async createCollection(
    workspaceId: string,
    collectionName: string,
    dynamic?: { filters: DynamicCollectionFilters }
  ): Promise<Observable<Collection>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.post<Collection>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/collections`,
      {
        name: collectionName,
        is_dynamic: !!dynamic,
        filters: dynamic ? dynamic.filters : null,
      }
    );
  }

  async updateCollection(
    workspaceId: string,
    collectionId: string,
    collectionUpdate: { name?: string; filters?: DynamicCollectionFilters }
  ): Promise<Observable<Collection>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.patch<Collection>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/collections/${collectionId}`,
      collectionUpdate
    );
  }

  async deleteCollection(
    workspaceId: string,
    collectionId: string
  ): Promise<Observable<Workspace>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.delete<Workspace>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/collections/${collectionId}`
    );
  }

  // Reminders
  async getUpcomingReminders(): Promise<Observable<Card[]>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.get<Card[]>(
      `${this.apiUrl}/organizations/${userOrganizationId}/cards/reminders`
    );
  }

  // User Preferences
  updateUserPreferences(preferences: {
    snooze_duration?: number;
    highlight_linked_cards?: boolean;
  }): Observable<any> {
    return this.http.patch<any>(`${this.apiUrl}/auth/me/preferences`, preferences);
  }

  // Completed Passings
  async saveCompletedPassing(
    workspaceId: string,
    passingData: CompletedPassingCreation
  ): Promise<Observable<CompletedPassing>> {
    const userOrganizationId = await this.organizationStore.getUserOrganizationId();
    return this.http.post<CompletedPassing>(
      `${this.apiUrl}/organizations/${userOrganizationId}/workspaces/${workspaceId}/completed-passings`,
      passingData
    );
  }
}
