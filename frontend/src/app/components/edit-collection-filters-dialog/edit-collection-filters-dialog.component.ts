import { Component, Inject } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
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
import { Collection } from '../../models/organizations';

@Component({
  selector: 'app-edit-collection-filters-dialog',
  imports: [
    CommonModule,
    SharedMaterialModule,
    ReactiveFormsModule,
    DynamicCollectionFiltersFieldsComponent,
  ],
  templateUrl: './edit-collection-filters-dialog.component.html',
  styleUrl: './edit-collection-filters-dialog.component.scss',
})
export class EditCollectionFiltersDialogComponent {
  filtersForm: FormGroup;
  filtersError = false;

  constructor(
    private fb: FormBuilder,
    private backlogFilterService: BacklogFilterService,
    public dialogRef: MatDialogRef<EditCollectionFiltersDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { collection: Collection }
  ) {
    const initialValue = dynamicCollectionFiltersToFormValue(
      this.data.collection.filters ?? defaultDynamicCollectionFilters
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
  }

  onCancel(): void {
    this.dialogRef.close();
  }

  onConfirm(): void {
    const filters: DynamicCollectionFilters = buildDynamicCollectionFilters(this.filtersForm.value);
    if (!this.backlogFilterService.hasActiveDynamicFilters(filters)) {
      this.filtersError = true;
      return;
    }
    this.filtersError = false;
    this.dialogRef.close(filters);
  }
}
