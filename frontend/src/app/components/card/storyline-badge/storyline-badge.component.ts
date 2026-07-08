import { Component, Input } from '@angular/core';
import { TagComponent } from '@design-system-rte/angular';

import { Storyline } from '../../../models/storyline';

@Component({
  selector: 'app-storyline-badge',
  standalone: true,
  imports: [TagComponent],
  templateUrl: './storyline-badge.component.html',
  styleUrl: './storyline-badge.component.scss',
})
export class StorylineBadgeComponent {
  @Input() storyline!: Storyline;
}
