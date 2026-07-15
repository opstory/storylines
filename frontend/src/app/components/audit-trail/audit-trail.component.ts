import { Component, Input, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { Observable, EMPTY, BehaviorSubject, of } from 'rxjs';
import { switchMap, tap, mergeMap, startWith, catchError, finalize } from 'rxjs/operators';
import { AuditService } from '../../services/audit.service';
import { AuditLog, AuditActionType } from '../../models/audit-log';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NgxJdenticonModule } from 'ngx-jdenticon';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-audit-trail',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedMaterialModule, NgxJdenticonModule],
  templateUrl: './audit-trail.component.html',
  styleUrl: './audit-trail.component.scss',
})
export class AuditTrailComponent implements OnInit {
  @Input() cardId!: string;
  @Input() workspaceId!: string;

  private auditService = inject(AuditService);
  private snackBar = inject(MatSnackBar);
  private translate = inject(TranslateService);

  auditLogs$: Observable<AuditLog[]> = EMPTY;
  private refreshSubject = new BehaviorSubject<void>(undefined);

  // Loading state
  isLoading = false;

  // Comment input properties
  newComment = '';
  isSubmittingComment = false;

  async ngOnInit() {
    if (this.cardId && this.workspaceId) {
      // Set up reactive audit logs that refresh when refreshSubject emits
      this.auditLogs$ = this.refreshSubject.pipe(
        tap(() => (this.isLoading = true)),
        mergeMap(
          async () => await this.auditService.getCardAuditLogs(this.workspaceId, this.cardId)
        ),
        switchMap(obs => obs),
        tap(() => (this.isLoading = false)),
        catchError(error => {
          console.error('Error loading audit logs:', error);
          this.isLoading = false;
          return of([]);
        })
      );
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
          // Refresh the audit logs to show the new comment
          this.refreshSubject.next();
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
    if (event.key === 'Enter') {
      event.preventDefault();
      this.submitComment();
    }
  }
}
