import { Component, Input, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NotificationService } from '../../services/notification.service';
import { GlobalSearchService } from '../../services/global-search.service';
import { DeletedCardsPanelService } from '../../services/deleted-cards-panel.service';
import { KeyboardShortcutService } from '../../services/keyboard-shortcut.service';
import { TopPanelComponent } from '../app/workspace/top-panel/top-panel.component';
import {
  BreadcrumbsComponent as RteBreadcrumbsComponent,
  IconButtonComponent as RteIconButtonComponent,
} from '@design-system-rte/angular';
import { TranslatePipe } from '@ngx-translate/core';

// Workspace toolbar. App-wide navigation and the user menu live in the side nav (home.component)
@Component({
  selector: 'app-header',
  standalone: true,
  imports: [
    CommonModule,
    MatTooltipModule,
    TranslatePipe,
    TopPanelComponent,
    RteIconButtonComponent,
    RteBreadcrumbsComponent,
  ],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent implements OnInit, OnDestroy {
  @Input() workspaceName: string | null = null;
  private searchShortcut = 'ctrl+f, command+f';

  constructor(
    private notificationService: NotificationService,
    private globalSearchService: GlobalSearchService,
    private deletedCardsPanelService: DeletedCardsPanelService,
    private keyboardShortcutService: KeyboardShortcutService
  ) {}

  ngOnInit(): void {
    this.keyboardShortcutService.registerShortcut(
      this.searchShortcut,
      () => this.globalSearchService.open(),
      () => !!this.workspaceName
    );
  }

  ngOnDestroy(): void {
    this.keyboardShortcutService.unregisterShortcut(this.searchShortcut);
  }

  onSearchClick(): void {
    this.globalSearchService.open();
  }

  // The reminders and deleted cards panels share the same spot, so opening one closes the other
  toggleNotifications() {
    this.deletedCardsPanelService.close();
    this.notificationService.togglePanel();
  }

  toggleDeletedCards() {
    this.notificationService.hidePanel();
    this.deletedCardsPanelService.toggle();
  }
}
