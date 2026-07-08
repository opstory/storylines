import { Component } from '@angular/core';
import { TagComponent } from '@design-system-rte/angular';

@Component({
  selector: 'app-high-priority-badge',
  standalone: true,
  imports: [TagComponent],
  templateUrl: './high-priority-badge.component.html',
  styleUrl: './high-priority-badge.component.scss',
})
export class HighPriorityBadgeComponent {}
