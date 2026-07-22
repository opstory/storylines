import { Component, Input, OnChanges, OnDestroy, OnInit, ViewEncapsulation, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import MarkdownIt from 'markdown-it';
import markdownItTaskLists from 'markdown-it-task-lists';

export interface NerEntity {
  start_char: number;
  end_char: number;
  label: string;
}

@Component({
  selector: 'app-ner-display',
  templateUrl: './ner-display.component.html',
  styleUrl: './ner-display.component.scss',
  standalone: true,
  imports: [CommonModule],
  encapsulation: ViewEncapsulation.None,
})
export class NerDisplayComponent implements OnInit, OnChanges, OnDestroy {
  @Input() text = '';
  @Input() entities: NerEntity[] = [];

  private readonly sanitizer = inject(DomSanitizer);
  private readonly translate = inject(TranslateService);
  private langSubscription?: Subscription;
  renderedHtml: SafeHtml | null = null;

  // Entity/plain text segments below are HTML-escaped before this instance ever sees them, so
  // the only unescaped tags in its input are the <span> wrappers we build ourselves — html:true
  // lets those through without reopening raw-HTML injection from card content.
  private readonly md = new MarkdownIt({ html: true }).use(markdownItTaskLists);

  ngOnInit(): void {
    this.langSubscription = this.translate.onLangChange.subscribe(() => this.render());
  }

  ngOnChanges(): void {
    this.render();
  }

  ngOnDestroy(): void {
    this.langSubscription?.unsubscribe();
  }

  private render(): void {
    const html = this.formatNer(this.text, this.entities ?? []);
    this.renderedHtml = this.sanitizer.bypassSecurityTrustHtml(html);
  }

  private formatNer(text: string, entities: NerEntity[]): string {
    const sorted = [...entities].sort((a, b) => a.start_char - b.start_char);

    // Deduplicate overlapping entities
    const annotation: NerEntity[] = sorted.length > 0 ? [sorted[0]] : [];
    for (let i = 1; i < sorted.length; i++) {
      const last = annotation[annotation.length - 1];
      if (sorted[i].start_char >= last.end_char) annotation.push(sorted[i]);
    }

    // Markdown block elements (headings, paragraphs, list items...) can't legally nest inside one
    // another, so an entity span that straddles a block boundary (e.g. a blank line between
    // paragraphs) is cut into one <span> per block. Any part of the entity that falls in the gap
    // between blocks — pure block-separator whitespace — is left unhighlighted rather than left
    // dangling across block tags, which browsers would silently (and inconsistently) auto-close.
    const blocks = this.blockRanges(text);

    let html = '';
    let cursor = 0;
    for (const entity of annotation) {
      html += this.escapeHtml(text.substring(cursor, entity.start_char));
      const cls = entity.label.toLowerCase();
      const labelKey = `cards.detail.ner.labels.${cls}`;
      const translated = this.translate.instant(labelKey);
      // Unknown label: no translation exists (instant() echoes the key back) — show the raw
      // label the data actually gave us instead of a "cards.detail.ner.labels.xxx" key string.
      const tooltipLabel = translated === labelKey ? this.escapeHtml(entity.label) : translated;

      let pos = entity.start_char;
      for (const [blockStart, blockEnd] of blocks) {
        if (blockEnd <= pos || blockStart >= entity.end_char) continue;
        if (blockStart > pos) {
          html += this.escapeHtml(text.substring(pos, blockStart));
          pos = blockStart;
        }
        const to = Math.min(blockEnd, entity.end_char);
        const chunk = this.escapeHtml(text.substring(pos, to));
        if (chunk)
          html += `<span class="ner-entity ner-entity-${cls} ner-tooltip">${chunk}<span class="ner-tooltiptext ner-entity ner-entity-${cls}">${tooltipLabel}</span></span>`;
        pos = to;
      }
      if (pos < entity.end_char) html += this.escapeHtml(text.substring(pos, entity.end_char));

      cursor = entity.end_char;
    }
    html += this.escapeHtml(text.substring(cursor));
    return `<div class="ner-display">${this.md.render(html)}</div>`;
  }

  /** Character ranges of each top-level markdown block in the raw (unannotated) text. */
  private blockRanges(text: string): Array<[number, number]> {
    const lines = text.split('\n');
    const lineStart: number[] = [];
    let offset = 0;
    for (const line of lines) {
      lineStart.push(offset);
      offset += line.length + 1;
    }
    const lineEnd = (i: number) => (i + 1 < lines.length ? lineStart[i + 1] - 1 : offset);

    const ranges: Array<[number, number]> = [];
    for (const token of this.md.parse(text, {})) {
      if (!token.map) continue;
      ranges.push([lineStart[token.map[0]], lineEnd(token.map[1] - 1)]);
    }
    ranges.sort((a, b) => a[0] - b[0]);

    const merged: Array<[number, number]> = [];
    for (const range of ranges) {
      const last = merged[merged.length - 1];
      if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
      else merged.push(range);
    }
    return merged;
  }

  private escapeHtml(str: string): string {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
