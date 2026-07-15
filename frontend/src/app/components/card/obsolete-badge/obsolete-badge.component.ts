import { Component } from '@angular/core';
import { TagComponent } from '@design-system-rte/angular';

@Component({
  selector: 'app-obsolete-badge',
  standalone: true,
  imports: [TagComponent],
  templateUrl: './obsolete-badge.component.html',
  styleUrl: './obsolete-badge.component.scss',
})
export class ObsoleteBadgeComponent {}
