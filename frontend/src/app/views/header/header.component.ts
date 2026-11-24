import { Component, Input, OnInit, OnDestroy, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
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
import { EDITION } from '@edition';
import { WORKSPACE_VIEW_PARAM } from '../../edition/edition.model';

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

  // Other views of the workspace provided by the edition (see src/app/edition), toggled with the board
  readonly workspaceViews = EDITION.workspaceViews ?? [];
  activeViewId: string | null = null;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private queryParamsSubscription?: Subscription;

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
    // Query parameters are shared by every route, so this one sees the workspace's
    this.queryParamsSubscription = this.route.queryParamMap.subscribe(params => {
      const viewId = params.get(WORKSPACE_VIEW_PARAM);
      this.activeViewId = this.workspaceViews.some(view => view.id === viewId) ? viewId : null;
    });
  }

  ngOnDestroy(): void {
    this.keyboardShortcutService.unregisterShortcut(this.searchShortcut);
    this.queryParamsSubscription?.unsubscribe();
  }

  /** Shows a view of the workspace, or its board when `viewId` is null. */
  selectView(viewId: string | null): void {
    const tree = this.router.parseUrl(this.router.url);
    const { [WORKSPACE_VIEW_PARAM]: _previous, ...queryParams } = tree.queryParams;
    tree.queryParams = viewId ? { ...queryParams, [WORKSPACE_VIEW_PARAM]: viewId } : queryParams;
    this.router.navigateByUrl(tree);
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
