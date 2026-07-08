import { Injectable } from '@angular/core';
import hotkeys from 'hotkeys-js';

@Injectable({
  providedIn: 'root',
})
export class KeyboardShortcutService {
  constructor() {}

  registerShortcut(keys: string, callback: (event: KeyboardEvent) => void) {
    hotkeys(keys, event => {
      event.preventDefault();
      callback(event);
    });
  }

  unregisterShortcut(keys: string) {
    hotkeys.unbind(keys);
  }
}
