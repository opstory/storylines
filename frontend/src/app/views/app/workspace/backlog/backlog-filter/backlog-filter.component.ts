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
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { SharedMaterialModule } from '../../../../../shared/shared-material.module';
import {
  BacklogFilter,
  BacklogSortBy,
  buildDynamicCollectionFilters,
  defaultBacklogFilter,
  DynamicCollectionFilters,
} from '../../../../../models/backlog-filter';
import { Card, CardStatus, CardSourceFilterValue, CardType } from '../../../../../models/card';
import {
  CARD_STATUS_OPTIONS,
  CARD_SOURCE_OPTIONS,
  CARD_TYPE_OPTIONS,
  CARD_SORT_OPTIONS,
  sortDirectionLabelKeys,
} from '../../../../../models/filter-options';
import { Collection } from '../../../../../models/organizations';
import { AuthService } from '../../../../../services/auth.service';
import { CardsService } from '../../../../../services/cards.service';
import { CollectionService } from '../../../../../services/collections.service';
import { BacklogFilterService } from '../../../../../services/backlog-filter.service';
import {
  CreateCollectionDialogComponent,
  CreateCollectionDialogResult,
} from '../../../../../components/create-collection-dialog/create-collection-dialog.component';
import {
  FilterableSelectComponent,
  FilterableSelectOption,
} from '../../../../../components/filterable-select/filterable-select.component';

@Component({
  selector: 'app-backlog-filter',
  imports: [CommonModule, SharedMaterialModule, ReactiveFormsModule, FilterableSelectComponent],
  templateUrl: './backlog-filter.component.html',
  styleUrl: './backlog-filter.component.scss',
})
export class BacklogFilterComponent implements OnInit, OnChanges, OnDestroy {
  @Input() cards: Card[] = [];
  @Input() filteredCards: Card[] = [];
  @Input() defaultSortBy: BacklogSortBy = 'timestamp';
  @Input() defaultSortDirection: 'asc' | 'desc' = 'desc';
  // Seeds the form on init, e.g. with filters restored from the URL. Search text
  // is excluded: it's seeded separately, directly in BacklogFilterService.
  @Input() initialFilter: BacklogFilter | null = null;
  @Output() filterChange = new EventEmitter<BacklogFilter>();
  @Output() exportRequest = new EventEmitter<Card[]>();

  filterForm: FormGroup;
  isExpanded = false;
  currentUser: string | null = null;
  private searchTextSubscription?: Subscription;

  // Available filter options (computed from cards)
  availableCollections: Collection[] = [];
  tagOptions: FilterableSelectOption<string>[] = [];
  userOptions: FilterableSelectOption<string>[] = [];

  // Status filter options
  statusOptions: { value: CardStatus; labelKey: string }[] = CARD_STATUS_OPTIONS;

  // Card type filter options
  typeOptions: { value: CardType; labelKey: string }[] = CARD_TYPE_OPTIONS;

  // Source filter options
  sourceOptions: { value: CardSourceFilterValue; labelKey: string }[] = CARD_SOURCE_OPTIONS;

  // Sort options
  sortOptions: { value: BacklogSortBy; labelKey: string }[] = CARD_SORT_OPTIONS;

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private CardsService: CardsService,
    private collectionService: CollectionService,
    private backlogFilterService: BacklogFilterService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar,
    private translate: TranslateService
  ) {
    this.filterForm = this.fb.group({
      collection_ids: [[]],
      tags: [[]],
      dateStart: [null],
      dateEnd: [null],
      source: [[]],
      withReminder: [null],
      isUnread: [null],
      user: [null],
      status: [[]],
      types: [[]],
      sortBy: [this.defaultSortBy],
      sortDirection: [this.defaultSortDirection],
    });
  }

  get ascendingLabelKey(): string {
    return sortDirectionLabelKeys(this.filterForm.value.sortBy).asc;
  }

  get descendingLabelKey(): string {
    return sortDirectionLabelKeys(this.filterForm.value.sortBy).desc;
  }

  ngOnInit() {
    // Seed the form from initialFilter (e.g. restored from the URL) where set,
    // falling back to the plain defaults otherwise (inputs are set after the
    // constructor but before ngOnInit). Quiet, since the parent already holds
    // this exact value as its current filter.
    const seed = this.initialFilter;
    this.filterForm.patchValue(
      {
        collection_ids: seed?.collection_ids ?? [],
        tags: seed?.tags ?? [],
        dateStart: seed?.dateRange.start ?? null,
        dateEnd: seed?.dateRange.end ?? null,
        source: seed?.source ?? [],
        withReminder: seed?.withReminder ?? null,
        isUnread: seed?.isUnread ?? null,
        user: seed?.user ?? null,
        status: seed?.status ?? [],
        types: seed?.types ?? [],
        sortBy: seed?.sortBy ?? this.defaultSortBy,
        sortDirection: seed?.sortDirection ?? this.defaultSortDirection,
      },
      { emitEvent: false }
    );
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
    // Registered before the form-wide subscription so the adjusted direction is
    // already in the form value by the time the filter is emitted
    this.filterForm.get('sortBy')!.valueChanges.subscribe((sortBy: BacklogSortBy) => {
      // Sorting by deadline is only useful with the closest deadline on top
      if (sortBy === 'deadline')
        this.filterForm.patchValue({ sortDirection: 'asc' }, { emitEvent: false });
    });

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
      types: this.filterForm.value.types || [],
      source: this.filterForm.value.source || [],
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
    this.tagOptions = [
      ...new Set(
        this.cards.flatMap(card => card.tags || []).filter(tag => tag !== null && tag !== undefined)
      ),
    ].map(tag => ({ value: tag, label: tag }));

    // Extract unique users
    this.userOptions = [
      ...new Set(
        this.cards
          .map(card => card.user_id)
          .filter((userId): userId is string => userId !== null && userId !== undefined)
      ),
    ].map(userId => ({ value: userId, label: userId }));
  }

  clearFilters() {
    this.filterForm.patchValue({
      collection_ids: [],
      tags: [],
      dateStart: null,
      dateEnd: null,
      source: [],
      withReminder: null,
      isUnread: null,
      user: null,
      status: [],
      types: [],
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
      (values.source && values.source.length > 0) ||
      values.withReminder !== null ||
      values.isUnread !== null ||
      values.user ||
      (values.status && values.status.length > 0) ||
      (values.types && values.types.length > 0) ||
      values.sortBy !== this.defaultSortBy ||
      values.sortDirection !== this.defaultSortDirection
    );
  }

  setMyFilter() {
    if (this.currentUser) this.filterForm.patchValue({ user: this.currentUser });
  }

  isCurrentUserAvailable(): boolean {
    return !!this.currentUser && this.userOptions.some(option => option.value === this.currentUser);
  }

  // Dynamic collections don't support filtering by collection (that would be
  // circular), so collection_ids is dropped when converting from the backlog filter.
  // The current sort is kept: it becomes the collection's display order.
  private buildDynamicCollectionFiltersFromCurrent(): DynamicCollectionFilters {
    const values = this.filterForm.value;
    return buildDynamicCollectionFilters({
      ...values,
      titleContains: this.backlogFilterService.getSearchText(),
    });
  }

  canCreateDynamicCollectionFromFilters(): boolean {
    return this.backlogFilterService.hasActiveDynamicFilters(
      this.buildDynamicCollectionFiltersFromCurrent()
    );
  }

  openCreateDynamicCollectionDialog(): void {
    const dialogRef = this.dialog.open(CreateCollectionDialogComponent, {
      width: '480px',
      data: {
        existingCollections: this.collectionService.getCollections(),
        initialFilters: this.buildDynamicCollectionFiltersFromCurrent(),
      },
    });

    dialogRef.afterClosed().subscribe(async (result: CreateCollectionDialogResult) => {
      if (result?.name && this.CardsService.workspaceId) {
        try {
          await this.collectionService.createCollection(
            this.CardsService.workspaceId,
            result.name,
            result.isDynamic ? { filters: result.filters! } : undefined
          );
          this.snackBar.open(
            this.translate.instant('collections.createSuccess', { name: result.name }),
            this.translate.instant('common.close'),
            { duration: 3000 }
          );
        } catch (error) {
          this.snackBar.open(
            this.translate.instant('collections.createError'),
            this.translate.instant('common.close'),
            { duration: 3000 }
          );
        }
      }
    });
  }
}
