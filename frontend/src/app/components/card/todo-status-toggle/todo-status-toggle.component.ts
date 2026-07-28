import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslateModule } from '@ngx-translate/core';
import { IconComponent as RteIconComponent } from '@design-system-rte/angular';
import { CardStatus } from '../../../models/card';
import { CARD_STATUS_ICONS } from '../../../models/filter-options';

/**
 * A todo card's status, shown as a checkbox to the left of its title:
 * empty box while ongoing, ticked once done, hourglass when expired.
 * Clicking it toggles between ongoing and done — expired is only set from the menu.
 */
@Component({
  selector: 'app-todo-status-toggle',
  standalone: true,
  imports: [CommonModule, MatTooltipModule, TranslateModule, RteIconComponent],
  template: `
    <button
      type="button"
      class="todo-status-toggle"
      [class.done]="status === 'done'"
      [class.expired]="status === 'expired'"
      [attr.aria-label]="statusLabelKey | translate"
      [attr.aria-pressed]="status === 'done'"
      [matTooltip]="tooltipKey | translate"
      (click)="onToggle($event)"
    >
      <rte-icon [name]="icon" [size]="20" appearance="filled"></rte-icon>
    </button>
  `,
  styles: [
    `
      .todo-status-toggle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
        padding: 0;
        border: none;
        background: none;
        cursor: pointer;
        color: var(--content-secondary);
        border-radius: 4px;

        &:hover {
          color: var(--content-primary);
          background: var(--background-hover);
        }

        &:focus-visible {
          outline: 2px solid var(--border-focus, var(--content-primary));
          outline-offset: 1px;
        }

        &.done {
          color: var(--chart-category-4);
        }

        &.expired {
          color: var(--content-tertiary);
        }
      }
    `,
  ],
})
export class TodoStatusToggleComponent {
  @Input() status: CardStatus = 'ongoing';
  @Output() statusChange = new EventEmitter<CardStatus>();

  get icon(): string {
    return CARD_STATUS_ICONS[this.status];
  }

  get statusLabelKey(): string {
    switch (this.status) {
      case 'done':
        return 'cards.menu.statusDone';
      case 'expired':
        return 'cards.menu.statusExpired';
      default:
        return 'cards.menu.statusOngoing';
    }
  }

  get tooltipKey(): string {
    return this.status === 'done' ? 'cards.markAsOngoing' : 'cards.markAsDone';
  }

  onToggle(event: MouseEvent): void {
    // The card itself opens on click, so the toggle must not bubble
    event.stopPropagation();
    this.statusChange.emit(this.status === 'done' ? 'ongoing' : 'done');
  }
}
