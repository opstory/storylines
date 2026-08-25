import {
  Component,
  Input,
  OnInit,
  HostListener,
  OnDestroy,
  inject,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { FormsModule } from '@angular/forms';
import { AttachmentService, Attachment, UploadProgress } from '../../services/attachment.service';
import { CardsService } from '../../services/cards.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuTrigger } from '@angular/material/menu';
import { Subscription } from 'rxjs';
import { CounterComponent } from '../counter/counter.component';
import { AttachmentViewerDialogComponent } from '../attachment-viewer-dialog/attachment-viewer-dialog.component';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-attachment-manager',
  templateUrl: './attachment-manager.component.html',
  styleUrls: ['./attachment-manager.component.scss'],
  standalone: true,
  imports: [CommonModule, SharedMaterialModule, FormsModule, CounterComponent],
})
export class AttachmentManagerComponent implements OnInit, OnDestroy {
  @Input() cardId!: string;
  @Input() featuredAttachmentId: string | null = null;

  // Context menu properties
  @ViewChild('menuTrigger', { read: MatMenuTrigger })
  menuTrigger!: MatMenuTrigger;
  public contextMenuPosition = { x: 0, y: 0 };
  selectedAttachment: Attachment | null = null;

  private attachmentService = inject(AttachmentService);
  private cardsService = inject(CardsService);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private translate = inject(TranslateService);

  attachments: Attachment[] = [];
  uploading = false;
  uploadProgress = 0;
  dragOver = false;
  loading = false;
  private subscriptions: Subscription[] = [];
  thumbnailUrls: Map<string, string> = new Map(); // Cache for thumbnail blob URLs
  thumbnailLoading: Set<string> = new Set(); // Track which thumbnails are loading

  ngOnInit() {
    this.loadAttachments();
  }

  ngOnDestroy() {
    this.subscriptions.forEach(sub => sub.unsubscribe());
    // Clean up blob URLs to prevent memory leaks
    this.thumbnailUrls.forEach(url => URL.revokeObjectURL(url));
    this.thumbnailUrls.clear();
    this.thumbnailLoading.clear();
  }

  loadAttachments() {
    if (!this.cardId) return;

    this.loading = true;

    // Clean up existing thumbnail URLs
    this.thumbnailUrls.forEach(url => URL.revokeObjectURL(url));
    this.thumbnailUrls.clear();
    this.thumbnailLoading.clear();

    const sub = this.attachmentService.getAttachments(this.cardId).subscribe({
      next: attachments => {
        this.attachments = attachments;
        this.loading = false;
        // Load thumbnails for image attachments
        this.loadThumbnails();
      },
      error: error => {
        console.error('Error loading attachments:', error);
        this.loading = false;
        this.snackBar.open(
          this.translate.instant('attachments.loadError'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
      },
    });
    this.subscriptions.push(sub);
  }

  private loadThumbnails() {
    this.attachments.forEach(attachment => {
      if (
        attachment.is_image &&
        attachment.has_thumbnail &&
        !this.thumbnailUrls.has(attachment.id)
      ) {
        this.thumbnailLoading.add(attachment.id);
        const sub = this.attachmentService.getThumbnailBlob(attachment.id).subscribe({
          next: blob => {
            const url = URL.createObjectURL(blob);
            this.thumbnailUrls.set(attachment.id, url);
            this.thumbnailLoading.delete(attachment.id);
          },
          error: error => {
            console.error('Error loading thumbnail:', error);
            this.thumbnailLoading.delete(attachment.id);
          },
        });
        this.subscriptions.push(sub);
      }
    });
  }

  // File input handler
  onFileSelected(event: any) {
    const files = event.target.files;
    if (files) {
      this.handleFiles(Array.from(files));
    }
    // Reset the input value so the same file can be selected again
    event.target.value = '';
  }

  // Copy/paste handler
  @HostListener('window:paste', ['$event'])
  onPaste(event: ClipboardEvent) {
    const items = event.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];

      if (item.type.indexOf('image') !== -1) {
        const file = item.getAsFile();
        if (file) {
          // Generate filename for pasted image
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const renamedFile = new File([file], `pasted-image-${timestamp}.png`, {
            type: file.type,
          });
          this.handleFiles([renamedFile]);
        }
      }
    }
  }

  public handleFiles(files: File[]) {
    if (files.length === 0) return;

    files.forEach(file => this.uploadFile(file));
  }

  private uploadFile(file: File) {
    this.uploading = true;
    this.uploadProgress = 0;

    const sub = this.attachmentService.uploadAttachment(this.cardId, file).subscribe({
      next: (event: UploadProgress) => {
        if (event.type === 'progress' && event.progress !== undefined) {
          this.uploadProgress = event.progress;
        } else if (event.type === 'complete') {
          this.uploading = false;
          this.uploadProgress = 0;
          this.loadAttachments();
          this.snackBar.open(
            this.translate.instant('attachments.uploadSuccess'),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        }
      },
      error: error => {
        console.error('Upload failed:', error);
        this.uploading = false;
        this.uploadProgress = 0;
        let errorMessage = this.translate.instant('attachments.uploadError');
        if (error.error?.detail) {
          errorMessage = error.error.detail;
        }
        this.snackBar.open(errorMessage, this.translate.instant('common.close'), {
          duration: 5000,
        });
      },
    });
    this.subscriptions.push(sub);
  }

  downloadAttachment(attachment: Attachment) {
    const sub = this.attachmentService.downloadAttachment(attachment.id).subscribe({
      next: blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = attachment.original_filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      },
      error: error => {
        console.error('Download failed:', error);
        this.snackBar.open(
          this.translate.instant('attachments.downloadError'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
      },
    });
    this.subscriptions.push(sub);
  }

  deleteAttachment(attachment: Attachment) {
    const sub = this.attachmentService.deleteAttachment(attachment.id).subscribe({
      next: () => {
        // Clean up thumbnail URL for deleted attachment
        const thumbnailUrl = this.thumbnailUrls.get(attachment.id);
        if (thumbnailUrl) {
          URL.revokeObjectURL(thumbnailUrl);
          this.thumbnailUrls.delete(attachment.id);
        }
        this.loadAttachments();
        this.snackBar.open(
          this.translate.instant('attachments.deleteSuccess'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
      },
      error: error => {
        console.error('Delete failed:', error);
        this.snackBar.open(
          this.translate.instant('attachments.deleteError'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
      },
    });
    this.subscriptions.push(sub);
  }

  openAttachment(attachment: Attachment) {
    const dialogRef = this.dialog.open(AttachmentViewerDialogComponent, {
      data: { attachment },
      maxWidth: '90vw',
      maxHeight: '90vh',
      panelClass: 'attachment-viewer-dialog-container',
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result?.deleted) {
        // Reload attachments if the attachment was deleted
        this.loadAttachments();
      }
    });
  }

  formatFileSize(bytes: number): string {
    return this.attachmentService.formatFileSize(bytes);
  }

  getFileIcon(contentType: string): string {
    return this.attachmentService.getFileIcon(contentType);
  }

  getThumbnailUrl(attachment: Attachment): string | null {
    if (attachment.is_image && attachment.has_thumbnail)
      return this.thumbnailUrls.get(attachment.id) || null;

    return null;
  }

  isThumbnailLoading(attachment: Attachment): boolean {
    return this.thumbnailLoading.has(attachment.id);
  }

  openFileSelector() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.multiple = true;
    fileInput.accept =
      '.jpg,.jpeg,.png,.gif,.bmp,.webp,.pdf,.doc,.docx,.xlsx,.ods,.txt,.zip,.rar,.md,.mp4,.mov,.avi';
    fileInput.addEventListener('change', event => {
      this.onFileSelected(event);
    });
    fileInput.click();
  }

  // Context menu methods
  onAttachmentRightClick(event: MouseEvent, attachment: Attachment): void {
    event.preventDefault();
    event.stopPropagation();

    this.contextMenuPosition.x = event.clientX;
    this.contextMenuPosition.y = event.clientY;
    this.selectedAttachment = attachment;

    this.menuTrigger.openMenu();
  }

  onAttachmentClick(event: MouseEvent, attachment: Attachment): void {
    // Only open on left click, not right click
    if (event.button === 0) this.openAttachment(attachment);
  }

  isFeatured(attachment: Attachment): boolean {
    return this.featuredAttachmentId === attachment.id;
  }

  setAsFeatured(attachment: Attachment): void {
    if (this.isFeatured(attachment)) return;

    this.cardsService.updateCard(this.cardId, { featured_attachment_id: attachment.id });
    this.snackBar.open(
      this.translate.instant('attachments.setFeaturedSuccess'),
      this.translate.instant('common.close'),
      {
        duration: 2000,
      }
    );
  }

  unsetAsFeatured(attachment: Attachment): void {
    if (!this.isFeatured(attachment)) return;

    this.cardsService.updateCard(this.cardId, { featured_attachment_id: null });
    this.snackBar.open(
      this.translate.instant('attachments.unsetFeaturedSuccess'),
      this.translate.instant('common.close'),
      {
        duration: 2000,
      }
    );
  }
}
