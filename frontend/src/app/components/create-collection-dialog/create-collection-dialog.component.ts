import { Component, Inject } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  FormBuilder,
  FormControl,
  FormGroup,
  Validators,
  ReactiveFormsModule,
} from '@angular/forms';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { DynamicCollectionFiltersFieldsComponent } from '../dynamic-collection-filters-fields/dynamic-collection-filters-fields.component';
import { BacklogFilterService } from '../../services/backlog-filter.service';
import {
  buildDynamicCollectionFilters,
  defaultDynamicCollectionFilters,
  dynamicCollectionFiltersToFormValue,
  DynamicCollectionFilters,
} from '../../models/backlog-filter';

export interface CreateCollectionDialogResult {
  name: string;
  isDynamic: boolean;
  filters: DynamicCollectionFilters | null;
}

export interface CreateCollectionDialogData {
  existingCollections: { name: string }[];
  // Pre-fills the dialog as a dynamic collection using these filters
  // (e.g. when created from the backlog filter's current selection).
  initialFilters?: DynamicCollectionFilters;
}

@Component({
  selector: 'app-create-collection-dialog',
  imports: [
    CommonModule,
    SharedMaterialModule,
    ReactiveFormsModule,
    MatCheckboxModule,
    DynamicCollectionFiltersFieldsComponent,
  ],
  templateUrl: './create-collection-dialog.component.html',
  styleUrl: './create-collection-dialog.component.scss',
})
export class CreateCollectionDialogComponent {
  collectionNameControl = new FormControl('', [Validators.required]);
  isDynamicControl = new FormControl(false);
  filtersForm: FormGroup;
  filtersError = false;

  constructor(
    private fb: FormBuilder,
    private backlogFilterService: BacklogFilterService,
    public dialogRef: MatDialogRef<CreateCollectionDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: CreateCollectionDialogData
  ) {
    const initialValue = dynamicCollectionFiltersToFormValue(
      this.data.initialFilters ?? defaultDynamicCollectionFilters
    );
    this.filtersForm = this.fb.group({
      titleContains: [initialValue.titleContains],
      tags: [initialValue.tags],
      status: [initialValue.status],
      source: [initialValue.source],
      user: [initialValue.user],
      withReminder: [initialValue.withReminder],
      isUnread: [initialValue.isUnread],
      dateStart: [initialValue.dateStart],
      dateEnd: [initialValue.dateEnd],
    });

    if (this.data.initialFilters) {
      this.isDynamicControl.setValue(true);
    }

    // Add custom validator to check for duplicates
    this.collectionNameControl.addValidators(control => {
      const value = control.value?.trim().toLowerCase();
      if (value && this.data.existingCollections.some(col => col.name.toLowerCase() === value)) {
        return { duplicate: true };
      }
      return null;
    });
  }

  onCancel(): void {
    this.dialogRef.close();
  }

  onConfirm(): void {
    if (this.collectionNameControl.invalid) return;
    const collectionName = this.collectionNameControl.value?.trim();
    if (!collectionName) return;

    if (!this.isDynamicControl.value) {
      this.dialogRef.close({ name: collectionName, isDynamic: false, filters: null });
      return;
    }

    const filters = buildDynamicCollectionFilters(this.filtersForm.value);
    if (!this.backlogFilterService.hasActiveDynamicFilters(filters)) {
      this.filtersError = true;
      return;
    }

    this.filtersError = false;
    this.dialogRef.close({ name: collectionName, isDynamic: true, filters });
  }
}
