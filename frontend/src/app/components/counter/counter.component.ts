import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BadgeDirective as RteBadgeComponent } from '@design-system-rte/angular';

@Component({
  selector: 'app-counter',
  standalone: true,
  imports: [CommonModule, RteBadgeComponent],
  templateUrl: './counter.component.html',
  styleUrls: ['./counter.component.scss'],
})
export class CounterComponent {
  @Input() set count(value: number | null | undefined) {
    this._count = value ?? 0;
  }
  get count(): number {
    return this._count;
  }
  private _count: number = 0;

  @Input() totalCount?: number;
  @Input() clearBackground: boolean = true;
  @Input() leftMargin: boolean = true;
  @Input() hideZeroCount: boolean = true;
}
