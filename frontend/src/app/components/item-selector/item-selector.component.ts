import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnInit,
  OnChanges,
  SimpleChanges,
  signal,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SharedMaterialModule } from '../../shared/shared-material.module';

export interface ItemSelectorItem {
  id: string;
  name?: string;
  displayValue?: string;
  [key: string]: any;
}

export interface ItemSelectorConfig {
  items: ItemSelectorItem[];
  selectedIds: Set<string>;
  itemType: 'storyline' | 'tag' | 'collection';
  allowMultiple: boolean;
  allowCreate: boolean;
  createItemLabel?: string;
  selectorTitle?: string;
  onCreateNewItem?: (itemName: string) => void;
  onCreateDialogOpen?: () => void;
  getItemDisplay?: (item: ItemSelectorItem) => string;
  isStoryline?: boolean;
}

@Component({
  selector: 'app-item-selector',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedMaterialModule],
  templateUrl: './item-selector.component.html',
  styleUrl: './item-selector.component.scss',
})
export class ItemSelectorComponent implements OnInit, OnChanges {
  @Input() items: ItemSelectorItem[] = [];
  @Input() selectedIds: Set<string> = new Set();
  @Input() itemType: 'storyline' | 'tag' | 'collection' = 'tag';
  @Input() allowMultiple = true;
  @Input() allowCreate = true;
  @Input() createItemLabel?: string;
  @Input() selectorTitle?: string;
  @Input() getItemDisplay?: (item: ItemSelectorItem) => string;

  @Output() selectionChanged = new EventEmitter<Set<string>>();
  @Output() itemCreated = new EventEmitter<string>();
  @Output() openStorylineDialog = new EventEmitter<string>();
  @Output() closed = new EventEmitter<void>();

  searchTerm = signal('');
  selectedItems: string[] = [];
  showCreateForm = false;
  newItemName = '';

  private itemsSignal = signal<ItemSelectorItem[]>([]);
  private selectedIdsSignal = signal<Set<string>>(new Set());

  filteredItems = computed(() => {
    const items = this.itemsSignal();
    const searchTerm = this.searchTerm();

    if (!searchTerm.trim()) return items;

    const lowerSearch = searchTerm.toLowerCase();
    return items.filter(item => {
      const displayValue = this.getItemDisplayInline(item).toLowerCase();
      return displayValue.includes(lowerSearch);
    });
  });

  ngOnInit(): void {
    this.itemsSignal.set(this.items);
    this.selectedIdsSignal.set(this.selectedIds);
    this.selectedItems = Array.from(this.selectedIds);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['items'] && this.items) {
      this.itemsSignal.set(this.items);
    }
    if (changes['selectedIds'] && this.selectedIds) {
      this.selectedIdsSignal.set(new Set(this.selectedIds));
      this.selectedItems = Array.from(this.selectedIds);
    }
  }

  onSearchChange(): void {
    // Filter is automatically computed when searchTerm signal changes
  }

  toggleItemSelection(itemId: string, event?: Event): void {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }

    const newSelectedIds = new Set(this.selectedIdsSignal());

    if (newSelectedIds.has(itemId)) {
      newSelectedIds.delete(itemId);
    } else {
      if (!this.allowMultiple) newSelectedIds.clear();
      newSelectedIds.add(itemId);
    }

    this.selectedIdsSignal.set(newSelectedIds);
    this.selectedItems = Array.from(newSelectedIds);
    this.selectionChanged.emit(newSelectedIds);
  }

  isItemSelected(itemId: string): boolean {
    return this.selectedIdsSignal().has(itemId);
  }

  getItemDisplayInline(item: ItemSelectorItem): string {
    if (this.getItemDisplay) return this.getItemDisplay(item);
    return item.displayValue || item.name || item.id;
  }

  openCreateForm(): void {
    if (this.itemType === 'storyline') {
      this.openStorylineDialog.emit(this.searchTerm());
    } else {
      this.showCreateForm = true;
      this.newItemName = this.searchTerm();
    }
  }

  submitCreateItem(): void {
    if (this.newItemName.trim()) {
      this.itemCreated.emit(this.newItemName.trim());
      this.newItemName = '';
      this.searchTerm.set('');
      this.showCreateForm = false;
    }
  }

  cancelCreateForm(): void {
    this.showCreateForm = false;
    this.newItemName = '';
  }
}
