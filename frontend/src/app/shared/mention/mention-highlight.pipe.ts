import { Pipe, PipeTransform, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { escapeHtml, highlightMentions } from './mention.util';

/** Renders plain text with "@" mentions shortened, e.g. "@foo@storylines.com" -> "@foo". */
@Pipe({ name: 'mentionHighlight', standalone: true })
export class MentionHighlightPipe implements PipeTransform {
  private readonly sanitizer = inject(DomSanitizer);

  transform(value: string | null | undefined): SafeHtml {
    if (!value) return '';
    return this.sanitizer.bypassSecurityTrustHtml(highlightMentions(escapeHtml(value)));
  }
}
