import { Component, EventEmitter, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Observable, Subscription, combineLatest } from 'rxjs';
import { map } from 'rxjs/operators';
import { Storyline } from '../../../../models/storyline';
import { CompletedPassing } from '../../../../models/organizations';
import { StorylineService } from '../../../../services/storyline.service';
import { CardsService } from '../../../../services/cards.service';
import { ShiftTimesService } from '../../../../services/shift-times.service';
import { WorkspacePanelsService } from '../../../../services/resizable-panels.service';
import { TimelineFilterService } from '../../../../services/timeline-filter.service';
import { DragStateService } from '../../../../services/drag-state.service';
import { CollapsiblePanelComponent } from '../../../../components/collapsible-panel/collapsible-panel.component';
import { TimelineComponent } from '../storyline/timeline/timeline.component';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { SharedMaterialModule } from '../../../../shared/shared-material.module';
import { AddStorylineDialogComponent } from '../storyline/add-storyline-dialog/add-storyline-dialog.component';
import { StorylineVisibilityService } from '../../../../services/storyline-visibility.service';

export interface TimelineFilterState {
  fromDate: Date;
  toDate: Date;
  enableTimelineFilter: boolean;
}

@Component({
  selector: 'app-timeline-panel',
  standalone: true,
  imports: [CommonModule, CollapsiblePanelComponent, TimelineComponent, SharedMaterialModule],
  templateUrl: './timeline-panel.component.html',
  styleUrl: './timeline-panel.component.scss',
})
export class TimelinePanelComponent implements OnInit, OnDestroy {
  storylines$: Observable<Storyline[]>;
  filteredStorylines$: Observable<Storyline[]>;
  completedPassings$: Observable<CompletedPassing[]>;
  currentShiftFromDate: Date;
  currentShiftToDate: Date;
  enableTimelineFilter = false;
  panelCollapsed = false;

  // Drag / drop new storyline zone state
  public isCardDragging = false;
  public newDropZoneActive = false;

  // Use shared visibility service for closed/ongoing toggles
  showOngoing$: Observable<boolean>;
  showClosed$: Observable<boolean>;

  @Output() collapseChange = new EventEmitter<boolean>();
  @Output() timelineFilterChange = new EventEmitter<TimelineFilterState>();

  private shiftTimesService = inject(ShiftTimesService);
  private panelsService = inject(WorkspacePanelsService);
  private timelineFilterService = inject(TimelineFilterService);
  private dragStateService = inject(DragStateService);
  private visibilityService = inject(StorylineVisibilityService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private translate = inject(TranslateService);
  private panelStateSubscription?: Subscription;
  private dragStateSub: Subscription | null = null;
  private rangeRequestSub?: Subscription;

  constructor(
    public storylineService: StorylineService,
    private cardsService: CardsService
  ) {
    // Calculate current shift times
    const { fromDate, toDate } = this.shiftTimesService.getCurrentShiftTimes();
    this.currentShiftFromDate = fromDate;
    this.currentShiftToDate = toDate;

    this.storylines$ = this.storylineService.getAllStorylines();
    this.completedPassings$ = this.cardsService.completedPassings$;

    // Use visibility service observables
    this.showOngoing$ = this.visibilityService.showOngoing$;
    this.showClosed$ = this.visibilityService.showClosed$;

    // Create filtered storylines observable that respects show/hide closed state
    this.filteredStorylines$ = combineLatest([
      this.storylines$,
      this.visibilityService.showOngoing$,
      this.visibilityService.showClosed$,
    ]).pipe(
      map(([storylines, showOngoing, showClosed]) => {
        return storylines.filter(storyline => {
          if (storyline.closed) return showClosed;
          return showOngoing;
        });
      })
    );
  }

  ngOnInit(): void {
    // Subscribe to panel state changes
    this.panelStateSubscription = this.panelsService.panelState$.subscribe(state => {
      const panelState = state['timeline'];
      if (panelState && this.panelCollapsed !== panelState.isCollapsed)
        this.panelCollapsed = panelState.isCollapsed;
    });

    // Subscribe to global drag state to show/hide the "create storyline" drop zone
    this.dragStateSub = this.dragStateService.isDragging$.subscribe(isDragging => {
      this.isCardDragging = isDragging;
      if (!isDragging) this.newDropZoneActive = false;
    });

    // Emit initial state
    this.emitTimelineFilterState();

    // Apply range requests coming from elsewhere (e.g. "see in timeline" on a storyline)
    this.rangeRequestSub = this.timelineFilterService.rangeRequest$.subscribe(
      ({ fromDate, toDate }) => {
        this.currentShiftFromDate = fromDate;
        this.currentShiftToDate = toDate;
        this.emitTimelineFilterState();
      }
    );
  }

  ngOnDestroy(): void {
    this.panelStateSubscription?.unsubscribe();
    if (this.dragStateSub) this.dragStateSub.unsubscribe();
    this.rangeRequestSub?.unsubscribe();
  }

  onCollapseChanged(event: boolean): void {
    this.collapseChange.emit(event);
    this.panelCollapsed = event;
  }

  onFromDateChange(newDate: Date): void {
    this.currentShiftFromDate = newDate;

    // If fromDate is after toDate, adjust toDate to 8 hours after fromDate
    if (newDate > this.currentShiftToDate) {
      const adjustedToDate = new Date(newDate);
      adjustedToDate.setHours(adjustedToDate.getHours() + 8);
      this.currentShiftToDate = adjustedToDate;
    }

    this.emitTimelineFilterState();
  }

  onToDateChange(newDate: Date): void {
    this.currentShiftToDate = newDate;

    // If toDate is before fromDate, adjust fromDate to 8 hours before toDate
    if (newDate < this.currentShiftFromDate) {
      const adjustedFromDate = new Date(newDate);
      adjustedFromDate.setHours(adjustedFromDate.getHours() - 8);
      this.currentShiftFromDate = adjustedFromDate;
    }

    this.emitTimelineFilterState();
  }

  onTimelineFilterToggle(event: boolean): void {
    this.enableTimelineFilter = event;
    this.emitTimelineFilterState();
  }

  // New storyline drop zone handlers
  onNewDropZoneDragOver(event: DragEvent): void {
    event.preventDefault();
    event.dataTransfer!.dropEffect = 'move';
    this.newDropZoneActive = true;
  }

  onNewDropZoneDragLeave(_event: DragEvent): void {
    this.newDropZoneActive = false;
  }

  onDropNewStoryline(event: DragEvent): void {
    event.preventDefault();
    this.newDropZoneActive = false;
    this.isCardDragging = false;

    try {
      if (!this.storylineService.hasCapacityForNewStoryline()) {
        this.snackBar.open(
          this.translate.instant('storylinePanel.maxReachedTooltip', {
            max: this.storylineService.maxStorylines,
          }),
          this.translate.instant('common.close'),
          { duration: 3000 }
        );
        return;
      }

      const cardData = event.dataTransfer?.getData('application/json');
      if (!cardData) return;
      const data = JSON.parse(cardData);

      // Normalize to an array of card IDs
      let cardIds: string[] = [];
      if (Array.isArray(data)) cardIds = data;
      else if (data._id) cardIds = [data._id];

      // Open the new storyline dialog
      const dialogRef = this.dialog.open(AddStorylineDialogComponent, { width: '500px' });
      dialogRef.afterClosed().subscribe((result: any) => {
        if (result) {
          // Create storyline and when created, add cards to it
          this.storylineService.addStoryline(
            result.name,
            result.colorIndex,
            (created: any) => {
              if (cardIds.length === 0) return;
              this.storylineService.addCardsToStoryline(created._id, cardIds, this.cardsService);
            },
            message => {
              this.snackBar.open(message, this.translate.instant('common.close'), {
                duration: 3000,
              });
            }
          );
        }
      });
    } catch (error) {
      console.error('Error handling drop for new storyline:', error);
    }
  }

  private emitTimelineFilterState(): void {
    const state: TimelineFilterState = {
      fromDate: this.currentShiftFromDate,
      toDate: this.currentShiftToDate,
      enableTimelineFilter: this.enableTimelineFilter,
    };

    this.timelineFilterChange.emit(state);
    this.timelineFilterService.setTimelineFilterState(state);
  }
}
