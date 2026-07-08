import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

export interface TimelineFilterState {
  fromDate: Date;
  toDate: Date;
  enableTimelineFilter: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class TimelineFilterService {
  private timelineFilterStateSubject = new BehaviorSubject<TimelineFilterState | null>(null);
  public timelineFilterState$: Observable<TimelineFilterState | null> =
    this.timelineFilterStateSubject.asObservable();

  setTimelineFilterState(state: TimelineFilterState): void {
    this.timelineFilterStateSubject.next(state);
  }

  getTimelineFilterState(): TimelineFilterState | null {
    return this.timelineFilterStateSubject.value;
  }
}
