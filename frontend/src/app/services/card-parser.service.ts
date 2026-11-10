import { Injectable } from '@angular/core';
import { CardCreation, CardStatus, CardType } from '../models/card';

export interface ParsedCardData {
  title: string;
  tags: string[];
  timestamp?: Date;
  onGoing: boolean; // false if marked as done with [x]
  isTodo: boolean; // true when the line was written as a checkbox
}

export interface ParsedStorylineImportCard {
  title: string;
  tags: string[];
  type: CardType;
  status?: CardStatus;
}

export interface ParsedStorylineImport {
  // Empty when the pasted text has no "%% Storyline: ..." comment line
  name: string;
  cards: ParsedStorylineImportCard[];
}

// Maps a kanban column id from the "Copy content" export back to the card
// type/status it represents. An unrecognized column id (e.g. hand-written
// kanban text) falls back to a plain info card.
const KANBAN_COLUMN_TYPES: Record<string, { type: CardType; status?: CardStatus }> = {
  ongoing: { type: 'todo', status: 'ongoing' },
  done: { type: 'todo', status: 'done' },
  expired: { type: 'todo', status: 'expired' },
  info: { type: 'info' },
};

@Injectable({
  providedIn: 'root',
})
export class CardParserService {
  // Detect and parse a storyline exported as Mermaid kanban text (see
  // StorylineComponent.buildMermaidKanban). Returns null when the text doesn't
  // look like that export, so callers can fall back to line-by-line parsing.
  parseMermaidKanbanStoryline(content: string): ParsedStorylineImport | null {
    const lines = content.split('\n');
    let name = '';
    let bodyStartIndex = -1;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line === '') continue;

      const nameMatch = line.match(/^%%\s*Storyline:\s*(.+)$/i);
      if (nameMatch) {
        name = nameMatch[1].trim();
        continue;
      }
      if (line.startsWith('%%')) continue;

      if (line === 'kanban') {
        bodyStartIndex = i + 1;
        break;
      }

      // First meaningful line isn't a comment or the kanban keyword: not our format
      return null;
    }

    if (bodyStartIndex === -1) return null;

    const cards: ParsedStorylineImportCard[] = [];
    let currentColumn: { type: CardType; status?: CardStatus } | null = null;

    for (let i = bodyStartIndex; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed === '' || trimmed.startsWith('%%')) continue;

      const nodeMatch = trimmed.match(/^([\w-]+)\[(.*)\]$/);
      if (!nodeMatch) continue;

      const [, id, rawLabel] = nodeMatch;
      const label = this.unquoteMermaidLabel(rawLabel);
      const indent = line.match(/^ */)?.[0].length ?? 0;

      // Columns are indented one level less than the tasks listed under them
      if (indent <= 2) {
        currentColumn = KANBAN_COLUMN_TYPES[id] ?? { type: 'info' };
        continue;
      }

      if (!currentColumn) continue;

      const { title, tags } = this.extractTags(label);
      if (!title) continue;

      cards.push({ title, tags, type: currentColumn.type, status: currentColumn.status });
    }

    if (cards.length === 0) return null;

    return { name, cards };
  }

  private unquoteMermaidLabel(label: string): string {
    if (label.length >= 2 && label.startsWith('"') && label.endsWith('"')) {
      return label.slice(1, -1);
    }
    return label;
  }

  // Extract a leading [tag1, tag2] / [@tag1, @tag2] prefix, as written by
  // CardContentFormatterService/buildMermaidKanban, from a title line
  private extractTags(text: string): { title: string; tags: string[] } {
    const tagsMatch = text.match(/^\[([\w\s,@-]+)\]\s*/);
    if (!tagsMatch || this.isTimestampFormat(tagsMatch[1])) {
      return { title: text.trim(), tags: [] };
    }

    const tags = tagsMatch[1]
      .split(',')
      .map(t => t.trim())
      .map(t => t.replace(/^@/, ''))
      .filter(t => t.length > 0);

    return { title: text.substring(tagsMatch[0].length).trim(), tags };
  }

  // Parse pasted content into individual card data
  parseContent(content: string): ParsedCardData[] {
    const lines = content
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0);

    return lines
      .map(line => this.parseLine(line))
      .filter((card): card is ParsedCardData => card !== null);
  }

  // Parse a single line into card data
  private parseLine(line: string): ParsedCardData | null {
    let remaining = line;
    const tags: string[] = [];
    let timestamp: Date | undefined;
    let onGoing = true;

    // Remove bullet points at start
    remaining = remaining.replace(/^[-*]\s*/, '');

    // Check for checkbox [x], [ ], or []
    const checkboxMatch = remaining.match(/^\[([x ]?)\]\s*/i);
    if (checkboxMatch) {
      onGoing = checkboxMatch[1].toLowerCase() !== 'x';
      remaining = remaining.substring(checkboxMatch[0].length);
    }

    // Extract timestamp from [DD/MM/YYYY HHhMM] format
    const timestampMatch = remaining.match(/^\[(\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}h\d{2})\]\s*/);
    if (timestampMatch) {
      timestamp = this.parseTimestamp(timestampMatch[1]);
      remaining = remaining.substring(timestampMatch[0].length);
    }

    // Extract tags from [tag1, tag2] or [@1, @2] format
    const { title, tags: extractedTags } = this.extractTags(remaining);
    tags.push(...extractedTags);

    if (!title) return null;

    return {
      title,
      tags,
      timestamp,
      onGoing,
      // A checkbox in the source line is what makes this a todo
      isTodo: !!checkboxMatch,
    };
  }

  // Check if a string looks like a timestamp rather than tags
  private isTimestampFormat(str: string): boolean {
    return /^\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}h\d{2}$/.test(str);
  }

  // Parse timestamp string in format "DD/MM/YYYY HHhMM"
  private parseTimestamp(str: string): Date | undefined {
    try {
      const match = str.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2})h(\d{2})/);
      if (!match) return undefined;

      const [, day, month, year, hours, minutes] = match;
      return new Date(
        parseInt(year, 10),
        parseInt(month, 10) - 1,
        parseInt(day, 10),
        parseInt(hours, 10),
        parseInt(minutes, 10)
      );
    } catch {
      return undefined;
    }
  }
}
