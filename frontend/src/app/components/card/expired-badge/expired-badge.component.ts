import { Component } from '@angular/core';
import { TagComponent } from '@design-system-rte/angular';

@Component({
  selector: 'app-expired-badge',
  standalone: true,
  imports: [TagComponent],
  templateUrl: './expired-badge.component.html',
  styleUrl: './expired-badge.component.scss',
})
export class ExpiredBadgeComponent {}
