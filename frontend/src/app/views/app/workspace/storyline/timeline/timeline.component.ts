import {
  Component,
  Input,
  OnInit,
  OnChanges,
  SimpleChanges,
  OnDestroy,
  Output,
  EventEmitter,
  inject,
  ViewChild,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { SharedMaterialModule } from '../../../../../shared/shared-material.module';
import { Card } from '../../../../../models/card';
import { Storyline } from '../../../../../models/storyline';
import { CompletedPassing } from '../../../../../models/organizations';
import { MatDialog } from '@angular/material/dialog';
import { CardDetailDialogService } from '../../../../../services/card-detail-dialog.service';
import { CardsService } from '../../../../../services/cards.service';
import { CardHoverService } from '../../../../../services/card-hover.service';
import { StorylineService } from '../../../../../services/storyline.service';
import { CardContextMenuComponent } from '../../../../../components/card/card-context-menu/card-context-menu.component';
import { ShiftTimesService } from '../../../../../services/shift-times.service';
import { TimelineAdjustmentDialogComponent } from './timeline-adjustment-dialog/timeline-adjustment-dialog.component';
import {
  TagComponent,
  ButtonComponent,
  IconButtonComponent,
  IconComponent as RteIconComponent,
} from '@design-system-rte/angular';
import { LanguageService } from '../../../../../services/language.service';
import { TranslateService } from '@ngx-translate/core';

export type TimelineMarkerType = 'reminder' | 'deadline';

// An upcoming reminder or deadline of a card, drawn on its storyline's column
export interface TimelineMarker {
  card: Card;
  storylineId: string;
  type: TimelineMarkerType;
  date: Date;
  timePosition: number;
  // Where the card itself sits on the timeline, clamped to the visible range
  cardTimePosition: number;
  left: number;
  color: string;
}

@Component({
  selector: 'app-timeline',
  imports: [
    CommonModule,
    SharedMaterialModule,
    TagComponent,
    ButtonComponent,
    IconButtonComponent,
    RteIconComponent,
    CardContextMenuComponent,
  ],
  templateUrl: './timeline.component.html',
  styleUrl: './timeline.component.scss',
})
export class TimelineComponent implements OnInit, OnChanges, OnDestroy {
  @Input() fromDate: Date = new Date();
  @Input() toDate: Date = new Date();
  @Input() storylines: Storyline[] = [];
  @Input() completedPassings: CompletedPassing[] = [];
  @Input() enableTimelineFilter: boolean = true;
  @Output() fromDateChange = new EventEmitter<Date>();
  @Output() toDateChange = new EventEmitter<Date>();
  @Output() enableTimelineFilterChange = new EventEmitter<boolean>();

  range!: number;
  aboveCount = 0;
  belowCount = 0;
  currentTimePosition: number | null = null;
  currentTimeVisible = false;
  hoveredCardId: string | null = null;
  // Hover inside the timeline always links a card to its markers,
  // even when the cross-view "highlight linked cards" preference is off
  localHoveredCardId: string | null = null;
  // One shared context menu, bound to whichever card was right-clicked
  contextMenuCard: Card | null = null;
  @ViewChild('cardContextMenu') cardContextMenu?: CardContextMenuComponent;
  graduations: {
    position: number;
    size: 'nano' | 'small' | 'medium' | 'large';
    label?: string;
  }[] = [];

  private readonly minRangeMs = 3 * 60 * 60 * 1000; // 3 hours in milliseconds
  private readonly maxRangeMs = 100 * 365.25 * 24 * 60 * 60 * 1000; // 100 years in milliseconds
  private timeUpdateInterval?: number;
  private hoverSubscription?: Subscription;
  private dialog = inject(MatDialog);
  private cardsService = inject(CardsService);
  private storylineService = inject(StorylineService);
  private cdr = inject(ChangeDetectorRef);
  private cardHoverService = inject(CardHoverService);
  private cardDetailDialogService = inject(CardDetailDialogService);
  private shiftTimesService = inject(ShiftTimesService);
  private languageService = inject(LanguageService);
  private translate = inject(TranslateService);

  private formatTimeLabel(date: Date): string {
    return this.languageService.formatDate(date, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  private formatShortDateLabel(date: Date): string {
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear().toString().slice(-2);

    return `${day}/${month}/${year}`;
  }

  ngOnInit() {
    this.initializeTimeline();
    this.startTimeUpdates();

    // Subscribe to hovered card changes
    this.hoverSubscription = this.cardHoverService.hoveredCardId$.subscribe(hoveredCardId => {
      this.hoveredCardId = hoveredCardId;
    });
  }

  ngOnDestroy() {
    this.stopTimeUpdates();
    this.hoverSubscription?.unsubscribe();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['storylines'] || changes['fromDate'] || changes['toDate']) {
      this.initializeTimeline();
    }
  }

  private initializeTimeline() {
    this.range = this.toDate.getTime() - this.fromDate.getTime();
    this.calculateGraduations();
    this.prepareTasks();
  }

  private calculateGraduations(): void {
    const graduations: {
      position: number;
      size: 'nano' | 'small' | 'medium' | 'large';
      label: string;
    }[] = [];

    // Get the number of hours to cover
    const totalHours = (this.toDate.getTime() - this.fromDate.getTime()) / (1000 * 60 * 60);

    // Get the number of days to cover
    const totalDays = totalHours / 24;

    let hourInterval;

    if (totalDays < 0.6) hourInterval = 0.25;
    else if (totalDays < 0.7) hourInterval = 0.5;
    else if (totalDays <= 1) hourInterval = 1;
    else if (totalDays < 2.3) hourInterval = 2;
    else if (totalDays < 4) hourInterval = 3;
    else if (totalDays < 6) hourInterval = 6;
    else if (totalDays < 12) hourInterval = 12;
    else if (totalDays < 20) hourInterval = 24;
    else if (totalDays < 50) hourInterval = 48; // 2 days
    else if (totalDays < 150) hourInterval = 120; // 5 days
    else if (totalDays < 300) hourInterval = 240; // 10 days
    else if (totalDays < 1000) hourInterval = 240 * 10; // 40 days
    else if (totalDays < 10000) hourInterval = 24 * 365; // 1 year
    else if (totalDays < 100000) hourInterval = 24 * 3650; // 10 years
    else hourInterval = 24 * 36500; // 100 years

    // Iterate through every x hours from the start date to the end date
    const startOfDay = new Date(this.fromDate).setHours(0, 0, 0, 0);
    const current = new Date(startOfDay);
    const endOfTimeline = new Date(this.toDate);
    endOfTimeline.setHours(23, 59, 59, 999);

    while (current <= endOfTimeline) {
      const hour = current.getHours();
      const minute = current.getMinutes();
      const positionMs = current.getTime() - this.fromDate.getTime();

      // Only add graduation if it's within the visible timeline
      if (positionMs >= 0 && positionMs <= this.range) {
        const position = (positionMs / this.range) * 100;

        // Determine graduation size

        if (hour === 0 && minute === 0) {
          // Large graduation for midnight (start of day)
          graduations.push({
            position,
            size: 'large',
            label: this.languageService.formatDate(current, {
              month: 'short',
              day: 'numeric',
              year: totalDays > 365 ? 'numeric' : undefined,
            }),
          });
        } else if (hour % 12 === 0 && minute === 0) {
          // Medium graduation for 12h
          graduations.push({
            position,
            size: 'medium',
            label: this.formatTimeLabel(current),
          });
        } else if (minute === 0) {
          // Small graduation for each hour
          graduations.push({
            position,
            size: 'small',
            label: this.formatTimeLabel(current),
          });
        } else {
          // Nano graduation for each hour interval (e.g., every 15 minutes)
          graduations.push({
            position,
            size: 'nano',
            label: '',
          });
        }
      }

      // Move to the next hour mark
      if (hourInterval < 1) current.setMinutes(current.getMinutes() + hourInterval * 60);
      else current.setHours(current.getHours() + hourInterval);
    }

    this.graduations = graduations;
  }

  private prepareTasks() {
    this.calculateCurrentTimePosition();
    this.updateCardCounts();
  }

  private calculateCurrentTimePosition() {
    const now = new Date();
    const currentTime = now.getTime();

    if (currentTime >= this.fromDate.getTime() && currentTime <= this.toDate.getTime()) {
      this.currentTimePosition = ((currentTime - this.fromDate.getTime()) / this.range) * 100;
      this.currentTimeVisible = true;
    } else this.currentTimeVisible = false;
  }

  private updateCardCounts() {
    let above = 0;
    let below = 0;

    this.storylines.forEach(storyline => {
      storyline.cards.forEach(card => {
        const cardTime = new Date(card.timestamp).getTime();
        if (cardTime < this.fromDate.getTime()) {
          above++;
        } else if (cardTime > this.toDate.getTime()) {
          below++;
        }
      });
    });

    this.aboveCount = above;
    this.belowCount = below;
  }

  private startTimeUpdates() {
    // Update every 30 seconds
    this.timeUpdateInterval = window.setInterval(() => {
      this.calculateCurrentTimePosition();
    }, 30000);
  }

  private stopTimeUpdates() {
    if (this.timeUpdateInterval) clearInterval(this.timeUpdateInterval);
  }

  getFromTimeLabel(): string {
    return this.formatShortDateLabel(this.fromDate);
  }

  getToTimeLabel(): string {
    // If same day, show only time, else show date and time
    if (this.fromDate.toDateString() === this.toDate.toDateString()) {
      return `${this.formatShortDateLabel(this.toDate)} ${this.formatTimeLabel(this.toDate)}`;
    }
    return this.formatShortDateLabel(this.toDate);
  }

  getCurrentTimeLabel(): string {
    return this.formatTimeLabel(new Date());
  }

  getCardTypeIcon(card: Card): string {
    return CardsService.getTypeIcon(card);
  }

  getCardTooltip(card: Card): string {
    const time = this.formatTimeLabel(new Date(card.timestamp));
    return `${card.title} - ${time}`;
  }

  openCardDetails(card: Card): void {
    this.cardDetailDialogService.openCardDetailDialog(
      card,
      this.cardsService,
      this.storylineService
    );
  }

  openCardContextMenu(event: MouseEvent, card: Card): void {
    event.preventDefault();
    event.stopPropagation();

    // Render the menu for this card before opening it
    this.contextMenuCard = card;
    this.cdr.detectChanges();
    this.cardContextMenu?.open(event);
  }

  // Mouse hover event handlers
  onCardMouseEnter(card: Card): void {
    this.localHoveredCardId = card._id;
    this.cardHoverService.setHoveredCard(card._id);
  }

  onCardMouseLeave(): void {
    this.localHoveredCardId = null;
    this.cardHoverService.clearHover();
  }

  isCardHovered(card: Card): boolean {
    return this.hoveredCardId === card._id || this.localHoveredCardId === card._id;
  }

  // Timeline positioning methods
  getStorylineLinePosition(storyline: Storyline): number {
    // Return the index-based position of the storyline
    return this.storylines.findIndex(s => s.id === storyline.id);
  }

  getStorylineStartHeightPercentage(storyline: Storyline): number {
    // Return a percentage height based on the main timeline start and end dates
    // and the storyline's earliest card timestamp
    const storylineCards = storyline.cards;
    if (storylineCards.length === 0) return 0;

    const earliestCardTime = Math.min(
      ...storylineCards.map(card => new Date(card.timestamp).getTime())
    );

    if (earliestCardTime < this.fromDate.getTime()) return 0;
    if (earliestCardTime > this.toDate.getTime()) return 100;

    return ((earliestCardTime - this.fromDate.getTime()) / this.range) * 100 - 4;
  }

  getStorylineEndHeightPercentage(storyline: Storyline): number {
    // Return a percentage height based on the main timeline start and end dates
    // and the storyline's latest card timestamp, or its closing date once closed
    const storylineCards = storyline.cards;
    if (storylineCards.length === 0) return 100;

    const latestTime = Math.max(
      ...storylineCards.map(card => new Date(card.timestamp).getTime()),
      this.getClosedAt(storyline)?.getTime() ?? -Infinity
    );

    if (latestTime < this.fromDate.getTime()) return 100;
    if (latestTime > this.toDate.getTime()) return 0;

    return 100 - ((latestTime - this.fromDate.getTime()) / this.range) * 100;
  }

  // Stops the line half a closing square early, so its end doesn't stick out of the square
  getStorylineLineBottom(storyline: Storyline): string {
    const bottom = this.getStorylineEndHeightPercentage(storyline);
    const closedAt = this.getClosedAt(storyline);
    const endsAtClosing =
      !!closedAt &&
      this.getTimePosition(closedAt) >= 0 &&
      storyline.cards.every(card => new Date(card.timestamp) <= closedAt);
    return endsAtClosing ? `calc(${bottom}% + var(--closing-size) / 2)` : `${bottom}%`;
  }

  private getClosedAt(storyline: Storyline): Date | null {
    return storyline.closed ? storyline.closedAt : null;
  }

  getVisibleClosings(): { storyline: Storyline; timePosition: number; left: number }[] {
    return this.storylines
      .map(storyline => {
        const closedAt = this.getClosedAt(storyline);
        const timePosition = closedAt ? this.getTimePosition(closedAt) : -1;
        return { storyline, timePosition, left: this.getStorylineCenter(storyline) };
      })
      .filter(closing => closing.timePosition >= 0);
  }

  trackByStoryline(_index: number, item: { storyline: Storyline }): string {
    return item.storyline.id;
  }

  getClosingTooltip(storyline: Storyline): string {
    const label = this.translate.instant('timeline.closed');
    return `${label} - ${storyline.name} - ${this.formatDateTimeLabel(storyline.closedAt!)}`;
  }

  getCardPosition(card: Card): number {
    return this.getTimePosition(new Date(card.timestamp));
  }

  // Percentage from the top of the timeline, or -1 when outside the visible range
  private getTimePosition(date: Date): number {
    const time = date.getTime();
    if (time < this.fromDate.getTime() || time > this.toDate.getTime()) return -1;
    return ((time - this.fromDate.getTime()) / this.range) * 100;
  }

  // Horizontal center of a storyline's line, in px
  private getStorylineCenter(storyline: Storyline): number {
    return 79 + this.getStorylineLinePosition(storyline) * 28;
  }

  getCardStorylinePosition(card: Card): number {
    // Find which storyline this card belongs to
    const storyline = this.storylines.find(s => s.cards.some(c => c._id === card._id));
    if (!storyline) return 50; // Default to center if not found
    return this.getStorylineLinePosition(storyline);
  }

  getVisibleCards(): {
    card: Card;
    storylineId: string;
    timePosition: number;
    left: number;
    color: string;
  }[] {
    const visibleCards: {
      card: Card;
      storylineId: string;
      timePosition: number;
      left: number;
      color: string;
    }[] = [];

    this.storylines.forEach(storyline => {
      // Group cards by their time position to handle overlaps
      const cardsByTime = new Map<number, Card[]>();

      storyline.cards.forEach(card => {
        const timePosition = this.getCardPosition(card);
        if (timePosition >= 0) {
          if (!cardsByTime.has(timePosition)) {
            cardsByTime.set(timePosition, []);
          }
          cardsByTime.get(timePosition)!.push(card);
        }
      });

      // Add cards with slight horizontal offset for overlapping cards
      cardsByTime.forEach((cards, timePosition) => {
        cards.forEach((card, index) => {
          const horizontalOffset = index > 0 ? index * 2 : 0; // 2px offset for overlapping cards
          visibleCards.push({
            card,
            storylineId: storyline.id,
            timePosition,
            left: this.getStorylineCenter(storyline) + horizontalOffset,
            color: storyline.color || '#CCCCCC',
          });
        });
      });
    });

    return visibleCards;
  }

  getVisibleMarkers(): TimelineMarker[] {
    const now = Date.now();
    const markers: TimelineMarker[] = [];

    this.storylines.forEach(storyline => {
      const markersByTime = new Map<number, TimelineMarker[]>();
      const addMarker = (card: Card, type: TimelineMarkerType, value: Date | string | null) => {
        if (!value) return;
        const date = new Date(value);
        if (date.getTime() <= now) return; // Only upcoming ones

        const timePosition = this.getTimePosition(date);
        if (timePosition < 0) return;

        const cardTime = new Date(card.timestamp).getTime();
        const cardTimePosition =
          cardTime < this.fromDate.getTime()
            ? 0
            : cardTime > this.toDate.getTime()
              ? 100
              : this.getCardPosition(card);

        const marker: TimelineMarker = {
          card,
          storylineId: storyline.id,
          type,
          date,
          timePosition,
          cardTimePosition,
          left: this.getStorylineCenter(storyline),
          color: storyline.color || '#CCCCCC',
        };
        if (!markersByTime.has(timePosition)) markersByTime.set(timePosition, []);
        markersByTime.get(timePosition)!.push(marker);
      };

      storyline.cards.forEach(card => {
        if (!card.reminder_acknowledged) addMarker(card, 'reminder', card.reminder_date);
        if (card.status !== 'done') addMarker(card, 'deadline', card.deadline);
      });

      // Same slight horizontal offset as overlapping cards
      markersByTime.forEach(sameTimeMarkers => {
        sameTimeMarkers.forEach((marker, index) => {
          marker.left += index * 2;
          markers.push(marker);
        });
      });
    });

    return markers;
  }

  // The visible cards and markers are rebuilt on every change detection: without stable
  // keys, ngFor recreates their elements under the cursor, which swallows clicks and
  // mouseleave events
  trackByCard(_index: number, cardData: { card: Card; storylineId: string }): string {
    return `${cardData.storylineId}-${cardData.card._id}`;
  }

  trackByMarker(_index: number, marker: TimelineMarker): string {
    return `${marker.storylineId}-${marker.card._id}-${marker.type}`;
  }

  getMarkerIcon(marker: TimelineMarker): string {
    return marker.type === 'reminder' ? 'notification' : 'calendar-today';
  }

  getMarkerTooltip(marker: TimelineMarker): string {
    const label = this.translate.instant(`timeline.${marker.type}`);
    return `${label} - ${marker.card.title} - ${this.formatDateTimeLabel(marker.date)}`;
  }

  // Time only for today, date and time otherwise
  private formatDateTimeLabel(date: Date): string {
    if (date.toDateString() === new Date().toDateString()) return this.formatTimeLabel(date);
    return `${this.formatShortDateLabel(date)} ${this.formatTimeLabel(date)}`;
  }

  hasStorylineVisibleCards(storyline: Storyline): boolean {
    return storyline.cards.some(card => {
      const cardTime = new Date(card.timestamp).getTime();
      return cardTime >= this.fromDate.getTime() && cardTime <= this.toDate.getTime();
    });
  }

  isStorylineStartVisible(storyline: Storyline): boolean {
    const startPosition = this.getStorylineStartHeightPercentage(storyline);
    return startPosition > 0;
  }

  getAdjustedStorylineStartHeightPercentage(storyline: Storyline): number {
    const startPosition = this.getStorylineStartHeightPercentage(storyline);
    // If start is visible, reduce the top position slightly to extend the line below the badge
    if (this.isStorylineStartVisible(storyline)) {
      return Math.max(0, startPosition);
    }
    return startPosition;
  }

  getVisibleCompletedPassings(): {
    passing: CompletedPassing;
    timePosition: number;
  }[] {
    return this.completedPassings
      .map(passing => {
        const passingTime = new Date(passing.completed_at).getTime();

        if (passingTime >= this.fromDate.getTime() && passingTime <= this.toDate.getTime()) {
          const timePosition = ((passingTime - this.fromDate.getTime()) / this.range) * 100;
          return {
            passing,
            timePosition,
          };
        }
        return null;
      })
      .filter((item): item is { passing: CompletedPassing; timePosition: number } => item !== null);
  }

  getPassingTooltip(passing: CompletedPassing): string {
    const time = this.formatTimeLabel(new Date(passing.completed_at));
    return `${this.translate.instant('timeline.shiftHandover')} - ${time}`;
  }

  shiftDate(direction: 'up' | 'down', target: 'from' | 'to'): void {
    let offset = direction === 'up' ? -1 : 1;
    const date = target === 'from' ? this.fromDate : this.toDate;
    const newDate = new Date(date);
    newDate.setHours(newDate.getHours() + offset);

    if (target === 'from') this.fromDateChange.emit(newDate);
    else this.toDateChange.emit(newDate);
  }

  // Scales zoom strength to how zoomed out the timeline currently is, so a single
  // button click has a comparable effect to a single wheel tick at that zoom level.
  private getZoomMultiplier(): number {
    const daysShown = this.range / (24 * 60 * 60 * 1000);
    return Math.max(1, Math.floor(daysShown));
  }

  zoomIn(strength: number = this.getZoomMultiplier()): void {
    // Prevent zooming in if already at minimum range
    if (this.range <= this.minRangeMs) return;
    const newFromDate = new Date(this.fromDate);
    const newToDate = new Date(this.toDate);
    newFromDate.setHours(newFromDate.getHours() + strength);
    newToDate.setHours(newToDate.getHours() - strength);
    this.fromDateChange.emit(newFromDate);
    this.toDateChange.emit(newToDate);
  }

  zoomOut(strength: number = this.getZoomMultiplier()): void {
    // Prevent zooming out if already at maximum range
    if (this.range >= this.maxRangeMs) return;
    const newFromDate = new Date(this.fromDate);
    const newToDate = new Date(this.toDate);
    newFromDate.setHours(newFromDate.getHours() - strength);
    newToDate.setHours(newToDate.getHours() + strength);
    this.fromDateChange.emit(newFromDate);
    this.toDateChange.emit(newToDate);
  }

  shiftTimeline(direction: 'up' | 'down', strength: number = this.getZoomMultiplier()): void {
    const offset = direction === 'up' ? -strength : strength;
    const newFromDate = new Date(this.fromDate);
    const newToDate = new Date(this.toDate);
    newFromDate.setHours(newFromDate.getHours() + offset);
    newToDate.setHours(newToDate.getHours() + offset);
    this.fromDateChange.emit(newFromDate);
    this.toDateChange.emit(newToDate);
  }

  onTimelineWheel(event: WheelEvent): void {
    event.preventDefault();
    const direction = event.deltaY > 0 ? 'down' : 'up';
    const wheelStrength = Math.max(1, Math.floor(Math.abs(event.deltaY) / 100));
    const strength = wheelStrength * this.getZoomMultiplier();

    if (event.shiftKey || event.ctrlKey) {
      if (direction === 'down') this.zoomOut(strength);
      else this.zoomIn(strength);
    } else this.shiftTimeline(direction, strength);
  }

  betterShiftDate(event: MouseEvent, direction: 'up' | 'down', target: 'from' | 'to'): void {
    // If shift key is pressed, shift both dates
    // Otherwise, shift only the specific date by 1 hour

    // If ctrl key is pressed, shift by 1 day
    let offset = direction === 'up' ? -1 : 1;
    if (event.ctrlKey) offset *= 24;

    if (event.shiftKey) {
      const newFromDate = new Date(this.fromDate);
      const newToDate = new Date(this.toDate);
      newFromDate.setHours(newFromDate.getHours() + offset);
      newToDate.setHours(newToDate.getHours() + offset);
      this.fromDateChange.emit(newFromDate);
      this.toDateChange.emit(newToDate);
    } else {
      const date = target === 'from' ? this.fromDate : this.toDate;
      const newDate = new Date(date);
      newDate.setHours(newDate.getHours() + offset);

      if (target === 'from') this.fromDateChange.emit(newDate);
      else this.toDateChange.emit(newDate);
    }
  }

  openFromDateAdjustment(): void {
    const dialogRef = this.dialog.open(TimelineAdjustmentDialogComponent, {
      data: {
        date: this.fromDate,
        isEndDate: false,
        getCurrentShiftTimes: () => this.shiftTimesService.getCurrentShiftTimes(),
      },
      width: '500px',
    });

    dialogRef.afterClosed().subscribe((adjustedDate: Date | null) => {
      if (!adjustedDate) return;
      const minDate = new Date(this.toDate.getTime() - this.maxRangeMs);
      this.fromDateChange.emit(adjustedDate < minDate ? minDate : adjustedDate);
    });
  }

  openToDateAdjustment(): void {
    const dialogRef = this.dialog.open(TimelineAdjustmentDialogComponent, {
      data: {
        date: this.toDate,
        isEndDate: true,
        getCurrentShiftTimes: () => this.shiftTimesService.getCurrentShiftTimes(),
      },
      width: '500px',
    });

    dialogRef.afterClosed().subscribe((adjustedDate: Date | null) => {
      if (!adjustedDate) return;
      const maxDate = new Date(this.fromDate.getTime() + this.maxRangeMs);
      this.toDateChange.emit(adjustedDate > maxDate ? maxDate : adjustedDate);
    });
  }

  resetDate(): void {
    const { fromDate, toDate } = this.shiftTimesService.getCurrentShiftTimes();
    this.fromDateChange.emit(fromDate);
    this.toDateChange.emit(toDate);
  }

  onTimelineFilterToggle(event: any): void {
    this.enableTimelineFilterChange.emit(event.checked);
  }
}
