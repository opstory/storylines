export interface CaretClientPosition {
  x: number;
  y: number;
  height: number;
}

// Computed style properties that affect text layout/metrics and must be copied onto the
// mirror element so it wraps and measures text exactly like the real input/textarea.
const MIRRORED_STYLE_PROPS = [
  'boxSizing',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderStyle',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'fontVariant',
  'letterSpacing',
  'wordSpacing',
  'textTransform',
  'textIndent',
  'lineHeight',
];

/**
 * Computes the viewport position of the caret at `index` inside a text input/textarea, using
 * the standard "mirror div" trick: an offscreen div copies the element's box model and font
 * metrics, is filled with the text up to `index`, and a marker span's position within it gives
 * the caret's offset from the element's own top-left corner.
 */
export function getCaretClientPosition(
  el: HTMLTextAreaElement | HTMLInputElement,
  index: number
): CaretClientPosition {
  const isInput = el.tagName === 'INPUT';
  const computed = window.getComputedStyle(el);

  const mirror = document.createElement('div');
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.top = '0';
  mirror.style.left = '0';
  mirror.style.whiteSpace = isInput ? 'pre' : 'pre-wrap';
  mirror.style.wordWrap = 'break-word';
  mirror.style.overflowWrap = 'break-word';
  mirror.style.width = isInput ? 'auto' : computed.width;

  for (const prop of MIRRORED_STYLE_PROPS) {
    (mirror.style as unknown as Record<string, string>)[prop] = (
      computed as unknown as Record<string, string>
    )[prop];
  }

  mirror.textContent = el.value.slice(0, index);

  const marker = document.createElement('span');
  marker.textContent = '​';
  mirror.appendChild(marker);

  document.body.appendChild(mirror);
  const elRect = el.getBoundingClientRect();
  const mirrorRect = mirror.getBoundingClientRect();
  const markerRect = marker.getBoundingClientRect();
  document.body.removeChild(mirror);

  return {
    x: elRect.left + (markerRect.left - mirrorRect.left) - el.scrollLeft,
    y: elRect.top + (markerRect.top - mirrorRect.top) - el.scrollTop,
    height: markerRect.height || parseFloat(computed.lineHeight) || 16,
  };
}
