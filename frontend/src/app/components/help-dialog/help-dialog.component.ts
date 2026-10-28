import {
  AfterViewInit,
  Component,
  EventEmitter,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { ButtonComponent, DividerComponent, ModalDirective } from '@design-system-rte/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalStackService } from '../../services/modal-stack.service';

// Matches the DS modal's own delay between close() and tearing the modal down,
// so the host only destroys this component once the fade-out has played
const MODAL_CLOSE_ANIMATION_MS = 200;

interface Shortcut {
  keys: string;
  // The keys are a translation key rather than literal text
  translateKeys?: boolean;
  description: string;
}

interface ShortcutGroup {
  title?: string;
  shortcuts: Shortcut[];
}

@Component({
  selector: 'app-help-dialog',
  standalone: true,
  imports: [ButtonComponent, DividerComponent, ModalDirective, TranslatePipe],
  template: `
    <div
      rteModal
      #modalHost="rteModal"
      rteModalId="help-dialog"
      rteModalSize="s"
      rteModalIcon="help"
      [rteModalTitle]="'helpDialog.title' | translate"
    >
      <ng-template #customContent>
        <div class="shortcuts-container">
          @for (group of groups; track $index; let first = $first) {
            @if (!first) {
              <rte-divider />
            }
            @if (group.title) {
              <h3 class="group-title">{{ group.title | translate }}</h3>
            }
            @for (shortcut of group.shortcuts; track shortcut.description) {
              <div class="shortcut-item">
                <span class="shortcut-description">{{ shortcut.description | translate }}</span>
                <kbd class="shortcut-keys">
                  {{ shortcut.translateKeys ? (shortcut.keys | translate) : shortcut.keys }}
                </kbd>
              </div>
            }
          }
        </div>
      </ng-template>

      <ng-template #primaryButton>
        <button rteButton rteButtonVariant="primary" (click)="modalHost.close()">
          {{ 'common.close' | translate }}
        </button>
      </ng-template>
    </div>
  `,
  styles: [
    `
      .shortcuts-container {
        width: 100%;
        display: flex;
        flex-direction: column;
        gap: 12px;
        color: var(--content-primary);
      }
      .group-title {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
      }
      .shortcut-item {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 16px;
      }
      .shortcut-keys {
        flex-shrink: 0;
        padding: 2px 8px;
        border: 1px solid var(--border-secondary);
        border-radius: 4px;
        background-color: var(--background-neutral-subtle-default);
        font-family: monospace;
        font-size: 13px;
      }
    `,
  ],
})
export class HelpDialogComponent implements AfterViewInit, OnDestroy {
  @Output() closed = new EventEmitter<void>();
  @ViewChild('modalHost') modalHost!: ModalDirective;

  private readonly modalStackService = inject(ModalStackService);
  private unregisterModal?: () => void;

  readonly groups: ShortcutGroup[] = [
    {
      shortcuts: [
        {
          keys: 'helpDialog.spaceShortcut',
          translateKeys: true,
          description: 'helpDialog.createCard',
        },
        { keys: 'Ctrl+V', description: 'helpDialog.createFromClipboard' },
        { keys: 'Ctrl+B', description: 'helpDialog.toggleGuide' },
        { keys: 'Ctrl+F', description: 'helpDialog.focusSearch' },
      ],
    },
    {
      title: 'helpDialog.quickNavigation',
      shortcuts: [
        { keys: '↑ ↓', description: 'helpDialog.navigateCards' },
        {
          keys: 'helpDialog.enterKey',
          translateKeys: true,
          description: 'helpDialog.openSelected',
        },
        {
          keys: 'helpDialog.deleteKey',
          translateKeys: true,
          description: 'helpDialog.deleteSelected',
        },
        {
          keys: 'helpDialog.shiftDigitsKey',
          translateKeys: true,
          description: 'helpDialog.toggleStoryline',
        },
      ],
    },
    {
      title: 'helpDialog.groupedCards',
      shortcuts: [
        {
          keys: 'helpDialog.ctrlClickShortcut',
          translateKeys: true,
          description: 'helpDialog.selectMultiple',
        },
        { keys: 'Ctrl+C', description: 'helpDialog.copySelected' },
        {
          keys: 'helpDialog.deleteKey',
          translateKeys: true,
          description: 'helpDialog.deleteGrouped',
        },
        {
          keys: 'helpDialog.escapeKey',
          translateKeys: true,
          description: 'helpDialog.clearGrouped',
        },
      ],
    },
    {
      title: 'helpDialog.timeline',
      shortcuts: [
        {
          keys: 'helpDialog.wheelShortcut',
          translateKeys: true,
          description: 'helpDialog.timelineShift',
        },
        {
          keys: 'helpDialog.shiftWheelShortcut',
          translateKeys: true,
          description: 'helpDialog.timelineZoom',
        },
      ],
    },
  ];

  ngAfterViewInit() {
    // The DS modal has no output for the closes it triggers itself (close icon, backdrop,
    // Escape), so its close() is wrapped to learn about every close, whatever the trigger
    const closeModal = this.modalHost.close.bind(this.modalHost);
    this.modalHost.close = () => {
      closeModal();
      this.unregisterModal?.();
      setTimeout(() => this.closed.emit(), MODAL_CLOSE_ANIMATION_MS);
    };

    this.modalHost.showModal();
    this.unregisterModal = this.modalStackService.registerCustomModal();
  }

  ngOnDestroy() {
    this.unregisterModal?.();
  }
}
