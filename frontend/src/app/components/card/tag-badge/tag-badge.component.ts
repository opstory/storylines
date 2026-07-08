import { Component, Input } from '@angular/core';
import { TagComponent } from '@design-system-rte/angular';

@Component({
  selector: 'app-tag-badge',
  standalone: true,
  imports: [TagComponent],
  templateUrl: './tag-badge.component.html',
  styleUrl: './tag-badge.component.scss',
})
export class TagBadgeComponent {
  @Input() tag!: string;
}
