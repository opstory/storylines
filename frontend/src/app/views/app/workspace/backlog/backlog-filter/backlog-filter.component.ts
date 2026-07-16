import {
  Component,
  EventEmitter,
  Input,
  Output,
  OnInit,
  OnChanges,
  OnDestroy,
} from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Observable, map, combineLatest, BehaviorSubject, Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../../../../shared/shared-material.module';
import { BacklogFilter, defaultBacklogFilter } from '../../../../../models/backlog-filter';
import { Card, CardStatus, CardSourceType } from '../../../../../models/card';
import { Collection } from '../../../../../models/organizations';
import { AuthService } from '../../../../../services/auth.service';
import { CardsService } from '../../../../../services/cards.service';
import { CollectionService } from '../../../../../services/collections.service';
import { BacklogFilterService } from '../../../../../services/backlog-filter.service';

@Component({
  selector: 'app-backlog-filter',
  imports: [CommonModule, SharedMaterialModule, ReactiveFormsModule],
  templateUrl: './backlog-filter.component.html',
  styleUrl: './backlog-filter.component.scss',
})
export class BacklogFilterComponent implements OnInit, OnChanges, OnDestroy {
  @Input() cards: Card[] = [];
  @Input() filteredCards: Card[] = [];
  @Input() defaultSortBy: string = 'timestamp';
  @Input() defaultSortDirection: 'asc' | 'desc' = 'desc';
  @Output() filterChange = new EventEmitter<BacklogFilter>();
  @Output() exportRequest = new EventEmitter<Card[]>();

  filterForm: FormGroup;
  isExpanded = false;
  currentUser: string | null = null;
  private searchTextSubscription?: Subscription;

  // Available filter options (computed from cards)
  availableCollections: Collection[] = [];
  availableTags: string[] = [];
  availableUsers: string[] = [];

  // Status filter options
  statusOptions: { value: CardStatus; labelKey: string }[] = [
    { value: 'ongoing', labelKey: 'cards.menu.statusOngoing' },
    { value: 'done', labelKey: 'cards.menu.statusDone' },
    { value: 'obsolete', labelKey: 'cards.menu.statusObsolete' },
  ];

  // Card type (source) filter options
  cardTypeOptions: { value: CardSourceType; labelKey: string }[] = [
    { value: 'manual', labelKey: 'backlogFilter.cardTypeManual' },
    { value: 'mockup', labelKey: 'backlogFilter.cardTypeMockup' },
    { value: 'data', labelKey: 'backlogFilter.cardTypeData' },
    { value: 'smart_pen', labelKey: 'backlogFilter.cardTypeSmartPen' },
  ];

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private CardsService: CardsService,
    private collectionService: CollectionService,
    private backlogFilterService: BacklogFilterService
  ) {
    this.filterForm = this.fb.group({
      collection_ids: [[]],
      tags: [[]],
      dateStart: [null],
      dateEnd: [null],
      cardTypes: [[]],
      withReminder: [null],
      isUnread: [null],
      user: [null],
      status: [[]],
      sortBy: [this.defaultSortBy],
      sortDirection: [this.defaultSortDirection],
    });
  }

  ngOnInit() {
    // Update form with input values (inputs are set after constructor but before ngOnInit)
    this.filterForm.patchValue({
      sortBy: this.defaultSortBy,
      sortDirection: this.defaultSortDirection,
    });
    this.loadUserInfo();
    this.updateAvailableOptions();
    this.setupFormSubscription();

    // Subscribe to search text from service
    this.searchTextSubscription = this.backlogFilterService.searchText$.subscribe(() => {
      this.emitFilterChange();
    });
  }

  ngOnDestroy(): void {
    this.searchTextSubscription?.unsubscribe();
  }

  private async loadUserInfo() {
    try {
      const userInfo = await this.authService.getUserInfo();
      this.currentUser = userInfo?.username || null;
    } catch (error) {
      console.warn('Could not load user info:', error);
    }
  }

  ngOnChanges() {
    this.updateAvailableOptions();
  }

  private setupFormSubscription() {
    this.filterForm.valueChanges.subscribe(() => {
      this.emitFilterChange();
    });

    // Wait for both cards and collections to be loaded before updating filter options
    combineLatest([this.CardsService.cards$, this.collectionService.collections$]).subscribe({
      next: ([cards, collections]) => {
        // Update options when we have cards data
        if (cards.length > 0) this.updateAvailableOptions();
      },
    });
  }

  private emitFilterChange(): void {
    const filter: BacklogFilter = {
      searchText: this.backlogFilterService.getSearchText(),
      collection_ids: this.filterForm.value.collection_ids || [],
      tags: this.filterForm.value.tags || [],
      dateRange: {
        start: this.filterForm.value.dateStart,
        end: this.filterForm.value.dateEnd,
      },
      withReminder: this.filterForm.value.withReminder,
      isUnread: this.filterForm.value.isUnread,
      user: this.filterForm.value.user,
      status: this.filterForm.value.status || [],
      cardTypes: this.filterForm.value.cardTypes || [],
      sortBy: this.filterForm.value.sortBy || this.defaultSortBy,
      sortDirection: this.filterForm.value.sortDirection || this.defaultSortDirection,
    };
    this.filterChange.emit(filter);
  }

  private updateAvailableOptions() {
    if (!this.cards.length) return;

    // Extract unique collections
    this.availableCollections = [...new Set(this.cards.map(card => card.collection_id))]
      .filter(id => id !== null && id !== undefined)
      .map(id => {
        const name = this.collectionService.getCollectionNameById(id);
        return name ? { _id: id, name } : null;
      })
      .filter((card): card is Collection => card !== null)
      .sort((a, b) => a!.name.localeCompare(b!.name));

    // Extract unique tags
    this.availableTags = [
      ...new Set(
        this.cards.flatMap(card => card.tags || []).filter(tag => tag !== null && tag !== undefined)
      ),
    ].sort();

    // Extract unique users
    this.availableUsers = [
      ...new Set(
        this.cards
          .map(card => card.user_id)
          .filter(userId => userId !== null && userId !== undefined)
      ),
    ].sort();
  }

  clearFilters() {
    this.filterForm.patchValue({
      collection_ids: [],
      tags: [],
      dateStart: null,
      dateEnd: null,
      cardTypes: [],
      withReminder: null,
      isUnread: null,
      user: null,
      status: [],
      sortBy: this.defaultSortBy,
      sortDirection: this.defaultSortDirection,
    });
    // Clear search text in service
    this.backlogFilterService.setSearchText('');
  }

  toggleExpanded() {
    this.isExpanded = !this.isExpanded;
  }

  hasActiveFilters(): boolean {
    const values = this.filterForm.value;
    const searchText = this.backlogFilterService.getSearchText();
    return !!(
      searchText ||
      (values.collection_ids && values.collection_ids.length > 0) ||
      (values.tags && values.tags.length > 0) ||
      values.dateStart ||
      values.dateEnd ||
      (values.cardTypes && values.cardTypes.length > 0) ||
      values.withReminder !== null ||
      values.isUnread !== null ||
      values.user ||
      (values.status && values.status.length > 0) ||
      values.sortBy !== this.defaultSortBy ||
      values.sortDirection !== this.defaultSortDirection
    );
  }

  setMyFilter() {
    if (this.currentUser) this.filterForm.patchValue({ user: this.currentUser });
  }
}
