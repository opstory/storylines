import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

// This service manages the state of the top left header workspace name.

@Injectable({
  providedIn: 'root',
})
export class SidenavService {
  private sidenavOpenSubject = new BehaviorSubject<boolean>(true);
  private workspaceNameSubject = new BehaviorSubject<string | null>(null);

  sidenavOpen$ = this.sidenavOpenSubject.asObservable();
  workspaceName$ = this.workspaceNameSubject.asObservable();

  updateSidenavState(isOpen: boolean): void {
    this.sidenavOpenSubject.next(isOpen);
  }

  setWorkspaceName(name: string | null): void {
    this.workspaceNameSubject.next(name);
  }
}
