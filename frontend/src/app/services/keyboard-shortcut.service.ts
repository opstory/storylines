import { Injectable } from '@angular/core';
import hotkeys from 'hotkeys-js';

@Injectable({
  providedIn: 'root',
})
export class KeyboardShortcutService {
  constructor() {}

  // `shouldHandle` lets a shortcut opt out of handling (and preventDefault) so the
  // browser's native behavior (e.g. copying a text selection on Ctrl+C) still runs
  // when the shortcut doesn't apply to the current state.
  registerShortcut(
    keys: string,
    callback: (event: KeyboardEvent) => void,
    shouldHandle?: (event: KeyboardEvent) => boolean
  ) {
    hotkeys(keys, event => {
      if (shouldHandle && !shouldHandle(event)) return;
      event.preventDefault();
      callback(event);
    });
  }

  unregisterShortcut(keys: string) {
    hotkeys.unbind(keys);
  }
}
