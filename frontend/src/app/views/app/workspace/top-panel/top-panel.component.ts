import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { Subject, combineLatest, takeUntil } from 'rxjs';
import { map, startWith } from 'rxjs/operators';
import { TranslatePipe } from '@ngx-translate/core';
import { KpiService } from '../../../../services/kpi.service';
import { CardsService } from '../../../../services/cards.service';
import { StorylineService } from '../../../../services/storyline.service';
import { CollectionService } from '../../../../services/collections.service';
import { KpiValue } from '../../../../models/kpi-config';
import { CounterComponent } from '../../../../components/counter/counter.component';
import {
  KpiConfigDialogComponent,
  KpiConfigDialogData,
} from '../../../../components/kpi-config-dialog/kpi-config-dialog.component';

@Component({
  selector: 'app-top-panel',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    MatDialogModule,
    CounterComponent,
    TranslatePipe,
  ],
  templateUrl: './top-panel.component.html',
  styleUrl: './top-panel.component.scss',
})
export class TopPanelComponent implements OnInit, OnDestroy {
  kpiValues: KpiValue[] = [];
  private destroy$ = new Subject<void>();

  constructor(
    private kpiService: KpiService,
    private cardsService: CardsService,
    private storylineService: StorylineService,
    private collectionService: CollectionService,
    private dialog: MatDialog
  ) {}

  ngOnInit(): void {
    // Subscribe to KPI values using local services
    combineLatest([
      this.kpiService.kpiConfigs$.pipe(startWith([])),
      this.cardsService.cards$.pipe(startWith([])),
      this.storylineService.storylines$.pipe(startWith([])),
      this.collectionService.collections$.pipe(startWith([])),
    ])
      .pipe(
        takeUntil(this.destroy$),
        map(([configs, cards, storylines, collections]) => {
          const enabledConfigs = configs.filter(c => c.enabled);

          return enabledConfigs.map(config => {
            let count = 0;

            switch (config.type) {
              case 'reminders':
                count = cards.filter(card => card.reminder_date !== null).length;
                break;

              case 'done':
                count = cards.filter(card => card.status === 'done').length;
                break;

              case 'ongoing':
                count = cards.filter(card => card.status === 'ongoing').length;
                break;

              case 'storylines':
                count = storylines.length;
                break;

              case 'nbCards':
                count = cards.length;
                break;

              case 'nbCollections':
                count = collections.length;
                break;

              case 'tag':
                if (config.tagName)
                  count = cards.filter(card => card.tags.includes(config.tagName!)).length;
                break;
            }

            return {
              config,
              count,
            };
          });
        })
      )
      .subscribe(values => {
        this.kpiValues = values;
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  openKpiConfig(): void {
    // Get current data for dialog
    const configs = this.kpiService.getConfigs();

    // Get available tags and counts
    const tags$ = this.cardsService.cards$.pipe(
      map(cards => {
        const tagsSet = new Set<string>();
        cards.forEach(card => {
          card.tags.forEach(tag => tagsSet.add(tag));
        });
        return Array.from(tagsSet).sort();
      })
    );

    const tagCounts$ = this.cardsService.cards$.pipe(
      map(cards => {
        const tagCounts = new Map<string, number>();
        cards.forEach(card => {
          card.tags.forEach(tag => {
            tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
          });
        });
        return tagCounts;
      })
    );

    // Create a subject to control when we should unsubscribe from the dialog subscription
    const dialogClose$ = new Subject<void>();

    combineLatest([tags$, tagCounts$])
      .pipe(
        // Only emit once, then stop listening to further changes
        // This prevents reopening the dialog when data changes
        takeUntil(dialogClose$)
      )
      .subscribe(([tags, tagCounts]) => {
        const dialogData: KpiConfigDialogData = {
          configs,
          availableTags: tags,
          tagCounts,
        };

        const dialogRef = this.dialog.open(KpiConfigDialogComponent, {
          width: '500px',
          data: dialogData,
        });

        dialogRef.afterClosed().subscribe(result => {
          // Signal to unsubscribe from the data observables
          dialogClose$.next();
          dialogClose$.complete();

          if (result) {
            this.kpiService.updateConfigs(result);
          }
        });
      });
  }
}
