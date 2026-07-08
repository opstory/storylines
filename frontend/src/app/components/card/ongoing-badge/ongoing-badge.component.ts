import { Component } from '@angular/core';
import { TagComponent } from '@design-system-rte/angular';

@Component({
  selector: 'app-ongoing-badge',
  standalone: true,
  imports: [TagComponent],
  templateUrl: './ongoing-badge.component.html',
  styleUrl: './ongoing-badge.component.scss',
})
export class OngoingBadgeComponent {}
