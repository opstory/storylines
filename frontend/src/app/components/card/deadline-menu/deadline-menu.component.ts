import { Component, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatMenu } from '@angular/material/menu';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { Card } from '../../../models/card';

export interface DeadlinePreset {
  labelKey: string;
  days: number;
  date: Date;
}

/**
 * Picks a todo card's deadline: a few quick presets plus an inline calendar.
 * Deadlines are whole days, normalised to noon so the calendar day survives
 * the timezone conversions on the way to (and back from) the backend.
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

  presets: DeadlinePreset[] = [];
  // Bound to the inline calendar; kept in sync when the menu reopens
  selectedDate: Date | null = null;

  ngOnInit(): void {
    this.presets = [
      { labelKey: 'deadlines.today', days: 0, date: DeadlineMenuComponent.inDays(0) },
      { labelKey: 'deadlines.tomorrow', days: 1, date: DeadlineMenuComponent.inDays(1) },
      { labelKey: 'deadlines.nextWeek', days: 7, date: DeadlineMenuComponent.inDays(7) },
    ];
    this.selectedDate = this.card?.deadline ?? null;
  }

  /** Midday, `days` days from now — see the note on whole-day deadlines above. */
  private static inDays(days: number): Date {
    const date = new Date();
    date.setDate(date.getDate() + days);
    date.setHours(12, 0, 0, 0);
    return date;
  }

  onSelectPreset(preset: DeadlinePreset): void {
    // Rebuilt on click rather than reused: the menu may have been open past midnight
    this.deadlineSet.emit(DeadlineMenuComponent.inDays(preset.days));
  }

  onSelectDate(date: Date | null): void {
    if (!date) return;

    const deadline = new Date(date);
    deadline.setHours(12, 0, 0, 0);
    this.selectedDate = deadline;
    this.deadlineSet.emit(deadline);
  }

  onClearDeadline(): void {
    this.selectedDate = null;
    this.deadlineCleared.emit();
  }
}
