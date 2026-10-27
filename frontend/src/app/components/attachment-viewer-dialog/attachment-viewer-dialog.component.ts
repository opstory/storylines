import {
  AfterViewInit,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ButtonComponent,
  DropdownDirective,
  DropdownItemConfig,
  DropdownMenuComponent,
  DropdownTriggerDirective,
  IconButtonComponent,
  IconComponent,
  ModalDirective,
} from '@design-system-rte/angular';
import { AttachmentService, Attachment } from '../../services/attachment.service';
import { ModalStackService } from '../../services/modal-stack.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DomSanitizer, SafeResourceUrl, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import MarkdownIt from 'markdown-it';
import markdownItTaskLists from 'markdown-it-task-lists';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

// Matches the DS modal's own delay between close() and tearing the modal down,
// so the host only destroys this component once the fade-out has played
const MODAL_CLOSE_ANIMATION_MS = 200;

@Component({
  selector: 'app-attachment-viewer-dialog',
  templateUrl: './attachment-viewer-dialog.component.html',
  styleUrls: ['./attachment-viewer-dialog.component.scss'],
  standalone: true,
  imports: [
    CommonModule,
    TranslateModule,
    ModalDirective,
    ButtonComponent,
    IconButtonComponent,
    IconComponent,
    DropdownDirective,
    DropdownTriggerDirective,
    DropdownMenuComponent,
  ],
})
export class AttachmentViewerDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input({ required: true }) attachment!: Attachment;
  @Output() closed = new EventEmitter<void>();
  @Output() deleted = new EventEmitter<void>();

  @ViewChild('modalHost') modalHost!: ModalDirective;
  @ViewChild('confirmDeleteModal') confirmDeleteModal!: ModalDirective;

  imageUrl: string | null = null;
  pdfUrl: string | null = null;
  textContent: string | null = null;
  markdownHtml: SafeHtml | null = null;
  isLoading = false;
  isPdfLoading = false;
  isTextLoading = false;
  isActionsMenuOpen = false;
  isConfirmDeleteOpen = false;
  private subscriptions: Subscription[] = [];
  private sanitizedUrl: SafeResourceUrl | null = null;
  private md = new MarkdownIt().use(markdownItTaskLists);
  private readonly modalStackService = inject(ModalStackService);
  private unregisterModal?: () => void;

  constructor(
    private attachmentService: AttachmentService,
    private snackBar: MatSnackBar,
    private sanitizer: DomSanitizer,
    private translate: TranslateService
  ) {}

  // Secondary actions, in the dropdown next to the main "Download" button
  actionsMenuItems: DropdownItemConfig[] = [];

  ngOnInit() {
    this.actionsMenuItems = [
      {
        id: 'delete',
        label: this.translate.instant('attachments.delete'),
        leftIcon: 'delete',
      },
    ];

    if (this.attachment.is_image) this.loadFullImage();
    if (this.isDisplayablePdf()) this.loadPdfUrl();
    if (this.isTextFile()) this.loadTextContent();
  }

  ngAfterViewInit() {
    // The DS modal has no output for the closes it triggers itself (close icon, backdrop,
    // Escape), so its close() is wrapped to learn about every close, whatever the trigger
    const closeModal = this.modalHost.close.bind(this.modalHost);
    this.modalHost.close = () => {
      closeModal();
      this.onModalClosed();
    };
    // Same for the delete confirmation (close icon, backdrop, "Cancel")
    const closeConfirm = this.confirmDeleteModal.close.bind(this.confirmDeleteModal);
    this.confirmDeleteModal.close = () => {
      closeConfirm();
      this.isConfirmDeleteOpen = false;
    };

    this.modalHost.showModal();
    this.unregisterModal = this.modalStackService.registerCustomModal();
    window.addEventListener('keydown', this.onEscapeKey, true);
  }

  ngOnDestroy() {
    this.unregisterModal?.();
    window.removeEventListener('keydown', this.onEscapeKey, true);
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

  // Caught in the capture phase and stopped there: this viewer can be opened from the card
  // detail dialog, a MatDialog that would otherwise close on the same Escape press
  private readonly onEscapeKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;

    event.preventDefault();
    event.stopPropagation();
    if (this.isActionsMenuOpen) this.isActionsMenuOpen = false;
    else if (this.isConfirmDeleteOpen) this.confirmDeleteModal.close();
    else this.modalHost.close();
  };

  private onModalClosed() {
    this.unregisterModal?.();
    window.removeEventListener('keydown', this.onEscapeKey, true);
    setTimeout(() => this.closed.emit(), MODAL_CLOSE_ANIMATION_MS);
  }

  onActionsMenuEvent(event: any): void {
    const itemId = event?.id || event?.item?.id;
    if (itemId === 'delete') this.onDeleteClick();
  }

  onDeleteClick() {
    this.isActionsMenuOpen = false;
    this.confirmDeleteModal.showModal();
    this.isConfirmDeleteOpen = true;
  }

  confirmDelete() {
    this.confirmDeleteModal.close();
    this.deleteAttachment();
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
        this.deleted.emit();
        this.modalHost.close();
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

  formatFileSize(bytes: number): string {
    return this.attachmentService.formatFileSize(bytes);
  }

  getFileIcon(contentType: string): string {
    return this.attachmentService.getFileRteIcon(contentType);
  }

  getSafePdfUrl(): SafeResourceUrl | null {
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
