import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ApiService } from './api.service';
import { Collection } from '../models/organizations';

@Injectable({
  providedIn: 'root',
})
export class CollectionService {
  private collectionsSubject = new BehaviorSubject<Collection[]>([]);
  public collections$ = this.collectionsSubject.asObservable();

  constructor(private apiService: ApiService) {}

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

  async createCollection(workspaceId: string, collectionName: string): Promise<void> {
    try {
      const observable = await this.apiService.createCollection(workspaceId, collectionName);
      observable.subscribe({
        next: newCollectionResp => {
          // Add the new collection to the current list
          const currentCollections = this.collectionsSubject.value;
          const newCollection: Collection = {
            _id: newCollectionResp._id,
            name: collectionName,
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
    collectionUpdate: { name?: string }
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
              ? { ...collection, name: updatedCollection.name }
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
