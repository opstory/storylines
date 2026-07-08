import {
  Component,
  Output,
  EventEmitter,
  HostListener,
  OnDestroy,
  inject,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { FormsModule } from '@angular/forms';
import { AttachmentService, UploadProgress } from '../../services/attachment.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatMenuTrigger } from '@angular/material/menu';
import { Subscription } from 'rxjs';
import { CounterComponent } from '../counter/counter.component';
import { TranslateService } from '@ngx-translate/core';

export interface PendingAttachment {
  id: string;
  file: File;
  previewUrl?: string;
  uploadProgress?: number;
  uploading?: boolean;
  error?: string;
}

@Component({
  selector: 'app-pending-attachment-manager',
  templateUrl: './pending-attachment-manager.component.html',
  styleUrls: ['./pending-attachment-manager.component.scss'],
  standalone: true,
  imports: [CommonModule, SharedMaterialModule, FormsModule, CounterComponent],
})
export class PendingAttachmentManagerComponent implements OnDestroy {
  @Output() attachmentsChange = new EventEmitter<PendingAttachment[]>();

  // Context menu properties
  @ViewChild('menuTrigger', { read: MatMenuTrigger })
  menuTrigger!: MatMenuTrigger;
  public contextMenuPosition = { x: 0, y: 0 };
  selectedAttachment: PendingAttachment | null = null;

  private readonly attachmentService = inject(AttachmentService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly translate = inject(TranslateService);

  pendingAttachments: PendingAttachment[] = [];
  dragOver = false;
  private readonly subscriptions: Subscription[] = [];
  private idCounter = 0;

  ngOnDestroy() {
    for (const sub of this.subscriptions) sub.unsubscribe();

    // Clean up preview URLs to prevent memory leaks
    for (const attachment of this.pendingAttachments) {
      if (attachment.previewUrl) {
        URL.revokeObjectURL(attachment.previewUrl);
      }
    }
  }

  // File input handler
  onFileSelected(event: any) {
    const files = event.target.files;
    if (files) this.handleFiles(Array.from(files));
    // Reset the input value so the same file can be selected again
    event.target.value = '';
  }

  // Copy/paste handler
  @HostListener('window:paste', ['$event'])
  onPaste(event: ClipboardEvent) {
    const items = event.clipboardData?.items;
    if (!items) return;

    for (const item of Array.from(items)) {
      if (item.type.includes('image')) {
        const file = item.getAsFile();
        if (file) {
          // Generate filename for pasted image
          const timestamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
          const renamedFile = new File([file], `pasted-image-${timestamp}.png`, {
            type: file.type,
          });
          this.handleFiles([renamedFile]);
        }
      }
    }
  }

  // Drag and drop handlers
  @HostListener('dragover', ['$event'])
  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.dragOver = true;
  }

  @HostListener('dragleave', ['$event'])
  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.dragOver = false;
  }

  @HostListener('drop', ['$event'])
  onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.dragOver = false;

    const files = event.dataTransfer?.files;
    if (files) this.handleFiles(Array.from(files));
  }

  public handleFiles(files: File[]) {
    if (files.length === 0) return;
    for (const file of files) this.addPendingAttachment(file);
  }

  private addPendingAttachment(file: File) {
    const id = `pending_${++this.idCounter}`;
    const pendingAttachment: PendingAttachment = {
      id,
      file,
      uploading: false,
      uploadProgress: 0,
    };

    // Create preview URL for images
    if (file.type.startsWith('image/')) pendingAttachment.previewUrl = URL.createObjectURL(file);

    this.pendingAttachments.push(pendingAttachment);
    this.emitAttachmentsChange();

    this.snackBar.open(
      this.translate.instant('attachments.pending.fileAdded', { name: file.name }),
      this.translate.instant('common.close'),
      {
        duration: 2000,
      }
    );
  }

  public removePendingAttachment(attachment: PendingAttachment) {
    // Clean up preview URL
    if (attachment.previewUrl) URL.revokeObjectURL(attachment.previewUrl);

    this.pendingAttachments = this.pendingAttachments.filter(a => a.id !== attachment.id);
    this.emitAttachmentsChange();
  }

  private emitAttachmentsChange() {
    this.attachmentsChange.emit([...this.pendingAttachments]);
  }

  // Upload pending attachments to a specific card after it's created
  public async uploadPendingAttachments(cardId: string): Promise<void> {
    const uploadPromises = this.pendingAttachments.map(attachment =>
      this.uploadAttachment(cardId, attachment)
    );

    try {
      await Promise.all(uploadPromises);
      this.snackBar.open(
        this.translate.instant('attachments.pending.allUploaded'),
        this.translate.instant('common.close'),
        {
          duration: 3000,
        }
      );
    } catch (error) {
      console.error('Error uploading some attachments:', error);
      this.snackBar.open(
        this.translate.instant('attachments.pending.partialUploadError'),
        this.translate.instant('common.close'),
        {
          duration: 5000,
        }
      );
    }
  }

  private uploadAttachment(cardId: string, attachment: PendingAttachment): Promise<void> {
    return new Promise((resolve, reject) => {
      attachment.uploading = true;
      attachment.uploadProgress = 0;

      const sub = this.attachmentService.uploadAttachment(cardId, attachment.file).subscribe({
        next: (event: UploadProgress) => {
          if (event.type === 'progress' && event.progress !== undefined) {
            attachment.uploadProgress = event.progress;
          } else if (event.type === 'complete') {
            attachment.uploading = false;
            attachment.uploadProgress = 100;
            resolve();
          }
        },
        error: error => {
          console.error('Upload failed:', error);
          attachment.uploading = false;
          attachment.error =
            error.error?.detail || this.translate.instant('attachments.uploadError');
          reject(
            new Error(error.error?.detail || this.translate.instant('attachments.uploadError'))
          );
        },
      });
      this.subscriptions.push(sub);
    });
  }

  formatFileSize(bytes: number): string {
    return this.attachmentService.formatFileSize(bytes);
  }

  getFileIcon(contentType: string): string {
    return this.attachmentService.getFileIcon(contentType);
  }

  openFileSelector() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.multiple = true;
    fileInput.accept =
      '.jpg,.jpeg,.png,.gif,.bmp,.webp,.pdf,.doc,.docx,.txt,.zip,.rar,.md,.mp4,.mov,.avi';
    fileInput.addEventListener('change', event => {
      this.onFileSelected(event);
    });
    fileInput.click();
  }

  // Context menu methods
  onAttachmentRightClick(event: MouseEvent, attachment: PendingAttachment): void {
    event.preventDefault();
    event.stopPropagation();

    this.contextMenuPosition.x = event.clientX;
    this.contextMenuPosition.y = event.clientY;
    this.selectedAttachment = attachment;

    this.menuTrigger.openMenu();
  }

  public hasAttachments(): boolean {
    return this.pendingAttachments.length > 0;
  }
}
