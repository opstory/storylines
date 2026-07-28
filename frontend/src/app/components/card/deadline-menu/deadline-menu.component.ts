import { Component, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatMenu } from '@angular/material/menu';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { Card } from '../../../models/card';
import {
  combineDateAndTime,
  DeadlineUnit,
  formatTimeOfDay,
  nextDeadline,
} from '../../../utils/deadline';

export interface DeadlinePreset {
  labelKey: string;
  unit: DeadlineUnit;
  date: Date;
}

/**
 * Picks a todo card's deadline: quick presets that jump to the next minute,
 * hour, day, month or year, plus a calendar and time field for anything else.
 * Deadlines are exact moments, precise to the minute.
 */
@Component({
  selector: 'app-deadline-menu',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedMaterialModule],
  templateUrl: './deadline-menu.component.html',
  styleUrl: './deadline-menu.component.scss',
})
export class DeadlineMenuComponent implements OnInit {
  @Input() card!: Card;
  @Output() deadlineSet = new EventEmitter<Date>();
  @Output() deadlineCleared = new EventEmitter<void>();

  @ViewChild('menu', { static: true }) menu!: MatMenu;

  // Staged values for the calendar + time field, applied only on "Set"
  customDate: Date | null = null;
  customTime: string = '';

  private cachedPresets: DeadlinePreset[] = [];
  private cachedPresetsMinute: number | null = null;

  ngOnInit(): void {
    this.resetCustomValues();

    // The menu content is lazy, so it is rebuilt on each open; re-seed the
    // staged values on close so the next open starts from the card again
    this.menu.closed.subscribe(() => this.resetCustomValues());
  }

  private resetCustomValues(): void {
    this.customDate = this.card.deadline ? new Date(this.card.deadline) : null;
    // With no deadline yet, default to the current time of day so picking only
    // a date gives a predictable result
    this.customTime = formatTimeOfDay(this.card.deadline ?? new Date());
  }

  /**
   * Cached per minute: the array identity has to stay stable so *ngFor doesn't
   * re-render on every change detection, but the previewed dates move with the
   * clock (the "next minute" preset changes every 60s).
   */
  get presets(): DeadlinePreset[] {
    const now = new Date();
    const currentMinute = now.setSeconds(0, 0);

    if (this.cachedPresetsMinute !== currentMinute) {
      this.cachedPresetsMinute = currentMinute;
      this.cachedPresets = [
        { labelKey: 'deadlines.nextMinute', unit: 'minute', date: nextDeadline('minute') },
        { labelKey: 'deadlines.nextHour', unit: 'hour', date: nextDeadline('hour') },
        { labelKey: 'deadlines.nextDay', unit: 'day', date: nextDeadline('day') },
        { labelKey: 'deadlines.nextMonth', unit: 'month', date: nextDeadline('month') },
        { labelKey: 'deadlines.nextYear', unit: 'year', date: nextDeadline('year') },
      ];
    }

    return this.cachedPresets;
  }

  /** What "Set" would apply, shown next to the button. */
  get customPreview(): Date {
    return combineDateAndTime(this.customDate ?? new Date(), this.customTime);
  }

  onSelectPreset(preset: DeadlinePreset): void {
    // Recomputed on click rather than reused: the menu may have sat open a while
    this.deadlineSet.emit(nextDeadline(preset.unit));
  }

  onCustomDateChange(date: Date | null): void {
    this.customDate = date;
  }

  onSetCustom(): void {
    this.deadlineSet.emit(this.customPreview);
  }

  onClearDeadline(): void {
    this.deadlineCleared.emit();
  }
}
