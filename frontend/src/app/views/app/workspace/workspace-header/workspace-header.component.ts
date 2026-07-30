import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Observable } from 'rxjs';
import { ChangingService } from '../../../../services/changing.service';
import { KeyboardShortcutService } from '../../../../services/keyboard-shortcut.service';
import { BacklogFilterService } from '../../../../services/backlog-filter.service';
import {
  // IconComponent as RteIconComponent,
  ButtonComponent as RteButtonComponent,
  SearchbarComponent as RteSearchbarComponent,
} from '@design-system-rte/angular';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-workspace-header',
  standalone: true,
  imports: [
    CommonModule,
    RteButtonComponent,
    // RteIconComponent,
    RteSearchbarComponent,
    TranslatePipe,
  ],
  templateUrl: './workspace-header.component.html',
  styleUrl: './workspace-header.component.scss',
})
export class WorkspaceHeaderComponent implements OnInit, OnDestroy {
  isChangingPanelOpen$: Observable<boolean>;
  searchText = '';
  private toggleChangingPanelShortcut = 'ctrl+b, command+b';
  private focusSearchShortcut = 'ctrl+f, command+f';

  constructor(
    private changingService: ChangingService,
    private keyboardShortcutService: KeyboardShortcutService,
    private backlogFilterService: BacklogFilterService
  ) {
    this.isChangingPanelOpen$ = this.changingService.isPanelOpen$;
    this.searchText = this.backlogFilterService.getSearchText();
  }

  ngOnInit(): void {
    // Register keyboard shortcut to toggle changing panel
    this.keyboardShortcutService.registerShortcut(this.toggleChangingPanelShortcut, () => {
      this.toggleChangingPanel();
    });

    // Register keyboard shortcut to focus the search bar
    this.keyboardShortcutService.registerShortcut(this.focusSearchShortcut, () => {
      document.getElementById('workspace-searchbar')?.focus();
    });
  }

  ngOnDestroy(): void {
    this.keyboardShortcutService.unregisterShortcut(this.toggleChangingPanelShortcut);
    this.keyboardShortcutService.unregisterShortcut(this.focusSearchShortcut);
  }

  toggleChangingPanel(): void {
    this.changingService.togglePanel();
  }

  valueChange(value: string): void {
    this.searchText = value;
    this.backlogFilterService.setSearchText(value);
  }

  searchEvent(value: string | undefined): void {
    this.backlogFilterService.setSearchText(value || '');
  }

  clear(): void {
    this.searchText = '';
    this.backlogFilterService.setSearchText('');
  }
}
