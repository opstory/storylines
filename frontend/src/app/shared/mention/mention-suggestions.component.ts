import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  QueryList,
  ViewChildren,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgxJdenticonModule } from 'ngx-jdenticon';
import { SharedMaterialModule } from '../shared-material.module';
import { mentionDisplayName } from './mention.util';

@Component({
  selector: 'app-mention-suggestions',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule, NgxJdenticonModule],
  templateUrl: './mention-suggestions.component.html',
  styleUrl: './mention-suggestions.component.scss',
})
export class MentionSuggestionsComponent {
  @Input() userIds: string[] = [];
  @Input() activeIndex = 0;

  @Output() pick = new EventEmitter<string>();
  @Output() hoverIndex = new EventEmitter<number>();

  @ViewChildren('itemEl') private itemEls!: QueryList<ElementRef<HTMLElement>>;

  readonly displayName = mentionDisplayName;

  // Mousedown (not click) keeps focus on the textarea/input so no blur fires before the
  // pick is processed - preventDefault stops the browser from moving focus to the button.
  onPick(userId: string, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.pick.emit(userId);
  }

  scrollActiveIntoView(): void {
    this.itemEls?.get(this.activeIndex)?.nativeElement.scrollIntoView({ block: 'nearest' });
  }
}
