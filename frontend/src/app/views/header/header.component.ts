import { Component, Output, EventEmitter, Input, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatListModule } from '@angular/material/list';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NgxJdenticonModule } from 'ngx-jdenticon';
import { ThemeService } from '../../services/theme.service';
import { AuthService } from '../../services/auth.service';
import { UserInfo } from '../../models/user';
import { NotificationService } from '../../services/notification.service';
import { GlobalSearchService } from '../../services/global-search.service';
import { DeletedCardsPanelService } from '../../services/deleted-cards-panel.service';
import { KeyboardShortcutService } from '../../services/keyboard-shortcut.service';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { HelpDialogComponent } from '../../components/help-dialog/help-dialog.component';
import { FeaturesDialogComponent } from '../../components/features-dialog/features-dialog.component';
import { environment } from '../../../environments/environment';
import { TopPanelComponent } from '../app/workspace/top-panel/top-panel.component';
import {
  BreadcrumbsComponent as RteBreadcrumbsComponent,
  IconComponent as RteIconComponent,
  IconButtonComponent as RteIconButtonComponent,
} from '@design-system-rte/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatButtonModule,
    MatMenuModule,
    MatDividerModule,
    MatTooltipModule,
    NgxJdenticonModule,
    TranslatePipe,
    TopPanelComponent,
    RteIconComponent,
    RteIconButtonComponent,
    RteBreadcrumbsComponent,
  ],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent implements OnInit, OnDestroy {
  @Input() workspaceName: string | null = null;
  isDarkMode: boolean;
  isLoggedIn: boolean;
  canLogout: boolean;
  userInfo: UserInfo | null = null;
  appVersion = environment.appVersion || '1.0.0';
  private searchShortcut = 'ctrl+f, command+f';

  constructor(
    private themeService: ThemeService,
    private authService: AuthService,
    private notificationService: NotificationService,
    private globalSearchService: GlobalSearchService,
    private deletedCardsPanelService: DeletedCardsPanelService,
    private keyboardShortcutService: KeyboardShortcutService,
    private router: Router,
    private dialog: MatDialog,
    private translate: TranslateService
  ) {
    this.isDarkMode = this.themeService.isDarkMode();
    this.isLoggedIn = this.authService.isUserLoggedIn();
    this.canLogout = this.authService.isAuthEnabled();
    this.authService.getUserInfo().then(info => {
      this.userInfo = info;
      this.notificationService.setSnoozeDuration(this.userInfo?.snooze_duration || 5);
    });
  }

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

  toggleTheme() {
    this.isDarkMode = !this.isDarkMode;
    this.themeService.setDarkMode(this.isDarkMode);
  }

  onDisconnect() {
    this.authService.logout();
    this.isLoggedIn = false;
  }

  navigateToHome() {
    this.router.navigate([''], { queryParams: { jumpToDefaultWorkspace: false } });
  }

  onSettings() {
    this.router.navigate(['/settings']);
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

  openHelpDialog() {
    this.dialog.open(HelpDialogComponent, {
      ariaLabel: this.translate.instant('header.helpDialogAriaLabel'),
    });
  }

  openFeaturesDialog() {
    this.dialog.open(FeaturesDialogComponent, {
      ariaLabel: this.translate.instant('header.featuresDialogAriaLabel'),
    });
  }
}
