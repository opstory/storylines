import {
  Component,
  Input,
  Output,
  EventEmitter,
  ViewChild,
  ElementRef,
  OnInit,
} from '@angular/core';
import { FormControl, Validators, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { TextInputComponent, ButtonComponent, ModalDirective } from '@design-system-rte/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-rename-storyline-dialog',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    TextInputComponent,
    ButtonComponent,
    ModalDirective,
    TranslatePipe,
  ],
  template: `
    <div
      rteModal
      rteModalId="rename-storyline-dialog"
      [rteModalTitle]="'storylineDialogs.renameTitle' | translate"
      [rteModalDescription]="'storylineDialogs.renameDescription' | translate"
      rteModalSize="s"
      rteModalIcon="edit"
      (rteModalClose)="onCancel()"
    >
      <button
        #modalTrigger
        rteButton
        rteButtonVariant="primary"
        rteModalTrigger
        style="display: none"
      >
        Open
      </button>

      <rte-text-input
        [label]="'storylineDialogs.nameLabel' | translate"
        [value]="storylineNameControl.value || ''"
        [placeholder]="'storylineDialogs.renamePlaceholder' | translate"
        [required]="true"
        [error]="storylineNameControl.invalid && storylineNameControl.touched"
        [assistiveTextLabel]="getAssistiveText()"
        [showAssistiveIcon]="storylineNameControl.invalid && storylineNameControl.touched"
        (valueChange)="onNameChange($event)"
        (keydown.enter)="onConfirm()"
      ></rte-text-input>

      <ng-template #primaryButton>
        <button
          rteButton
          rteButtonVariant="primary"
          [disabled]="storylineNameControl.invalid"
          (click)="onConfirm()"
        >
          {{ 'storylineDialogs.renameAction' | translate }}
        </button>
      </ng-template>

      <ng-template #secondaryButton>
        <button rteButton rteButtonVariant="neutral" (click)="onCancel()">
          {{ 'common.cancel' | translate }}
        </button>
      </ng-template>
    </div>
  `,
  styles: [],
})
export class RenameStorylineDialogComponent implements OnInit {
  @Input() currentName: string = '';
  @Input() existingStorylines: { name: string }[] = [];
  @Output() confirm = new EventEmitter<string>();
  @Output() cancel = new EventEmitter<void>();
  @ViewChild('modalTrigger') modalTrigger!: ElementRef;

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

  ngOnInit(): void {
    // Set the current name as default value
    this.storylineNameControl.setValue(this.currentName);
    // Trigger modal opening
    setTimeout(() => this.modalTrigger?.nativeElement?.click(), 0);
  }

  onNameChange(newValue: string): void {
    this.storylineNameControl.setValue(newValue);
    this.storylineNameControl.markAsTouched();
  }

  getAssistiveAppearance(): string {
    if (this.storylineNameControl.hasError('required')) return 'error';
    if (this.storylineNameControl.hasError('duplicate')) return 'error';
    return 'description';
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
