import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  OnDestroy,
  Output,
  inject,
  Injector,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Overlay } from '@angular/cdk/overlay';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { BehaviorSubject, Observable, Subject, combineLatest } from 'rxjs';
import { filter, map, takeUntil } from 'rxjs/operators';
import { AuditService } from '../../services/audit.service';
import { AuditLog, AuditActionType } from '../../models/audit-log';
import { WebsocketService } from '../../services/websocket.service';
import { OrganizationStoreService } from '../../services/organization-store.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NgxJdenticonModule } from 'ngx-jdenticon';
import { TranslateService } from '@ngx-translate/core';
import { MentionController } from '../../shared/mention/mention.controller';
import { MentionHighlightPipe } from '../../shared/mention/mention-highlight.pipe';
import { UserNamePipe } from '../../shared/user-name.pipe';

export type AuditTrailMode = 'all' | 'comments' | 'history';

@Component({
  selector: 'app-audit-trail',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    SharedMaterialModule,
    NgxJdenticonModule,
    MentionHighlightPipe,
    UserNamePipe,
  ],
  templateUrl: './audit-trail.component.html',
  styleUrl: './audit-trail.component.scss',
})
export class AuditTrailComponent implements OnInit, OnDestroy {
  @Input() cardId!: string;
  @Input() workspaceId!: string;
  // 'comments': the comment input and the comments only; 'history': every other entry
  @Input() set mode(mode: AuditTrailMode) {
    this.modeSubject.next(mode);
  }
  get mode(): AuditTrailMode {
    return this.modeSubject.value;
  }
  @Output() commentCountChange = new EventEmitter<number>();

  private auditService = inject(AuditService);
  private websocketService = inject(WebsocketService);
  private organizationStore = inject(OrganizationStoreService);
  private snackBar = inject(MatSnackBar);
  private translate = inject(TranslateService);
  private overlay = inject(Overlay);
  private injector = inject(Injector);
  private destroy$ = new Subject<void>();

  private auditLogsSubject = new BehaviorSubject<AuditLog[]>([]);
  private modeSubject = new BehaviorSubject<AuditTrailMode>('all');
  auditLogs$: Observable<AuditLog[]> = combineLatest([
    this.auditLogsSubject,
    this.modeSubject,
  ]).pipe(
    map(([logs, mode]) => {
      if (mode === 'all') return logs;
      return logs.filter(
        log => (log.actionType === AuditActionType.COMMENT_ADDED) === (mode === 'comments')
      );
    })
  );

  // Loading state
  isLoading = false;

  // Comment input properties
  newComment = '';
  isSubmittingComment = false;

  // "@" mentions in the comment input
  organizationUserIds: string[] = [];
  readonly commentMention = new MentionController(
    this.overlay,
    this.injector,
    () => this.organizationUserIds
  );

  async ngOnInit() {
    this.organizationStore.getOrganizationUsers().then(userIds => {
      this.organizationUserIds = userIds;
    });

    this.auditLogsSubject.pipe(takeUntil(this.destroy$)).subscribe(logs => {
      this.commentCountChange.emit(
        logs.filter(log => log.actionType === AuditActionType.COMMENT_ADDED).length
      );
    });

    if (this.cardId && this.workspaceId) {
      await this.loadAuditLogs();

      // Listen for live comment additions via WebSocket
      this.websocketService
        .onMessage('commentAdded')
        .pipe(
          takeUntil(this.destroy$),
          filter((data: any) => data.card_id === this.cardId)
        )
        .subscribe((data: any) => {
          const newLog = new AuditLog(data.audit_log);
          this.auditLogsSubject.next([newLog, ...this.auditLogsSubject.value]);
        });
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.commentMention.close();
  }

  private async loadAuditLogs(): Promise<void> {
    this.isLoading = true;
    try {
      const obs = await this.auditService.getCardAuditLogs(this.workspaceId, this.cardId);
      obs.pipe(takeUntil(this.destroy$)).subscribe({
        next: (logs: AuditLog[]) => {
          this.auditLogsSubject.next(logs);
          this.isLoading = false;
        },
        error: () => {
          this.isLoading = false;
        },
      });
    } catch {
      this.isLoading = false;
    }
  }

  getActionIcon(actionType: AuditActionType): string {
    switch (actionType) {
      case AuditActionType.CARD_EDITED:
        return 'edit';
      case AuditActionType.ATTACHMENT_ADDED:
        return 'attach-file';
      case AuditActionType.ATTACHMENT_REMOVED:
        return 'link-off';
      case AuditActionType.REMINDER_SET:
        return 'notification';
      case AuditActionType.REMINDER_UNSET:
        return 'notification-off';
      case AuditActionType.REMINDER_ACKNOWLEDGED:
        return 'assignment-complete';
      case AuditActionType.MARKED_DONE:
        return 'check-circle';
      case AuditActionType.MARKED_UNDONE:
        return 'checkbox-empty';
      case AuditActionType.MARKED_OBSOLETE:
        return 'cancel';
      case AuditActionType.COMMENT_ADDED:
        return 'comment';
      case AuditActionType.CARD_COPIED:
        return 'copy';
      case AuditActionType.COLLECTION_CHANGED:
        return 'folder-move';
      case AuditActionType.STORYLINE_ASSIGNED:
        return 'route';
      case AuditActionType.STORYLINE_UNASSIGNED:
        return 'alt-route';
      default:
        return 'info';
    }
  }

  getIconClass(actionType: AuditActionType): string {
    switch (actionType) {
      case AuditActionType.CARD_EDITED:
        return 'edit-icon';
      case AuditActionType.ATTACHMENT_ADDED:
      case AuditActionType.ATTACHMENT_REMOVED:
        return 'attachment-icon';
      case AuditActionType.REMINDER_SET:
      case AuditActionType.REMINDER_UNSET:
      case AuditActionType.REMINDER_ACKNOWLEDGED:
        return 'reminder-icon';
      case AuditActionType.MARKED_DONE:
      case AuditActionType.MARKED_UNDONE:
      case AuditActionType.MARKED_OBSOLETE:
        return 'completion-icon';
      case AuditActionType.COMMENT_ADDED:
        return 'comment-icon';
      case AuditActionType.CARD_COPIED:
        return 'copy-icon';
      case AuditActionType.COLLECTION_CHANGED:
        return 'collection-icon';
      case AuditActionType.STORYLINE_ASSIGNED:
      case AuditActionType.STORYLINE_UNASSIGNED:
        return 'storyline-icon';
      default:
        return '';
    }
  }

  async submitComment(): Promise<void> {
    if (!this.newComment?.trim() || this.isSubmittingComment) return;

    this.isSubmittingComment = true;

    try {
      const commentObservable = await this.auditService.addComment(
        this.workspaceId,
        this.cardId,
        this.newComment.trim()
      );

      commentObservable.subscribe({
        next: () => {
          this.newComment = '';
          this.snackBar.open(
            this.translate.instant('audit.commentAdded'),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
          // The WS 'commentAdded' event will prepend the new entry to the list
        },
        error: error => {
          console.error('Error adding comment:', error);
          this.snackBar.open(
            this.translate.instant('audit.commentError'),
            this.translate.instant('common.close'),
            {
              duration: 5000,
            }
          );
        },
        complete: () => {
          this.isSubmittingComment = false;
        },
      });
    } catch (error) {
      console.error('Error adding comment:', error);
      this.snackBar.open(
        this.translate.instant('audit.commentError'),
        this.translate.instant('common.close'),
        {
          duration: 5000,
        }
      );
      this.isSubmittingComment = false;
    }
  }

  onCommentKeyDown(event: KeyboardEvent): void {
    if (this.commentMention.handleKeydown(event)) return;

    if (event.key === 'Enter') {
      event.preventDefault();
      this.submitComment();
    }
  }

  onCommentRawInput(event: Event): void {
    this.commentMention.handleInput(event);
  }

  onCommentBlur(): void {
    this.commentMention.close();
  }
}
