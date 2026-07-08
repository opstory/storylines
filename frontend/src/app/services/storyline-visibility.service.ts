import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class StorylineVisibilityService {
  private showOngoingSubject = new BehaviorSubject<boolean>(true);
  public showOngoing$: Observable<boolean> = this.showOngoingSubject.asObservable();

  private showClosedSubject = new BehaviorSubject<boolean>(false);
  public showClosed$: Observable<boolean> = this.showClosedSubject.asObservable();

  toggleOngoing(): void {
    this.showOngoingSubject.next(!this.showOngoingSubject.value);
  }

  toggleClosed(): void {
    this.showClosedSubject.next(!this.showClosedSubject.value);
  }
}
