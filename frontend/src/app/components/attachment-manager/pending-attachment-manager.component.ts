import { Component, Output, EventEmitter, HostListener, OnDestroy, inject, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ButtonComponent, IconButtonComponent, IconComponent } from '@design-system-rte/angular';
import { AttachmentService, UploadProgress } from '../../services/attachment.service';
import { Subscription } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { generatePastedImageFilename } from '../../utils/clipboard';

const MAX_ATTACHMENT_SIZE_BYTES = 2 * 1024 * 1024; // 2 Mo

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
  imports: [CommonModule, TranslateModule, ButtonComponent, IconButtonComponent, IconComponent],
})
export class PendingAttachmentManagerComponent implements OnDestroy {
  @Output() attachmentsChange = new EventEmitter<PendingAttachment[]>();

  @ViewChild('fileInput') fileInput!: { nativeElement: HTMLInputElement };

  private readonly attachmentService = inject(AttachmentService);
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
  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files) this.handleFiles(Array.from(input.files));
    // Reset the input value so the same file can be selected again
    input.value = '';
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
          const renamedFile = new File([file], generatePastedImageFilename(), {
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

    if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      pendingAttachment.error = this.translate.instant('attachments.pending.tooLarge');
    } else if (file.type.startsWith('image/')) {
      pendingAttachment.previewUrl = URL.createObjectURL(file);
    }

    this.pendingAttachments.push(pendingAttachment);
    this.emitAttachmentsChange();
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
    const validAttachments = this.pendingAttachments.filter(a => !a.error);
    const uploadPromises = validAttachments.map(attachment => this.uploadAttachment(cardId, attachment));

    try {
      await Promise.all(uploadPromises);
    } catch (error) {
      console.error('Error uploading some attachments:', error);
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
    this.fileInput.nativeElement.click();
  }

  public hasAttachments(): boolean {
    return this.pendingAttachments.length > 0;
  }
}
