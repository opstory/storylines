import { Component, OnInit, OnDestroy, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { GlobalSearchService } from '../../services/global-search.service';
import { CardsService } from '../../services/cards.service';
import { CardDetailDialogService } from '../../services/card-detail-dialog.service';
import { StorylineService } from '../../services/storyline.service';
import { Card } from '../../models/card';
import { SearchbarComponent as RteSearchbarComponent } from '@design-system-rte/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { CardComponent } from '../card/card.component';

const MAX_RESULTS = 10;

@Component({
  selector: 'app-global-search-panel',
  standalone: true,
  imports: [CommonModule, RteSearchbarComponent, TranslatePipe, CardComponent],
  templateUrl: './global-search-panel.component.html',
  styleUrl: './global-search-panel.component.scss',
})
export class GlobalSearchPanelComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly inputId = 'global-search-panel-input';
  queryText = '';
  results: Card[] = [];
  activeIndex = 0;

  private allCards: Card[] = [];
  private cardsSubscription?: Subscription;

  constructor(
    private globalSearchService: GlobalSearchService,
    private cardsService: CardsService,
    private cardDetailDialogService: CardDetailDialogService,
    private storylineService: StorylineService
  ) {}

  ngOnInit(): void {
    this.cardsSubscription = this.cardsService.cards$.subscribe(cards => {
      this.allCards = cards;
      this.updateResults();
    });
  }

  ngAfterViewInit(): void {
    document.getElementById(this.inputId)?.focus();
  }

  ngOnDestroy(): void {
    this.cardsSubscription?.unsubscribe();
  }

  onQueryChange(value: string): void {
    this.queryText = value;
    this.activeIndex = 0;
    this.updateResults();
  }

  onKeydown(event: KeyboardEvent): void {
    if (!this.results.length && event.key !== 'Escape') return;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.activeIndex = Math.min(this.activeIndex + 1, this.results.length - 1);
        this.scrollActiveIntoView();
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.activeIndex = Math.max(this.activeIndex - 1, 0);
        this.scrollActiveIntoView();
        break;
      case 'Enter':
        event.preventDefault();
        this.openResult(this.results[this.activeIndex]);
        break;
      case 'Escape':
        event.preventDefault();
        this.close();
        break;
    }
  }

  openResult(card: Card): void {
    this.cardDetailDialogService.openCardDetailDialog(
      card,
      this.cardsService,
      this.storylineService
    );
    this.close();
  }

  // app-card already opens the card detail dialog on a plain click; a ctrl/cmd-click
  // instead toggles it into the drag-group selection, so leave the panel open for that.
  onResultClick(event: MouseEvent): void {
    if (event.ctrlKey || event.metaKey) return;
    this.close();
  }

  close(): void {
    this.globalSearchService.close();
  }

  private updateResults(): void {
    const term = this.queryText.trim().toLowerCase();
    if (!term) {
      this.results = [];
      return;
    }
    this.results = this.allCards
      .filter(
        card =>
          card.title.toLowerCase().includes(term) ||
          !!card.description?.toLowerCase().includes(term)
      )
      .slice(0, MAX_RESULTS);
  }

  private scrollActiveIntoView(): void {
    const card = this.results[this.activeIndex];
    if (!card) return;
    document
      .getElementById(`search-result-${card._id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }
}
