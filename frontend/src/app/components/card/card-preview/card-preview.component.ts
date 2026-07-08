import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { CardsService } from '../../../services/cards.service';

@Component({
  selector: 'app-card-preview',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule],
  templateUrl: './card-preview.component.html',
  styleUrl: './card-preview.component.scss',
})
export class CardPreviewComponent {
  @Input() card!: any; // Accept any card-like object (Card or ParsedCardData)
  @Input() cardIndex: number = 0;
}
