import {
  AfterViewInit,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import {
  IconComponent as RteIconComponent,
  SearchbarComponent as RteSearchbarComponent,
} from '@design-system-rte/angular';
import { KpiOption } from '../../models/kpi-config';
import { CounterComponent } from '../counter/counter.component';

@Component({
  selector: 'app-kpi-selector',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    TranslatePipe,
    RteIconComponent,
    RteSearchbarComponent,
    CounterComponent,
  ],
  templateUrl: './kpi-selector.component.html',
  styleUrl: './kpi-selector.component.scss',
})
export class KpiSelectorComponent implements OnChanges, AfterViewInit {
  @Input() baseOptions: KpiOption[] = [];
  @Input() tagOptions: KpiOption[] = [];

  @Output() toggled = new EventEmitter<KpiOption>();

  readonly inputId = 'kpi-selector-search';
  searchTerm = '';
  visibleBaseOptions: KpiOption[] = [];
  visibleTagOptions: KpiOption[] = [];

  // Tags that were selected when the list was last ordered. Selected tags are
  // listed first, but the order is only refreshed on open and on search so rows
  // don't jump under the cursor while toggling.
  private pinnedTags = new Set<string>();

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['tagOptions']?.firstChange) this.pinSelectedTags();
    this.updateVisibleOptions();
  }

  ngAfterViewInit(): void {
    document.getElementById(this.inputId)?.focus();
  }

  onSearchChange(term: string): void {
    this.searchTerm = term;
    this.pinSelectedTags();
    this.updateVisibleOptions();
  }

  // Tag configs get a new id once added, so track tags by name to keep the row (and focus) stable
  trackByOption(_: number, option: KpiOption): string {
    return option.config.type === 'tag' ? `tag:${option.config.tagName}` : option.config.id;
  }

  private pinSelectedTags(): void {
    this.pinnedTags = new Set(this.tagOptions.filter(o => o.selected).map(o => o.config.tagName!));
  }

  private updateVisibleOptions(): void {
    const term = this.searchTerm.trim().toLowerCase();
    const matches = (option: KpiOption) => option.config.label.toLowerCase().includes(term);

    this.visibleBaseOptions = this.baseOptions.filter(matches);
    // Array.sort is stable, so tags keep their incoming (alphabetical) order within each group
    this.visibleTagOptions = this.tagOptions
      .filter(matches)
      .sort(
        (a, b) =>
          Number(this.pinnedTags.has(b.config.tagName!)) -
          Number(this.pinnedTags.has(a.config.tagName!))
      );
  }
}
