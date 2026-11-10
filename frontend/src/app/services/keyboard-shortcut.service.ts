import { Injectable, inject } from '@angular/core';
import hotkeys from 'hotkeys-js';
import { ModalStackService } from './modal-stack.service';

@Injectable({
  providedIn: 'root',
})
export class KeyboardShortcutService {
  private readonly modalStack = inject(ModalStackService);

  // Tracks the exact wrapped handler bound for each key string, so it can be
  // unbound by reference. hotkeys-js normalizes aliases like 'del'/'delete'/
  // 'backspace' to the same key codes, so a bare `hotkeys.unbind(keys)` would
  // also rip out unrelated shortcuts registered elsewhere under a different
  // alias for the same physical key. Unbinding the specific function instead
  // leaves those untouched.
  private readonly boundHandlers = new Map<string, (event: KeyboardEvent) => void>();

  // `shouldHandle` lets a shortcut opt out of handling (and preventDefault) so the
  // browser's native behavior (e.g. copying a text selection on Ctrl+C) still runs
  // when the shortcut doesn't apply to the current state.
  //
  // By default a shortcut is paused while any modal is open (MatDialog or an
  // rteModal-based component, see ModalStackService): most shortcuts belong to a
  // backlog/toolbar-level component and must not fire behind a modal (e.g. arrow-key
  // card navigation while the help dialog is open). Pass
  // `allowInDialog: true` for shortcuts owned by a dialog itself (e.g. delete/save/
  // copy inside CardDetailDialogComponent), which must stay active for as long as
  // their own dialog is the one open.
  registerShortcut(
    keys: string,
    callback: (event: KeyboardEvent) => void,
    shouldHandle?: (event: KeyboardEvent) => boolean,
    allowInDialog = false
  ) {
    // Re-registering the same key string (e.g. a component re-initializing)
    // would otherwise leak the previous handler alongside the new one.
    this.unregisterShortcut(keys);

    const handler = (event: KeyboardEvent) => {
      if (!allowInDialog && this.modalStack.isAnyModalOpen) return;
      if (shouldHandle && !shouldHandle(event)) return;
      event.preventDefault();
      callback(event);
    };
    this.boundHandlers.set(keys, handler);
    hotkeys(keys, handler);
  }

  unregisterShortcut(keys: string) {
    const handler = this.boundHandlers.get(keys);
    if (!handler) return;
    hotkeys.unbind(keys, handler);
    this.boundHandlers.delete(keys);
  }
}
