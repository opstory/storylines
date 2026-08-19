import { Component, Inject, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AttachmentService, Attachment } from '../../services/attachment.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DomSanitizer, SafeResourceUrl, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import MarkdownIt from 'markdown-it';
import markdownItTaskLists from 'markdown-it-task-lists';
import { TranslateService } from '@ngx-translate/core';

interface AttachmentViewerDialogData {
  attachment: Attachment;
}

@Component({
  selector: 'app-attachment-viewer-dialog',
  templateUrl: './attachment-viewer-dialog.component.html',
  styleUrls: ['./attachment-viewer-dialog.component.scss'],
  standalone: true,
  imports: [CommonModule, SharedMaterialModule],
})
export class AttachmentViewerDialogComponent implements OnInit, OnDestroy {
  attachment: Attachment;
  imageUrl: string | null = null;
  pdfUrl: string | null = null;
  textContent: string | null = null;
  markdownHtml: SafeHtml | null = null;
  isLoading = false;
  isPdfLoading = false;
  isTextLoading = false;
  private subscriptions: Subscription[] = [];
  private sanitizedUrl: SafeResourceUrl | null = null;
  private md = new MarkdownIt().use(markdownItTaskLists);

  constructor(
    private dialogRef: MatDialogRef<AttachmentViewerDialogComponent>,
    @Inject(MAT_DIALOG_DATA) private data: AttachmentViewerDialogData,
    private attachmentService: AttachmentService,
    private snackBar: MatSnackBar,
    private sanitizer: DomSanitizer,
    private translate: TranslateService
  ) {
    this.attachment = data.attachment;
  }

  ngOnInit() {
    if (this.attachment.is_image) this.loadFullImage();
    if (this.isDisplayablePdf()) this.loadPdfUrl();
    if (this.isTextFile()) this.loadTextContent();
  }

  ngOnDestroy() {
    this.subscriptions.forEach(sub => sub.unsubscribe());
    if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
    if (this.pdfUrl) URL.revokeObjectURL(this.pdfUrl);
  }

  private loadFullImage() {
    this.isLoading = true;
    const sub = this.attachmentService.downloadAttachment(this.attachment.id).subscribe({
      next: blob => {
        this.imageUrl = URL.createObjectURL(blob);
        this.isLoading = false;
      },
      error: error => {
        console.error('Error loading full image:', error);
        this.isLoading = false;
        this.snackBar.open(
          this.translate.instant('attachments.viewer.imageLoadError'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
      },
    });
    this.subscriptions.push(sub);
  }

  private loadPdfUrl() {
    this.isPdfLoading = true;
    const sub = this.attachmentService.previewAttachment(this.attachment.id).subscribe({
      next: blob => {
        this.pdfUrl = URL.createObjectURL(blob);
        this.isPdfLoading = false;
      },
      error: error => {
        console.error('Error loading PDF:', error);
        this.isPdfLoading = false;
        this.snackBar.open(
          this.translate.instant('attachments.viewer.pdfLoadError'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
      },
    });
    this.subscriptions.push(sub);
  }

  private loadTextContent() {
    this.isTextLoading = true;
    const sub = this.attachmentService.downloadAttachment(this.attachment.id).subscribe({
      next: blob => {
        const reader = new FileReader();
        reader.onload = (e: any) => {
          const content = e.target.result;
          this.textContent = content;

          // If it's a markdown file, render it
          if (this.isMarkdownFile()) {
            const htmlContent = this.md.render(content);
            this.markdownHtml = this.sanitizer.bypassSecurityTrustHtml(htmlContent);
          }

          this.isTextLoading = false;
        };
        reader.onerror = () => {
          console.error('Error reading text file');
          this.isTextLoading = false;
          this.snackBar.open(
            this.translate.instant('attachments.viewer.textReadError'),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        };
        reader.readAsText(blob);
      },
      error: error => {
        console.error('Error loading text file:', error);
        this.isTextLoading = false;
        this.snackBar.open(
          this.translate.instant('attachments.viewer.textLoadError'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
      },
    });
    this.subscriptions.push(sub);
  }

  downloadAttachment() {
    const sub = this.attachmentService.downloadAttachment(this.attachment.id).subscribe({
      next: blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = this.attachment.original_filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);

        this.snackBar.open(
          this.translate.instant('attachments.viewer.downloadStarted'),
          this.translate.instant('common.close'),
          {
            duration: 2000,
          }
        );
      },
      error: error => {
        console.error('Download failed:', error);
        this.snackBar.open(
          this.translate.instant('attachments.viewer.downloadError'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
            panelClass: ['error-snackbar'],
          }
        );
      },
    });
    this.subscriptions.push(sub);
  }

  deleteAttachment() {
    const sub = this.attachmentService.deleteAttachment(this.attachment.id).subscribe({
      next: () => {
        this.snackBar.open(
          this.translate.instant('attachments.viewer.deleteSuccess'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
        this.dialogRef.close({ deleted: true });
      },
      error: error => {
        console.error('Delete failed:', error);
        this.snackBar.open(
          this.translate.instant('attachments.viewer.deleteError'),
          this.translate.instant('common.close'),
          {
            duration: 3000,
            panelClass: ['error-snackbar'],
          }
        );
      },
    });
    this.subscriptions.push(sub);
  }

  closeDialog() {
    this.dialogRef.close();
  }

  formatFileSize(bytes: number): string {
    return this.attachmentService.formatFileSize(bytes);
  }

  getFileIcon(contentType: string): string {
    return this.attachmentService.getFileIcon(contentType);
  }

  getSafePdfUrl(): SafeResourceUrl | null {
    console.log('Get safe pdf');

    if (!this.pdfUrl) return null;
    if (!this.sanitizedUrl)
      this.sanitizedUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.pdfUrl);

    return this.sanitizedUrl;
  }

  isDisplayablePdf(): boolean {
    const displayablePdfTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // docx
      'application/vnd.openxmlformats-officedocument.presentationml.presentation', // pptx
      'application/msword', // doc
      'application/vnd.ms-powerpoint', // ppt
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // xlsx
      'application/vnd.oasis.opendocument.spreadsheet', // ods
    ];
    return displayablePdfTypes.includes(this.attachment.content_type);
  }

  isTextFile(): boolean {
    const textFileExtensions = /\.(txt|md|markdown|json|xml|csv|log)$/i;
    const textContentTypes = [
      'text/plain',
      'text/markdown',
      'text/x-markdown',
      'application/json',
      'application/xml',
      'text/xml',
      'text/csv',
      'text/x-log',
    ];
    const ext = this.attachment.original_filename.match(textFileExtensions);
    return ext !== null || textContentTypes.includes(this.attachment.content_type);
  }

  isMarkdownFile(): boolean {
    const markdownExtensions = /\.(md|markdown)$/i;
    const markdownContentTypes = ['text/markdown', 'text/x-markdown'];
    const ext = this.attachment.original_filename.match(markdownExtensions);
    return ext !== null || markdownContentTypes.includes(this.attachment.content_type);
  }
}
