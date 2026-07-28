import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TagComponent } from '@design-system-rte/angular';
import { TranslateModule } from '@ngx-translate/core';
import { MatTooltipModule } from '@angular/material/tooltip';

/**
 * Shows a todo card's deadline. Turns red once the deadline day is over and the
 * card is still ongoing — the status itself is never changed automatically.
 */
@Component({
  selector: 'app-deadline-badge',
  standalone: true,
  imports: [CommonModule, TagComponent, TranslateModule, MatTooltipModule],
  templateUrl: './deadline-badge.component.html',
  styleUrl: './deadline-badge.component.scss',
})
export class DeadlineBadgeComponent {
  @Input() deadline!: Date;
  @Input() overdue: boolean = false;
}
