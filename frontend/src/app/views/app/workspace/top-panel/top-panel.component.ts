import {
  Component,
  OnInit,
  AfterViewInit,
  OnDestroy,
  ViewChild,
  ElementRef,
  NgZone,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, combineLatest, takeUntil } from 'rxjs';
import { startWith } from 'rxjs/operators';
import { TranslatePipe } from '@ngx-translate/core';
import { KpiService } from '../../../../services/kpi.service';
import { CardsService } from '../../../../services/cards.service';
import { StorylineService } from '../../../../services/storyline.service';
import { CollectionService } from '../../../../services/collections.service';
import { IconButtonComponent as RteIconButtonComponent } from '@design-system-rte/angular';
import { DEFAULT_KPI_CONFIGS, KpiConfig, KpiOption, KpiValue } from '../../../../models/kpi-config';
import { Card } from '../../../../models/card';
import { Storyline } from '../../../../models/storyline';
import { Collection } from '../../../../models/organizations';
import { CounterComponent } from '../../../../components/counter/counter.component';
import { KpiSelectorComponent } from '../../../../components/kpi-selector/kpi-selector.component';

@Component({
  selector: 'app-top-panel',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    MatTooltipModule,
    RteIconButtonComponent,
    CounterComponent,
    KpiSelectorComponent,
    TranslatePipe,
  ],
  templateUrl: './top-panel.component.html',
  styleUrl: './top-panel.component.scss',
})
export class TopPanelComponent implements OnInit, AfterViewInit, OnDestroy {
  kpiValues: KpiValue[] = [];
  baseOptions: KpiOption[] = [];
  tagOptions: KpiOption[] = [];
  isCompact = false;
  isSelectorOpen = false;
  selectorTop = 0;

  @ViewChild('infoList') private infoListRef?: ElementRef<HTMLElement>;
  @ViewChild('measureList') private measureListRef?: ElementRef<HTMLElement>;

  private destroy$ = new Subject<void>();
  private resizeObserver?: ResizeObserver;

  constructor(
    private kpiService: KpiService,
    private cardsService: CardsService,
    private storylineService: StorylineService,
    private collectionService: CollectionService,
    private elementRef: ElementRef<HTMLElement>,
    private ngZone: NgZone
  ) {}

  ngOnInit(): void {
    combineLatest([
      this.kpiService.kpiConfigs$.pipe(startWith([])),
      this.cardsService.cards$.pipe(startWith([])),
      this.storylineService.storylines$.pipe(startWith([])),
      this.collectionService.collections$.pipe(startWith([])),
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([configs, cards, storylines, collections]) => {
        const count = (config: KpiConfig) => this.countKpi(config, cards, storylines, collections);

        this.kpiValues = configs
          .filter(c => c.enabled)
          .map(config => ({ config, count: count(config) }));

        // Every built-in KPI is offered, even if missing from older saved configs
        this.baseOptions = DEFAULT_KPI_CONFIGS.map(defaultConfig => {
          const config = configs.find(c => c.id === defaultConfig.id) ?? {
            ...defaultConfig,
            enabled: false,
          };
          return { config, count: count(config), selected: config.enabled };
        });

        // Tags used by any card, plus tag KPIs whose tag no longer exists so they can be unchecked
        const tagNames = new Set(cards.flatMap(card => card.tags));
        configs.forEach(c => c.type === 'tag' && c.tagName && tagNames.add(c.tagName));
        this.tagOptions = Array.from(tagNames)
          .sort((a, b) => a.localeCompare(b))
          .map(tagName => {
            const config: KpiConfig = configs.find(
              c => c.type === 'tag' && c.tagName === tagName
            ) ?? {
              id: `tag-${tagName}`,
              type: 'tag',
              label: tagName,
              icon: 'label',
              enabled: false,
              tagName,
            };
            return { config, count: count(config), selected: config.enabled };
          });

        // Defer until the *ngFor in .measure-wrapper has re-rendered with the new list.
        setTimeout(() => this.updateCompactState());
      });
  }

  ngAfterViewInit(): void {
    this.resizeObserver = new ResizeObserver(() => this.updateCompactState());
    this.ngZone.runOutsideAngular(() => {
      if (this.infoListRef) this.resizeObserver!.observe(this.infoListRef.nativeElement);
      if (this.measureListRef) this.resizeObserver!.observe(this.measureListRef.nativeElement);
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.resizeObserver?.disconnect();
  }

  // Hides KPI labels once the panel no longer has room to show every KPI at
  // full size. .measure-wrapper holds an invisible, always-single-row clone
  // of .info-list so we know how much width the full (labelled) layout
  // needs, independently of whether labels are currently hidden.
  private updateCompactState(): void {
    const availableWidth = this.infoListRef?.nativeElement.clientWidth ?? 0;
    const requiredWidth = this.measureListRef?.nativeElement.scrollWidth ?? 0;
    const isCompact = requiredWidth > availableWidth;
    if (isCompact !== this.isCompact) {
      this.ngZone.run(() => (this.isCompact = isCompact));
    }
  }

  toggleSelector(): void {
    if (this.isSelectorOpen) {
      this.isSelectorOpen = false;
      return;
    }
    const kpiRowBottom = this.infoListRef?.nativeElement.getBoundingClientRect().bottom ?? 0;
    this.selectorTop = kpiRowBottom + 8;
    this.isSelectorOpen = true;
  }

  onKpiToggled(option: KpiOption): void {
    if (option.config.type === 'tag') {
      this.kpiService.toggleTagKpi(option.config.tagName!);
    } else {
      this.kpiService.toggleBaseKpi(option.config.id);
    }
  }

  // The selector is rendered inside this component, so any press outside it closes the selector
  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent): void {
    if (this.isSelectorOpen && !this.elementRef.nativeElement.contains(event.target as Node)) {
      this.isSelectorOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.isSelectorOpen = false;
  }

  private countKpi(
    config: KpiConfig,
    cards: Card[],
    storylines: Storyline[],
    collections: Collection[]
  ): number {
    switch (config.type) {
      case 'reminders':
        return cards.filter(card => card.reminder_date !== null).length;
      case 'done':
        return cards.filter(card => card.status === 'done').length;
      case 'ongoing':
        return cards.filter(card => card.status === 'ongoing').length;
      case 'storylines':
        return storylines.length;
      case 'nbCards':
        return cards.length;
      case 'nbCollections':
        return collections.length;
      case 'tag':
        return config.tagName
          ? cards.filter(card => card.tags.includes(config.tagName!)).length
          : 0;
    }
  }
}
