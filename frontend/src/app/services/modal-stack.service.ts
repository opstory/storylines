import { Injectable, NgZone, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';

// Tracks whether any modal is currently open, across both Angular Material's
// MatDialog (auto-tracked via its own `openDialogs` registry) and the RTE design
// system's `rteModal` directive, which has no registry of its own. Components
// built on `rteModal` must register themselves explicitly via `registerCustomModal`.
@Injectable({
  providedIn: 'root',
})
export class ModalStackService {
  private readonly matDialog = inject(MatDialog);
  private readonly ngZone = inject(NgZone);
  private customOpenCount = 0;

  get isAnyModalOpen(): boolean {
    return this.matDialog.openDialogs.length > 0 || this.customOpenCount > 0;
  }

  // Call when a non-MatDialog modal opens (typically from `ngAfterViewInit`,
  // alongside the `showModal()` call). Returns a disposer to call once, when the
  // modal closes or its host component is destroyed.
  registerCustomModal(): () => void {
    this.customOpenCount++;

    // RTE's `ModalDirective.showModal()` flips its internal `isOpen` state two
    // requestAnimationFrame ticks later, with no explicit change-detection call
    // afterward (unlike its own DropdownDirective, which calls
    // `ChangeDetectorRef.detectChanges()` after positioning itself). If that
    // delayed flip lands outside a point Angular is about to tick anyway, the
    // modal is internally open but stays unpainted until some unrelated event
    // nudges change detection. Forcing our own re-entry into the zone on the
    // same two-frame schedule closes that gap instead of leaving it to chance.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.ngZone.run(() => {});
      });
    });

    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.customOpenCount--;
    };
  }
}
