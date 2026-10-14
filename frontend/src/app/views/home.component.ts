import { Component, OnInit, OnDestroy } from '@angular/core';
import { SharedMaterialModule } from '../shared/shared-material.module';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './header/header.component';
import { NotificationPanelComponent } from '../components/notification-panel/notification-panel.component';
import { ChangingPanelComponent } from '../components/changing-panel/changing-panel.component';
import { GlobalSearchPanelComponent } from '../components/global-search-panel/global-search-panel.component';
import { DeletedCardsPanelComponent } from '../components/deleted-cards-panel/deleted-cards-panel.component';
import { KeyboardShortcutService } from '../services/keyboard-shortcut.service';
import { NotificationService } from '../services/notification.service';
import { ChangingService } from '../services/changing.service';
import { GlobalSearchService } from '../services/global-search.service';
import { DeletedCardsPanelService } from '../services/deleted-cards-panel.service';
import { SidenavService } from '../services/sidenav.service';
import { MatDialog } from '@angular/material/dialog';
import { HelpDialogComponent } from '../components/help-dialog/help-dialog.component';
import { environment } from '../../environments/environment.development';
import { Observable, Subscription } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-root',
  imports: [
    CommonModule,
    RouterOutlet,
    SharedMaterialModule,
    HeaderComponent,
    NotificationPanelComponent,
    ChangingPanelComponent,
    GlobalSearchPanelComponent,
    DeletedCardsPanelComponent,
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class AppComponent implements OnInit, OnDestroy {
  appVersion = environment.appVersion || '1.0.0';
  showNotificationPanel$: Observable<boolean>;
  showChangingPanel$: Observable<boolean>;
  showGlobalSearchPanel$: Observable<boolean>;
  showDeletedCardsPanel$: Observable<boolean>;
  workspaceName$: Observable<string | null>;
  private subscriptions: Subscription[] = [];

  constructor(
    private keyboardShortcutService: KeyboardShortcutService,
    private dialog: MatDialog,
    private notificationService: NotificationService,
    private changingService: ChangingService,
    private globalSearchService: GlobalSearchService,
    private deletedCardsPanelService: DeletedCardsPanelService,
    private sidenavService: SidenavService,
    private translate: TranslateService
  ) {
    this.showNotificationPanel$ = this.notificationService.showPanel$;
    this.showChangingPanel$ = this.changingService.isPanelOpen$;
    this.showGlobalSearchPanel$ = this.globalSearchService.isOpen$;
    this.showDeletedCardsPanel$ = this.deletedCardsPanelService.isOpen$;
    this.workspaceName$ = this.sidenavService.workspaceName$;
  }

  ngOnInit() {}

  ngOnDestroy() {
    this.subscriptions.forEach(sub => sub.unsubscribe());
  }

  openHelpDialog() {
    this.dialog.open(HelpDialogComponent, {
      ariaLabel: this.translate.instant('header.helpDialogAriaLabel'),
    });
  }

  hideNotificationPanel() {
    this.notificationService.hidePanel();
  }

  hideDeletedCardsPanel() {
    this.deletedCardsPanelService.close();
  }
}
