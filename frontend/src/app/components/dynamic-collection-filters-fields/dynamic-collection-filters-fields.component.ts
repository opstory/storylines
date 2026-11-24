import { Component, Input, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { CardsService } from '../../services/cards.service';
import { CardStatus, CardSourceFilterValue, CardType } from '../../models/card';
import { BacklogSortBy } from '../../models/backlog-filter';
import {
  CARD_STATUS_OPTIONS,
  CARD_SOURCE_OPTIONS,
  CARD_TYPE_OPTIONS,
  CARD_SORT_OPTIONS,
  sortDirectionLabelKeys,
} from '../../models/filter-options';
import {
  FilterableSelectComponent,
  FilterableSelectOption,
} from '../filterable-select/filterable-select.component';

// Renders the filter fields (tags, type, status, source, user, reminder, unread, date
// range) used to define dynamic collection membership, plus the order the matching
// cards are listed in. Expects the host to own a FormGroup with matching control names
// (see dynamicCollectionFiltersFormConfig) so it can be reused by both the create and
// edit dialogs.
@Component({
  selector: 'app-dynamic-collection-filters-fields',
  imports: [CommonModule, SharedMaterialModule, ReactiveFormsModule, FilterableSelectComponent],
  templateUrl: './dynamic-collection-filters-fields.component.html',
  styleUrl: './dynamic-collection-filters-fields.component.scss',
})
export class DynamicCollectionFiltersFieldsComponent implements OnInit, OnDestroy {
  @Input({ required: true }) filtersForm!: FormGroup;

  tagOptions: FilterableSelectOption<string>[] = [];
  userOptions: FilterableSelectOption<string>[] = [];
  statusOptions: { value: CardStatus; labelKey: string }[] = CARD_STATUS_OPTIONS;
  typeOptions: { value: CardType; labelKey: string }[] = CARD_TYPE_OPTIONS;
  sourceOptions: { value: CardSourceFilterValue; labelKey: string }[] = CARD_SOURCE_OPTIONS;
  sortOptions: { value: BacklogSortBy; labelKey: string }[] = CARD_SORT_OPTIONS;

  private subscriptions = new Subscription();

  constructor(private cardsService: CardsService) {}

  get ascendingLabelKey(): string {
    return sortDirectionLabelKeys(this.filtersForm.value.sortBy).asc;
  }

  get descendingLabelKey(): string {
    return sortDirectionLabelKeys(this.filtersForm.value.sortBy).desc;
  }

  ngOnInit(): void {
    this.subscriptions.add(
      this.cardsService.cards$.subscribe(cards => {
        this.tagOptions = [
          ...new Set(cards.flatMap(card => card.tags || []).filter(tag => !!tag)),
        ].map(tag => ({ value: tag, label: tag }));
        this.userOptions = [
          ...new Set(
            cards.map(card => card.user_id).filter((userId): userId is string => !!userId)
          ),
        ].map(userId => ({ value: userId, label: userId }));
      })
    );

    // Sorting by deadline is only useful with the closest deadline on top
    this.subscriptions.add(
      this.filtersForm.get('sortBy')!.valueChanges.subscribe((sortBy: BacklogSortBy) => {
        if (sortBy === 'deadline')
          this.filtersForm.patchValue({ sortDirection: 'asc' }, { emitEvent: false });
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }
}
