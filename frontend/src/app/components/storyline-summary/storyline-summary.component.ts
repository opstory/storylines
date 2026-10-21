import { Component, Input, OnChanges, ViewEncapsulation, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import MarkdownIt from 'markdown-it';
import markdownItTaskLists from 'markdown-it-task-lists';

@Component({
  selector: 'app-storyline-summary',
  template: `<div class="storyline-summary-content" [innerHTML]="renderedHtml"></div>`,
  styleUrl: './storyline-summary.component.scss',
  // The rendered markdown is injected through [innerHTML], so its elements don't
  // carry this component's encapsulation attribute; styles are scoped by class instead.
  encapsulation: ViewEncapsulation.None,
})
export class StorylineSummaryComponent implements OnChanges {
  @Input() summary: string = '';

  private readonly sanitizer = inject(DomSanitizer);

  // The summary is written through the API, so raw HTML stays disabled: markdown-it
  // escapes it and drops unsafe link protocols, which is what makes the bypass below safe.
  private readonly md = new MarkdownIt({ html: false, linkify: true }).use(markdownItTaskLists);

  renderedHtml: SafeHtml = '';

  ngOnChanges(): void {
    this.renderedHtml = this.sanitizer.bypassSecurityTrustHtml(this.md.render(this.summary ?? ''));
  }
}
