import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { ReleaseNote, ReleaseNoteData } from '../models/feature';
import * as YAML from 'js-yaml';
import { EDITION } from '@edition';

const CORE_PRODUCT = 'Storylines';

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

  /**
   * Loads the core release notes and, when the edition has its own, the edition's.
   * Both are emitted at once, newest first: hasUnseenVersions() must never see one list without the other.
   * Core notes keep their version as key (already stored by browsers); edition notes are keyed "<edition id>:<version>".
   */
  private loadReleaseNote(): void {
    const editionNotes = EDITION.releaseNotes;
    const editionProduct = ['Storylines', EDITION.label].filter(Boolean).join(' ');
    forkJoin([
      this.fetchReleaseNotes(
        this.releaseNoteFile,
        version => version,
        editionNotes ? CORE_PRODUCT : undefined
      ),
      editionNotes
        ? this.fetchReleaseNotes(
            editionNotes,
            version => `${EDITION.id}:${version}`,
            editionProduct
          )
        : of([]),
    ]).subscribe(([coreNotes, editionReleaseNotes]) => {
      // Stable sort: on the same date, the edition release comes first
      const notes = [...editionReleaseNotes, ...coreNotes].sort((a, b) =>
        b.date.localeCompare(a.date)
      );
      this.releaseNotesSubject.next(notes);
    });
  }

  private fetchReleaseNotes(
    file: string,
    keyOf: (version: string) => string,
    product?: string
  ): Observable<ReleaseNote[]> {
    // Add cache-busting query parameter to prevent caching issues in production
    const url = `${file}?t=${Date.now()}`;
    return this.http
      .get(url, {
        responseType: 'text',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      })
      .pipe(
        map((yamlText: string) => {
          const data = (YAML.load(yamlText) || {}) as Record<string, ReleaseNoteData>;
          return Object.entries(data).map(([version, noteData]) => ({
            ...noteData,
            // Unquoted YAML dates are parsed as Date objects
            date:
              (noteData.date as unknown) instanceof Date
                ? (noteData.date as unknown as Date).toISOString().slice(0, 10)
                : String(noteData.date ?? ''),
            version,
            key: keyOf(version),
            product,
          }));
        }),
        // A missing or invalid file must not hide the other one's notes
        catchError(() => of([]))
      );
  }

  getReleaseNotes(): Observable<ReleaseNote[]> {
    return this.releaseNotes$;
  }

  getReleaseNotesByKey(key: string): ReleaseNote | undefined {
    return this.releaseNotesSubject.value.find((note: ReleaseNote) => note.key === key);
  }

  private getSeenVersions(): string[] {
    let stored = JSON.parse(localStorage.getItem(this.seenVersionsKey) || '[]');

    // If the stored data is invalid or non existent, reset it to the full list of current versions
    if (!Array.isArray(stored) || stored.length === 0 || stored.some(v => typeof v !== 'string')) {
      const currentVersions = this.releaseNotesSubject.value;
      this.saveSeenVersions(currentVersions.map((note: ReleaseNote) => note.key));
      return currentVersions.map((note: ReleaseNote) => note.key);
    }

    return stored;
  }

  private saveSeenVersions(versions: string[]): void {
    localStorage.setItem(this.seenVersionsKey, JSON.stringify(versions));
  }

  /** `key`: ReleaseNote.key */
  isVersionSeen(key: string): boolean {
    return this.getSeenVersions().includes(key);
  }

  hasUnseenVersions(): boolean {
    const seenVersions = this.getSeenVersions();
    // If nothing was saved initially, return false
    if (seenVersions.length === 0) return false;
    // Check if there are any unseen versions
    return this.releaseNotesSubject.value.some(
      (note: ReleaseNote) => !seenVersions.includes(note.key)
    );
  }

  markVersionsAsSeen(versions: string[]): void {
    const seenVersions = this.getSeenVersions();
    const updated = Array.from(new Set([...seenVersions, ...versions]));
    this.saveSeenVersions(updated);
  }

  markAllVersionsAsSeen(): void {
    const allVersions = this.releaseNotesSubject.value.map((note: ReleaseNote) => note.key);
    this.markVersionsAsSeen(allVersions);
  }
}
