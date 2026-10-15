import { ComponentRef, Injector } from '@angular/core';
import { FlexibleConnectedPositionStrategy, Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { MentionSuggestionsComponent } from './mention-suggestions.component';
import {
  applyMention,
  filterMentionCandidates,
  findActiveMention,
  MentionMatch,
} from './mention.util';
import { getCaretClientPosition } from './caret-coordinates';

type MentionElement = HTMLTextAreaElement | HTMLInputElement;

/**
 * Drives a GitHub-issues-style "@" mention popup for a single text input/textarea: watches
 * native input events for an "@query" token, shows a caret-anchored overlay filtered to
 * matching candidates, and replaces the token in place on selection.
 *
 * Usage: instantiate once per field, wire its native `input`/`keydown` events to
 * `handleInput`/`handleKeydown`, and call `close()` from `ngOnDestroy`.
 */
export class MentionController {
  private overlayRef: OverlayRef | null = null;
  private positionStrategy: FlexibleConnectedPositionStrategy | null = null;
  private componentRef: ComponentRef<MentionSuggestionsComponent> | null = null;
  private target: MentionElement | null = null;
  private match: MentionMatch | null = null;
  private candidates: string[] = [];
  private activeIndex = 0;

  constructor(
    private readonly overlay: Overlay,
    private readonly injector: Injector,
    private readonly getCandidates: () => string[]
  ) {}

  get isOpen(): boolean {
    return !!this.overlayRef;
  }

  /** Call from the field's native `input` event. */
  handleInput(event: Event): void {
    const target = event.target as MentionElement;
    const caret = target.selectionStart ?? target.value.length;
    const match = findActiveMention(target.value, caret);

    if (!match) {
      this.close();
      return;
    }

    this.target = target;
    this.match = match;
    this.activeIndex = 0;
    this.candidates = filterMentionCandidates(this.getCandidates(), match.query);
    this.open();
    this.renderState();
  }

  /**
   * Call from the field's `keydown` event, before any other handling of that key. Returns
   * true if the popup consumed the key (caller should stop further processing).
   */
  handleKeydown(event: KeyboardEvent): boolean {
    if (!this.isOpen) return false;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.activeIndex = Math.min(this.activeIndex + 1, this.candidates.length - 1);
        this.renderState();
        return true;
      case 'ArrowUp':
        event.preventDefault();
        this.activeIndex = Math.max(this.activeIndex - 1, 0);
        this.renderState();
        return true;
      case 'Enter':
      case 'Tab':
        if (this.candidates.length === 0) {
          this.close();
          return false;
        }
        event.preventDefault();
        this.select(this.candidates[this.activeIndex]);
        return true;
      case 'Escape':
        event.preventDefault();
        this.close();
        return true;
      default:
        return false;
    }
  }

  close(): void {
    this.overlayRef?.dispose();
    this.overlayRef = null;
    this.positionStrategy = null;
    this.componentRef = null;
    this.target = null;
    this.match = null;
  }

  private select(userId: string): void {
    const target = this.target;
    const match = this.match;
    if (!target || !match) return;

    const caret = target.selectionStart ?? target.value.length;
    const { text, caret: newCaret } = applyMention(target.value, match, caret, userId);

    target.value = text;
    target.setSelectionRange(newCaret, newCaret);
    target.focus();
    // Programmatic value changes don't fire native events on their own; dispatching one lets
    // ngModel/valueChange bindings on the field pick up the change like a real keystroke would.
    target.dispatchEvent(new Event('input', { bubbles: true }));

    this.close();
  }

  private open(): void {
    if (this.overlayRef || !this.target || !this.match) return;

    const caretPosition = getCaretClientPosition(this.target, this.match.start);
    this.positionStrategy = this.overlay
      .position()
      .flexibleConnectedTo({ x: caretPosition.x, y: caretPosition.y, height: caretPosition.height })
      .withPositions([
        { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
        { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
      ]);

    this.overlayRef = this.overlay.create({
      positionStrategy: this.positionStrategy,
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      panelClass: 'mention-suggestions-overlay',
    });

    const portal = new ComponentPortal(MentionSuggestionsComponent, null, this.injector);
    this.componentRef = this.overlayRef.attach(portal);
    this.componentRef.instance.pick.subscribe(userId => this.select(userId));
    this.componentRef.instance.hoverIndex.subscribe(index => {
      this.activeIndex = index;
      this.renderState();
    });
  }

  private renderState(): void {
    if (!this.componentRef || !this.target || !this.match) return;

    // The caret's x position moves as the user types, so re-anchor on every keystroke.
    const caretPosition = getCaretClientPosition(this.target, this.match.start);
    this.positionStrategy?.setOrigin({
      x: caretPosition.x,
      y: caretPosition.y,
      height: caretPosition.height,
    });
    this.overlayRef?.updatePosition();

    this.componentRef.instance.userIds = this.candidates;
    this.componentRef.instance.activeIndex = this.activeIndex;
    this.componentRef.instance.scrollActiveIntoView();
  }
}
