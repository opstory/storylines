import { Component, Input, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { CardsService } from '../../services/cards.service';
import { CardStatus, CardSourceType } from '../../models/card';
import { CARD_STATUS_OPTIONS, CARD_SOURCE_OPTIONS } from '../../models/filter-options';

// Renders the filter fields (tags, status, source, user, reminder, unread, date range)
// used to define dynamic collection membership. Expects the host to own a FormGroup
// with matching control names (tags, status, source, user, withReminder, isUnread,
// dateStart, dateEnd) so it can be reused by both the create and edit dialogs.
@Component({
  selector: 'app-dynamic-collection-filters-fields',
  imports: [CommonModule, SharedMaterialModule, ReactiveFormsModule],
  templateUrl: './dynamic-collection-filters-fields.component.html',
  styleUrl: './dynamic-collection-filters-fields.component.scss',
})
export class DynamicCollectionFiltersFieldsComponent implements OnInit, OnDestroy {
  @Input({ required: true }) filtersForm!: FormGroup;

  availableTags: string[] = [];
  availableUsers: string[] = [];
  statusOptions: { value: CardStatus; labelKey: string }[] = CARD_STATUS_OPTIONS;
  sourceOptions: { value: CardSourceType; labelKey: string }[] = CARD_SOURCE_OPTIONS;

  private cardsSubscription?: Subscription;

  constructor(private cardsService: CardsService) {}

  ngOnInit(): void {
    this.cardsSubscription = this.cardsService.cards$.subscribe(cards => {
      this.availableTags = [
        ...new Set(cards.flatMap(card => card.tags || []).filter(tag => !!tag)),
      ].sort();
      this.availableUsers = [
        ...new Set(cards.map(card => card.user_id).filter((userId): userId is string => !!userId)),
      ].sort();
    });
  }

  ngOnDestroy(): void {
    this.cardsSubscription?.unsubscribe();
  }
}
