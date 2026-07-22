import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiService } from './api.service';
import { Collection } from '../models/organizations';
import { DynamicCollectionFilters } from '../models/backlog-filter';

@Injectable({
  providedIn: 'root',
})
export class CollectionService {
  private collectionsSubject = new BehaviorSubject<Collection[]>([]);
  public collections$ = this.collectionsSubject.asObservable();

  // Collections that cards can be manually assigned to (excludes dynamic collections,
  // whose membership is computed from filters and can't be edited by hand).
  public manualCollections$ = this.collections$.pipe(
    map(collections => collections.filter(collection => !collection.is_dynamic))
  );

  constructor(private apiService: ApiService) {}

  getManualCollections(): Collection[] {
    return this.collectionsSubject.value.filter(collection => !collection.is_dynamic);
  }

  getCollections(): Collection[] {
    return this.collectionsSubject.value;
  }

  getCollectionById(collectionId: string): Collection | null {
    return this.collectionsSubject.value.find(col => col._id === collectionId) || null;
  }

  getCollectionNameById(collectionId: string): string | null {
    const collection = this.getCollectionById(collectionId);
    return collection ? collection.name : null;
  }

  setCollections(collections: Collection[]): void {
    this.collectionsSubject.next(collections);
  }

  async createCollection(
    workspaceId: string,
    collectionName: string,
    dynamic?: { filters: DynamicCollectionFilters }
  ): Promise<void> {
    try {
      const observable = await this.apiService.createCollection(
        workspaceId,
        collectionName,
        dynamic
      );
      observable.subscribe({
        next: newCollectionResp => {
          // Add the new collection to the current list
          const currentCollections = this.collectionsSubject.value;
          const newCollection: Collection = {
            _id: newCollectionResp._id,
            name: newCollectionResp.name,
            is_dynamic: newCollectionResp.is_dynamic,
            filters: newCollectionResp.filters,
          };
          this.collectionsSubject.next([...currentCollections, newCollection]);
        },
        error: error => {
          console.error('Error creating collection:', error);
          throw error;
        },
      });
    } catch (error) {
      console.error('Error creating collection:', error);
      throw error;
    }
  }

  async updateCollection(
    workspaceId: string,
    collectionId: string,
    collectionUpdate: { name?: string; filters?: DynamicCollectionFilters }
  ): Promise<void> {
    try {
      const observable = await this.apiService.updateCollection(
        workspaceId,
        collectionId,
        collectionUpdate
      );
      observable.subscribe({
        next: updatedCollection => {
          // Update the collection in the current list
          const currentCollections = this.collectionsSubject.value;
          const updatedCollections = currentCollections.map(collection =>
            collection._id === collectionId
              ? { ...collection, name: updatedCollection.name, filters: updatedCollection.filters }
              : collection
          );
          this.collectionsSubject.next(updatedCollections);
        },
        error: error => {
          console.error('Error updating collection:', error);
          throw error;
        },
      });
    } catch (error) {
      console.error('Error updating collection:', error);
      throw error;
    }
  }

  async deleteCollection(workspaceId: string, collection: Collection): Promise<void> {
    try {
      const observable = await this.apiService.deleteCollection(workspaceId, collection._id);
      observable.subscribe({
        next: () => {
          this.setCollections(
            this.collectionsSubject.value.filter(col => col._id !== collection._id)
          );
        },
        error: error => {
          console.error('Error deleting collection:', error);
          throw error;
        },
      });
    } catch (error) {
      console.error('Error deleting collection:', error);
      throw error;
    }
  }
}
