import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import {
  DropdownItemConfig,
  SplitButtonComponent as RteSplitButtonComponent,
} from '@design-system-rte/angular';
import {
  SplitButtonItemProps,
  SplitButtonPosition,
} from '@design-system-rte/core/components/split-button/split-button.interface';

/**
 * The DS's rte-split-button, plus the one thing it lacks: reporting which menu item was picked.
 * Its menu is rendered in the overlay root, tagged with the id of the dropdown inside this
 * button, so item clicks and key presses are matched against that menu at the document level.
 */
@Component({
  selector: 'app-split-button',
  standalone: true,
  imports: [RteSplitButtonComponent],
  template: `
    <rte-split-button
      #splitButton
      [label]="label"
      [icon]="$any(icon) ?? null"
      [appearance]="variant"
      [size]="size"
      [position]="menuPosition"
      [options]="options"
      [ariaLabelRight]="menuAriaLabel"
      (clickLeftButton)="mainClick.emit()"
    />
  `,
})
export class SplitButtonComponent implements OnInit, OnDestroy {
  @Input({ required: true }) label!: string;
  @Input() icon?: string;
  @Input() variant: 'primary' | 'secondary' = 'primary';
  @Input() size: 's' | 'm' | 'l' = 'm';
  @Input() items: DropdownItemConfig[] = [];
  @Input() menuAriaLabel?: string;
  @Input() menuPosition: SplitButtonPosition = 'bottom-end';
  @Output() mainClick = new EventEmitter<void>();
  @Output() itemSelected = new EventEmitter<string>();

  @ViewChild('splitButton') splitButton?: RteSplitButtonComponent;

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  // The DS types its options without leftIcon, which its menu items do render
  get options(): SplitButtonItemProps[] {
    return this.items as SplitButtonItemProps[];
  }

  ngOnInit() {
    document.addEventListener('click', this.onDocumentEvent, true);
    document.addEventListener('keydown', this.onDocumentEvent, true);
  }

  ngOnDestroy() {
    document.removeEventListener('click', this.onDocumentEvent, true);
    document.removeEventListener('keydown', this.onDocumentEvent, true);
  }

  isMenuOpen(): boolean {
    return !!this.ownMenu()?.querySelector('.rte-dropdown-menu.open');
  }

  closeMenu() {
    if (!this.isMenuOpen()) return;
    // The DS dropdown only closes itself on an outside mousedown
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    this.splitButton?.isOpen.set(false);
  }

  private ownMenu(): Element | null {
    const dropdownId = this.host
      .querySelector('[data-dropdown-id]')
      ?.getAttribute('data-dropdown-id');
    return dropdownId
      ? document.querySelector(`rte-dropdown-menu[data-menu-id="${dropdownId}"]`)
      : null;
  }

  private readonly onDocumentEvent = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return;

    const menu = this.ownMenu();
    const menuItem = (event.target as Element | null)?.closest('li[role="menuitem"]');
    if (!menu || !menuItem || !menu.contains(menuItem)) return;

    const index = Array.from(menu.querySelectorAll('li[role="menuitem"]')).indexOf(menuItem);
    const item = this.items[index];
    if (!item?.id || item.disabled) return;

    // The DS leaves its chevron marked as expanded after a pick
    this.splitButton?.isOpen.set(false);
    this.itemSelected.emit(item.id);
  };
}
