import {
  AfterViewInit,
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { ButtonComponent, ModalDirective, SelectComponent } from '@design-system-rte/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalStackService } from '../../../../../services/modal-stack.service';
import { Organization, WorkspaceAdmin } from '../../../../../services/admin.service';

@Component({
  selector: 'app-move-workspace-dialog',
  imports: [ButtonComponent, ModalDirective, SelectComponent, TranslatePipe],
  template: `
    <div
      rteModal
      #modalHost="rteModal"
      rteModalId="move-workspace-dialog"
      [rteModalTitle]="
        'adminOrganizations.moveWorkspace.title' | translate: { name: workspace.name }
      "
      rteModalSize="s"
      rteModalIcon="folder-move"
    >
      <ng-template #customContent>
        <div class="move-workspace-content">
          <p class="current-organization">
            {{
              'adminOrganizations.moveWorkspace.currentOrganization'
                | translate: { name: workspace.organization_name }
            }}
          </p>
          <rte-select
            id="move-workspace-target"
            [label]="'adminOrganizations.moveWorkspace.targetLabel' | translate"
            [placeholder]="'adminOrganizations.workspaceForm.selectOrganization' | translate"
            [options]="targetOptions"
            [value]="targetOrganizationId"
            [required]="true"
            width="100%"
            (valueChange)="onTargetChange($event)"
          ></rte-select>
          <p class="move-hint">{{ 'adminOrganizations.moveWorkspace.hint' | translate }}</p>
        </div>
      </ng-template>

      <ng-template #primaryButton>
        <button
          rteButton
          rteButtonVariant="primary"
          [disabled]="!targetOrganizationId"
          (click)="onConfirm(); modalHost.close()"
        >
          {{ 'adminOrganizations.moveWorkspace.action' | translate }}
        </button>
      </ng-template>

      <ng-template #secondaryButton>
        <button rteButton rteButtonVariant="neutral" (click)="onCancel(); modalHost.close()">
          {{ 'common.cancel' | translate }}
        </button>
      </ng-template>
    </div>
  `,
  styles: `
    .move-workspace-content {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .current-organization,
    .move-hint {
      margin: 0;
    }

    .move-hint {
      color: var(--content-secondary);
      font-size: 12px;
    }
  `,
})
export class MoveWorkspaceDialogComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) workspace!: WorkspaceAdmin;
  @Input() organizations: Organization[] = [];
  @Output() confirm = new EventEmitter<string>();
  @Output() cancel = new EventEmitter<void>();
  @ViewChild('modalHost') modalHost!: ModalDirective;

  private readonly modalStackService = inject(ModalStackService);
  private unregisterModal?: () => void;

  targetOrganizationId = '';

  // The workspace's own organization is not a valid target
  get targetOptions(): { value: string; label: string }[] {
    return this.organizations
      .filter(org => org._id !== this.workspace.organization_id)
      .map(org => ({ value: org._id, label: org.name }));
  }

  ngAfterViewInit(): void {
    // Open the modal directly - no trigger button needed
    this.modalHost.showModal();
    this.unregisterModal = this.modalStackService.registerCustomModal();
  }

  ngOnDestroy(): void {
    this.unregisterModal?.();
  }

  onTargetChange(value: string | string[]): void {
    this.targetOrganizationId = Array.isArray(value) ? value[0] ?? '' : value;
  }

  // The DS modal has no output for closes it triggers itself (Escape, click outside),
  // so without this the host never learns the dialog closed and can't reopen it.
  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.cancel.emit();
  }

  onCancel(): void {
    this.cancel.emit();
  }

  onConfirm(): void {
    if (this.targetOrganizationId) this.confirm.emit(this.targetOrganizationId);
  }
}
