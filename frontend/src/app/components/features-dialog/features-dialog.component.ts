import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDividerModule } from '@angular/material/divider';
import { TranslatePipe } from '@ngx-translate/core';
import { FeaturesService } from '../../services/features.service';
import { ReleaseNote } from '../../models/feature';

@Component({
  selector: 'app-features-dialog',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatDividerModule,
    TranslatePipe,
  ],
  templateUrl: './features-dialog.component.html',
  styleUrl: './features-dialog.component.scss',
})
export class FeaturesDialogComponent implements OnInit {
  releaseNotes: ReleaseNote[] = [];

  constructor(
    private featuresService: FeaturesService,
    private dialogRef: MatDialogRef<FeaturesDialogComponent>
  ) {}

  ngOnInit(): void {
    this.featuresService.getReleaseNotes().subscribe(notes => {
      this.releaseNotes = notes;
    });
  }

  isVersionNew(note: ReleaseNote): boolean {
    return !this.featuresService.isVersionSeen(note.key);
  }

  closeDialog(): void {
    this.featuresService.markAllVersionsAsSeen();
    this.dialogRef.close();
  }
}
