import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, forkJoin } from 'rxjs';
import { map } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { ReleaseNote } from '../models/feature';
import * as YAML from 'js-yaml';

@Injectable({
  providedIn: 'root',
})
export class FeaturesService {
  private releaseNotesSubject = new BehaviorSubject<ReleaseNote[]>([]);
  public releaseNotes$ = this.releaseNotesSubject.asObservable();

  private releaseNoteFile = 'release_notes.yaml';
  private seenVersionsKey = 'seenReleaseVersions';

  constructor(private http: HttpClient) {
    this.loadReleaseNote();
  }

  private loadReleaseNote(): void {
    // Add cache-busting query parameter to prevent caching issues in production
    const url = `${this.releaseNoteFile}?t=${Date.now()}`;
    const request = this.http
      .get(url, {
        responseType: 'text',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      })
      .pipe(
        map((yamlText: string) => {
          const data = YAML.load(yamlText) as any;
          const notes: ReleaseNote[] = [];
          for (const [version, noteData] of Object.entries(data)) {
            notes.push({
              version,
              ...(noteData as any),
            });
          }
          return notes;
        })
      );

    request.subscribe((notes: ReleaseNote[]) => {
      this.releaseNotesSubject.next(notes);
    });
  }

  getReleaseNotes(): Observable<ReleaseNote[]> {
    return this.releaseNotes$;
  }

  getReleaseNotesByVersion(version: string): ReleaseNote | undefined {
    return this.releaseNotesSubject.value.find((note: ReleaseNote) => note.version === version);
  }

  private getSeenVersions(): string[] {
    let stored = JSON.parse(localStorage.getItem(this.seenVersionsKey) || '[]');

    // If the stored data is invalid or non existent, reset it to the full list of current versions
    if (!Array.isArray(stored) || stored.length === 0 || stored.some(v => typeof v !== 'string')) {
      const currentVersions = this.releaseNotesSubject.value;
      this.saveSeenVersions(currentVersions.map((note: ReleaseNote) => note.version));
      return currentVersions.map((note: ReleaseNote) => note.version);
    }

    return stored;
  }

  private saveSeenVersions(versions: string[]): void {
    localStorage.setItem(this.seenVersionsKey, JSON.stringify(versions));
  }

  isVersionSeen(version: string): boolean {
    return this.getSeenVersions().includes(version);
  }

  hasUnseenVersions(): boolean {
    const seenVersions = this.getSeenVersions();
    // If nothing was saved initially, return false
    if (seenVersions.length === 0) return false;
    // Check if there are any unseen versions
    return this.releaseNotesSubject.value.some(
      (note: ReleaseNote) => !seenVersions.includes(note.version)
    );
  }

  markVersionsAsSeen(versions: string[]): void {
    const seenVersions = this.getSeenVersions();
    const updated = Array.from(new Set([...seenVersions, ...versions]));
    this.saveSeenVersions(updated);
  }

  markAllVersionsAsSeen(): void {
    const allVersions = this.releaseNotesSubject.value.map((note: ReleaseNote) => note.version);
    this.markVersionsAsSeen(allVersions);
  }
}
