import {
  AfterViewInit,
  Component,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnDestroy,
  Output,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ButtonComponent, IconButtonComponent, IconComponent, ModalDirective } from '@design-system-rte/angular';
import { ParsedCardData } from '../../services/card-parser.service';
import { CardPreviewComponent } from '../card/card-preview/card-preview.component';
import { CardsService } from '../../services/cards.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ModalStackService } from '../../services/modal-stack.service';

@Component({
  selector: 'app-paste-preview-dialog',
  standalone: true,
  imports: [CommonModule, TranslateModule, ButtonComponent, IconButtonComponent, IconComponent, ModalDirective, CardPreviewComponent],
  templateUrl: './paste-preview-dialog.component.html',
  styleUrls: ['./paste-preview-dialog.component.scss'],
})
export class PastePreviewDialogComponent implements AfterViewInit, OnDestroy {
  @Input() cards: ParsedCardData[] = [];
  @Output() created = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  @ViewChild('modalHost') modalHost!: ModalDirective;

  localCards: ParsedCardData[] = [];
  isCreating = false;
  errorMessage: string | null = null;

  readonly cardsService = inject(CardsService);
  readonly translate = inject(TranslateService);
  private readonly modalStackService = inject(ModalStackService);
  private unregisterModal?: () => void;

  get currentDateExample(): string {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}h${minutes}`;
  }

  ngAfterViewInit(): void {
    this.localCards = [...this.cards];
    this.modalHost.showModal();
    this.unregisterModal = this.modalStackService.registerCustomModal();
  }

  ngOnDestroy(): void {
    this.unregisterModal?.();
  }

  // The DS modal has no output for closes it triggers itself (Escape, click outside),
  // so without this the host never learns the dialog closed and can't reopen it.
  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.cancelled.emit();
  }

  removeCard(index: number): void {
    this.localCards.splice(index, 1);

    if (this.localCards.length === 0) {
      this.cancelled.emit();
      this.modalHost.close();
    }
  }

  onCancelClick(): void {
    this.cancelled.emit();
  }

  async createCards(): Promise<void> {
    this.isCreating = true;
    this.errorMessage = null;

    try {
      await this.cardsService.createMultipleCardsAsync(this.localCards);
      this.created.emit();
      this.modalHost.close();
    } catch (error: any) {
      this.isCreating = false;
      const errorMsg = error?.message || this.translate.instant('pastePreview.createError');
      this.errorMessage = errorMsg;
      console.error('Error creating cards:', error);
    }
  }
}
