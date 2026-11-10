import { ElementRef } from '@angular/core';

// Hidden menu triggers are position: fixed, but a transformed ancestor (the storylines
// panel flips its scroll container with rotateX to put the scrollbar on top) turns fixed into
// relative-to-that-ancestor. Offset the cursor by where the trigger's origin really renders.
export function moveTriggerToCursor(
  trigger: ElementRef<HTMLElement>,
  position: { x: number; y: number },
  event: MouseEvent
): void {
  const rect = trigger.nativeElement.getBoundingClientRect();
  position.x = event.clientX - (rect.left - position.x);
  position.y = event.clientY - (rect.top - position.y);
}
