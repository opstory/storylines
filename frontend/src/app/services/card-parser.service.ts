import { Injectable } from '@angular/core';
import { CardCreation } from '../models/card';

export interface ParsedCardData {
  title: string;
  tags: string[];
  timestamp?: Date;
  onGoing: boolean; // false if marked as done with [x]
  isTodo: boolean; // true when the line was written as a checkbox
}

@Injectable({
  providedIn: 'root',
})
export class CardParserService {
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
    const tagsMatch = remaining.match(/^\[([\w\s,@]+)\]\s*/);
    if (tagsMatch && !this.isTimestampFormat(tagsMatch[1])) {
      const tagString = tagsMatch[1];
      tags.push(
        ...tagString
          .split(',')
          .map(t => t.trim())
          .map(t => t.replace(/^@/, ''))
          .filter(t => t.length > 0)
      );
      remaining = remaining.substring(tagsMatch[0].length);
    }

    // Remaining text is the title
    const title = remaining.trim();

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
