import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  DropdownDirective,
  DropdownItemConfig,
  DropdownMenuComponent,
  DropdownMenuFooterDirective,
  DropdownMenuHeaderDirective,
  DropdownTriggerDirective,
  IconComponent,
  NavItem,
  SideNavComponent,
} from '@design-system-rte/angular';
import { SideNavHeaderConfig } from '@design-system-rte/core/components/side-nav/side-nav.interface';
import { NgxJdenticonModule } from 'ngx-jdenticon';
import { toSvg } from 'jdenticon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable, Subscription, filter } from 'rxjs';
import { HeaderComponent } from './header/header.component';
import { NotificationPanelComponent } from '../components/notification-panel/notification-panel.component';
import { ChangingPanelComponent } from '../components/changing-panel/changing-panel.component';
import { GlobalSearchPanelComponent } from '../components/global-search-panel/global-search-panel.component';
import { DeletedCardsPanelComponent } from '../components/deleted-cards-panel/deleted-cards-panel.component';
import { HelpDialogComponent } from '../components/help-dialog/help-dialog.component';
import { FeaturesDialogComponent } from '../components/features-dialog/features-dialog.component';
import { NotificationService } from '../services/notification.service';
import { ChangingService } from '../services/changing.service';
import { GlobalSearchService } from '../services/global-search.service';
import { DeletedCardsPanelService } from '../services/deleted-cards-panel.service';
import { SidenavService } from '../services/sidenav.service';
import { ThemeService } from '../services/theme.service';
import { AuthService } from '../services/auth.service';
import { UserInfo } from '../models/user';
import { UserNamePipe } from '../shared/user-name.pipe';
import { environment } from '../../environments/environment';
import { EDITION } from '@edition';

const HOME_NAV_ITEM_ID = 'app-nav-home';
const PROFILE_NAV_ITEM_ID = 'app-nav-profile';
// A click on the profile item first closes its open menu as an outside click (on mousedown);
// the click that follows must not reopen it
const REOPEN_GUARD_MS = 300;

@Component({
  selector: 'app-root',
  imports: [
    CommonModule,
    RouterOutlet,
    MatTooltipModule,
    NgxJdenticonModule,
    TranslatePipe,
    SideNavComponent,
    DropdownDirective,
    DropdownTriggerDirective,
    DropdownMenuComponent,
    DropdownMenuHeaderDirective,
    DropdownMenuFooterDirective,
    IconComponent,
    HeaderComponent,
    NotificationPanelComponent,
    ChangingPanelComponent,
    GlobalSearchPanelComponent,
    DeletedCardsPanelComponent,
    HelpDialogComponent,
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class AppComponent implements OnInit, OnDestroy {
  // An edition with its own version shows it, and the core version it is built on next to it
  appVersion = EDITION.version || environment.appVersion || '1.0.0';
  coreVersion = EDITION.version ? environment.appVersion : null;
  appName = ['Storylines', EDITION.label].filter(Boolean).join(' ');
  // Read by home.component.scss to draw the edition's logo above the profile item
  editionLogo = EDITION.logo ? `url("${EDITION.logo}")` : null;
  // The user's identicon, drawn by home.component.scss in place of the profile item's icon
  profileAvatar: string | null = null;
  showNotificationPanel$: Observable<boolean>;
  showChangingPanel$: Observable<boolean>;
  showGlobalSearchPanel$: Observable<boolean>;
  showDeletedCardsPanel$: Observable<boolean>;
  workspaceName$: Observable<string | null>;

  sideNavHeader: SideNavHeaderConfig = {
    identifier: 'ST',
    title: this.appName,
    version: this.appVersion,
    onClick: () => this.navigateToWorkspaceList(),
  };
  navItems: NavItem[] = [];
  footerNavItems: NavItem[] = [];

  userInfo: UserInfo | null = null;
  isDarkMode: boolean;
  canLogout: boolean;
  isProfileMenuOpen = false;
  profileMenuItems: DropdownItemConfig[] = [];
  profileMenuAnchorStyle: Record<string, string> = {};
  isHelpDialogOpen = false;
  private profileMenuClosedAt = 0;

  private subscriptions: Subscription[] = [];
  private userNamePipe = new UserNamePipe();

  constructor(
    private dialog: MatDialog,
    private notificationService: NotificationService,
    private changingService: ChangingService,
    private globalSearchService: GlobalSearchService,
    private deletedCardsPanelService: DeletedCardsPanelService,
    private sidenavService: SidenavService,
    private themeService: ThemeService,
    private authService: AuthService,
    private router: Router,
    private translate: TranslateService
  ) {
    this.showNotificationPanel$ = this.notificationService.showPanel$;
    this.showChangingPanel$ = this.changingService.isPanelOpen$;
    this.showGlobalSearchPanel$ = this.globalSearchService.isOpen$;
    this.showDeletedCardsPanel$ = this.deletedCardsPanelService.isOpen$;
    this.workspaceName$ = this.sidenavService.workspaceName$;
    this.isDarkMode = this.themeService.isDarkMode();
    this.canLogout = this.authService.isAuthEnabled();
  }

  ngOnInit() {
    this.authService.getUserInfo().then(info => {
      this.userInfo = info;
      this.profileAvatar = info?.username
        ? `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(toSvg(info.username, 24))}")`
        : null;
      this.notificationService.setSnoozeDuration(info?.snooze_duration || 5);
      this.buildNavItems();
    });

    this.buildNavItems();
    this.buildProfileMenuItems();
    this.subscriptions.push(
      this.router.events
        .pipe(filter(event => event instanceof NavigationEnd))
        .subscribe(() => this.buildNavItems()),
      this.translate.onLangChange.subscribe(() => {
        this.buildNavItems();
        this.buildProfileMenuItems();
      })
    );
  }

  ngOnDestroy() {
    this.subscriptions.forEach(sub => sub.unsubscribe());
  }

  private buildNavItems() {
    const onWorkspaceList = this.router.url.split(/[?#]/)[0] === '/';
    // No routerLink: the DS side nav also binds it as a RouterLink on the item's host element,
    // which drops routerLinkConfig and so navigates a second time without the query param
    this.navItems = [
      {
        id: HOME_NAV_ITEM_ID,
        label: this.translate.instant('nav.home'),
        icon: 'home',
        active: onWorkspaceList,
      },
    ];
    this.footerNavItems = [
      {
        id: PROFILE_NAV_ITEM_ID,
        label: this.userInfo
          ? this.userNamePipe.transform(this.userInfo.username)
          : this.translate.instant('nav.profile'),
        icon: 'user-circle',
      },
    ];
  }

  private buildProfileMenuItems() {
    this.profileMenuItems = [
      { id: 'settings', label: this.translate.instant('header.settings'), leftIcon: 'settings' },
      {
        id: 'theme',
        label: this.translate.instant(this.isDarkMode ? 'header.lightTheme' : 'header.darkTheme'),
        leftIcon: this.isDarkMode ? 'mode-light' : 'mode-dark',
        hasSeparator: true,
      },
      {
        id: 'shortcuts',
        label: this.translate.instant('header.keyboardShortcuts'),
        leftIcon: 'help',
      },
      {
        id: 'features',
        label: this.translate.instant('header.latestFeatures'),
        leftIcon: 'lightbulb',
        hasSeparator: this.canLogout,
      },
      ...(this.canLogout
        ? [{ id: 'logout', label: this.translate.instant('header.logout'), leftIcon: 'logout' }]
        : []),
    ];
  }

  onNavItemClicked(itemId: string) {
    if (itemId === HOME_NAV_ITEM_ID) this.navigateToWorkspaceList();
    else if (itemId === PROFILE_NAV_ITEM_ID) this.toggleProfileMenu();
  }

  private toggleProfileMenu() {
    if (this.isProfileMenuOpen || Date.now() - this.profileMenuClosedAt < REOPEN_GUARD_MS) {
      this.isProfileMenuOpen = false;
      return;
    }
    const profileItem = document.getElementById(PROFILE_NAV_ITEM_ID);
    if (!profileItem) return;

    // Vertically the profile item, horizontally the whole rail, so the menu opens past its edge
    const itemRect = profileItem.getBoundingClientRect();
    const railRect = (profileItem.closest('nav') ?? profileItem).getBoundingClientRect();
    this.profileMenuAnchorStyle = {
      top: `${itemRect.top}px`,
      left: `${railRect.left}px`,
      width: `${railRect.width}px`,
      height: `${itemRect.height}px`,
    };
    this.isProfileMenuOpen = true;
  }

  closeProfileMenu() {
    this.isProfileMenuOpen = false;
    this.profileMenuClosedAt = Date.now();
  }

  onProfileMenuEvent(event: any) {
    this.isProfileMenuOpen = false;
    switch (event?.id || event?.item?.id) {
      case 'settings':
        this.router.navigate(['/settings']);
        break;
      case 'theme':
        this.isDarkMode = !this.isDarkMode;
        this.themeService.setDarkMode(this.isDarkMode);
        this.buildProfileMenuItems();
        break;
      case 'shortcuts':
        this.isHelpDialogOpen = true;
        break;
      case 'features':
        this.dialog.open(FeaturesDialogComponent, {
          ariaLabel: this.translate.instant('header.featuresDialogAriaLabel'),
        });
        break;
      case 'logout':
        this.authService.logout();
        break;
    }
  }

  private navigateToWorkspaceList() {
    this.router.navigate(['/'], { queryParams: { jumpToDefaultWorkspace: false } });
  }

  hideNotificationPanel() {
    this.notificationService.hidePanel();
  }

  hideDeletedCardsPanel() {
    this.deletedCardsPanelService.close();
  }
}
