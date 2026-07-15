import { Component, Input, Output, EventEmitter, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { WorkspacePanelsService } from '../../services/resizable-panels.service';
import { CounterComponent } from '../../components/counter/counter.component';
import { Subscription } from 'rxjs';
import { IconComponent as RteIconComponent } from '@design-system-rte/angular';
import { IconButtonComponent as RteIconButtonComponent } from '@design-system-rte/angular';

@Component({
  selector: 'app-collapsible-panel',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatTooltipModule,
    CounterComponent,
    RteIconComponent,
    RteIconButtonComponent,
  ],
  templateUrl: './collapsible-panel.component.html',
  styleUrls: ['./collapsible-panel.component.scss'],
})
export class CollapsiblePanelComponent implements OnInit, OnDestroy {
  @Input() headerTitle: string = '';
  @Input() icon: string | null = null;
  @Input() iconRotation: number = 0;
  @Input() countValue: number | null = null;
  @Input() isCollapsed: boolean = false;
  @Input() panelId: string = '';
  @Input() addItemTooltip: string | null = null;
  @Input() addButtonPosition: 'before' | 'after' = 'before';
  @Input() addItemDisabled: boolean = false;
  @Input() addItemDisabledTooltip: string | null = null;

  @Output() collapseChange = new EventEmitter<boolean>();
  @Output() addItemClicked = new EventEmitter<void>();

  private panelsService = inject(WorkspacePanelsService);
  private stateSubscription?: Subscription;

  ngOnInit(): void {
    // Subscribe to panel state changes
    if (this.panelId) {
      this.stateSubscription = this.panelsService.panelState$.subscribe(state => {
        const panelState = state[this.panelId];
        if (panelState && this.isCollapsed !== panelState.isCollapsed)
          this.isCollapsed = panelState.isCollapsed;
      });
    }
  }

  ngOnDestroy(): void {
    this.stateSubscription?.unsubscribe();
  }

  toggleCollapse(): void {
    this.isCollapsed = !this.isCollapsed;
    this.collapseChange.emit(this.isCollapsed);
  }

  onAddItemClicked(): void {
    if (this.addItemDisabled) return;
    this.addItemClicked.emit();
  }

  get resolvedAddItemTooltip(): string | null {
    if (this.addItemDisabled && this.addItemDisabledTooltip) return this.addItemDisabledTooltip;
    return this.addItemTooltip;
  }
}
