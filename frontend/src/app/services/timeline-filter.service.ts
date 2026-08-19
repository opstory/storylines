import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';

export interface TimelineFilterState {
  fromDate: Date;
  toDate: Date;
  enableTimelineFilter: boolean;
}

export interface TimelineRangeRequest {
  fromDate: Date;
  toDate: Date;
}

@Injectable({
  providedIn: 'root',
})
export class TimelineFilterService {
  private timelineFilterStateSubject = new BehaviorSubject<TimelineFilterState | null>(null);
  public timelineFilterState$: Observable<TimelineFilterState | null> =
    this.timelineFilterStateSubject.asObservable();

  // Lets other components (e.g. "see in timeline" from the storyline list) ask the
  // timeline panel to jump to a specific range without owning that state themselves.
  private rangeRequestSubject = new Subject<TimelineRangeRequest>();
  public rangeRequest$: Observable<TimelineRangeRequest> = this.rangeRequestSubject.asObservable();

  setTimelineFilterState(state: TimelineFilterState): void {
    this.timelineFilterStateSubject.next(state);
  }

  getTimelineFilterState(): TimelineFilterState | null {
    return this.timelineFilterStateSubject.value;
  }

  requestTimelineRange(fromDate: Date, toDate: Date): void {
    this.rangeRequestSubject.next({ fromDate, toDate });
  }
}
