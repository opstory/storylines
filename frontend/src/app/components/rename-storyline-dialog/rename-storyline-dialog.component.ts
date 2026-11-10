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
import { FormControl, Validators } from '@angular/forms';
import { TextInputComponent, ButtonComponent, ModalDirective } from '@design-system-rte/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalStackService } from '../../services/modal-stack.service';

@Component({
  selector: 'app-rename-storyline-dialog',
  imports: [TextInputComponent, ButtonComponent, ModalDirective, TranslatePipe],
  template: `
    <div
      rteModal
      #modalHost="rteModal"
      rteModalId="rename-storyline-dialog"
      [rteModalTitle]="'storylineDialogs.renameTitle' | translate"
      rteModalSize="xs"
      rteModalIcon="edit"
    >
      <ng-template #customContent>
        <rte-text-input
          [label]="'storylineDialogs.nameLabel' | translate"
          [value]="storylineNameControl.value || ''"
          [placeholder]="'storylineDialogs.renamePlaceholder' | translate"
          [required]="true"
          [error]="storylineNameControl.invalid && storylineNameControl.touched"
          [assistiveTextLabel]="getAssistiveText()"
          [showAssistiveIcon]="storylineNameControl.invalid && storylineNameControl.touched"
          (valueChange)="onNameChange($event)"
          (keydown.enter)="onConfirm(); modalHost.close()"
        ></rte-text-input>
      </ng-template>

      <ng-template #primaryButton>
        <button
          rteButton
          rteButtonVariant="primary"
          [disabled]="storylineNameControl.invalid"
          (click)="onConfirm(); modalHost.close()"
        >
          {{ 'storylineDialogs.renameAction' | translate }}
        </button>
      </ng-template>

      <ng-template #secondaryButton>
        <button rteButton rteButtonVariant="neutral" (click)="onCancel(); modalHost.close()">
          {{ 'common.cancel' | translate }}
        </button>
      </ng-template>
    </div>
  `,
  styles: [],
})
export class RenameStorylineDialogComponent implements AfterViewInit, OnDestroy {
  @Input() currentName: string = '';
  @Input() existingStorylines: { name: string }[] = [];
  @Output() confirm = new EventEmitter<string>();
  @Output() cancel = new EventEmitter<void>();
  @ViewChild('modalHost') modalHost!: ModalDirective;

  private readonly modalStackService = inject(ModalStackService);
  private unregisterModal?: () => void;

  storylineNameControl = new FormControl('', [Validators.required]);

  constructor(private translate: TranslateService) {
    // Add custom validator to check for duplicates (excluding current name)
    this.storylineNameControl.addValidators(control => {
      const value = control.value?.trim().toLowerCase();
      if (
        value &&
        value !== this.currentName.toLowerCase() &&
        this.existingStorylines.some(storyline => storyline.name.toLowerCase() === value)
      ) {
        return { duplicate: true };
      }
      return null;
    });
  }

  ngAfterViewInit(): void {
    // Set the current name as default value
    this.storylineNameControl.setValue(this.currentName);
    // Open the modal directly - no trigger button needed
    this.modalHost.showModal();
    this.unregisterModal = this.modalStackService.registerCustomModal();
  }

  ngOnDestroy(): void {
    this.unregisterModal?.();
  }

  onNameChange(newValue: string): void {
    this.storylineNameControl.setValue(newValue);
    this.storylineNameControl.markAsTouched();
  }

  getAssistiveText(): string {
    if (this.storylineNameControl.hasError('required')) {
      return this.translate.instant('storylineDialogs.nameRequired');
    }
    if (this.storylineNameControl.hasError('duplicate')) {
      return this.translate.instant('storylineDialogs.nameDuplicate');
    }
    return '';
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
    if (this.storylineNameControl.valid) {
      const storylineName = this.storylineNameControl.value?.trim();
      if (storylineName && storylineName !== this.currentName) {
        this.confirm.emit(storylineName);
      } else {
        // If name hasn't changed, just close without returning anything
        this.cancel.emit();
      }
    }
  }
}
