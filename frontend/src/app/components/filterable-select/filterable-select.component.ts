import { Component, ElementRef, Input, OnChanges, SimpleChanges, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormControl, ReactiveFormsModule } from '@angular/forms';
import { BehaviorSubject, Observable, combineLatest } from 'rxjs';
import { map, startWith } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';
import { SharedMaterialModule } from '../../shared/shared-material.module';

export interface FilterableSelectOption<T = unknown> {
  value: T;
  // Either a literal label (e.g. a tag or user name) or a translation key
  // (e.g. a card type) - whichever the option needs.
  label?: string;
  labelKey?: string;
}

// Keys that must reach mat-select's key manager so arrow/enter/escape keep
// navigating and closing the panel while the user is typing in the search box.
const PROPAGATED_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab']);

// A mat-select whose panel is sorted alphabetically and has a text input to
// filter the (potentially long) option list. Used wherever a filter dropdown
// needs both, instead of duplicating sorting/filtering per host component.
@Component({
  selector: 'app-filterable-select',
  imports: [CommonModule, ReactiveFormsModule, SharedMaterialModule],
  templateUrl: './filterable-select.component.html',
  styleUrl: './filterable-select.component.scss',
})
export class FilterableSelectComponent implements OnChanges {
  @Input({ required: true }) label!: string;
  @Input({ required: true }) control!: AbstractControl;
  @Input() options: FilterableSelectOption[] = [];
  @Input() multiple = false;
  @Input() icon?: string;
  // Pinned, unfiltered option shown above the list (e.g. "All users") - single-select only
  @Input() allOptionLabel: string | null = null;
  @Input() searchPlaceholder = '';
  @Input() noResultsLabel = '';

  @ViewChild('searchInput') private searchInputRef?: ElementRef<HTMLInputElement>;

  searchControl = new FormControl('');
  filteredOptions$: Observable<FilterableSelectOption[]>;

  private optionsSubject = new BehaviorSubject<FilterableSelectOption[]>([]);

  constructor(private translate: TranslateService) {
    this.filteredOptions$ = combineLatest([
      this.optionsSubject,
      this.searchControl.valueChanges.pipe(startWith('')),
      this.translate.onLangChange.pipe(startWith(null)),
    ]).pipe(map(([options, search]) => this.sortAndFilter(options, search || '')));
  }

  get formControl(): FormControl {
    return this.control as FormControl;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['options']) this.optionsSubject.next(this.options || []);
  }

  displayLabel(option: FilterableSelectOption): string {
    return option.labelKey ? this.translate.instant(option.labelKey) : option.label || '';
  }

  onSearchKeydown(event: KeyboardEvent): void {
    if (!PROPAGATED_KEYS.has(event.key)) event.stopPropagation();
  }

  onOpenedChange(opened: boolean): void {
    if (opened) {
      setTimeout(() => this.searchInputRef?.nativeElement.focus());
    } else {
      this.searchControl.setValue('', { emitEvent: false });
    }
  }

  private sortAndFilter(
    options: FilterableSelectOption[],
    search: string
  ): FilterableSelectOption[] {
    const term = search.trim().toLowerCase();
    return options
      .map(option => ({ option, label: this.displayLabel(option) }))
      .filter(({ label }) => !term || label.toLowerCase().includes(term))
      .sort((a, b) => a.label.localeCompare(b.label))
      .map(({ option }) => option);
  }
}
