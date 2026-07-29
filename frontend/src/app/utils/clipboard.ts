// Copy plain text to the clipboard, falling back to document.execCommand for
// browsers/contexts where the async Clipboard API isn't available (e.g. non-secure origins).
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy fallback below
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  let success = false;
  try {
    success = document.execCommand('copy');
  } catch {
    success = false;
  }
  document.body.removeChild(textarea);
  return success;
}

// Clipboard images come with a generic name (or none at all), so give them a unique one
export function generatePastedImageFilename(): string {
  const timestamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
  return `pasted-image-${timestamp}.png`;
}
