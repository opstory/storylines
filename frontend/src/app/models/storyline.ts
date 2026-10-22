import { Card } from './card';

export const colors = [
  'var(--chart-category-1)',
  'var(--chart-category-2)',
  'var(--chart-category-3)',
  'var(--chart-category-4)',
  'var(--chart-category-5)',
  'var(--chart-category-6)',
  'var(--chart-category-7)',
  'var(--chart-category-8)',
];

export interface StorylineApi {
  // What is sent by the API
  _id: string;
  name: string;
  card_ids: string[];
  created_at: string;
  updated_at: string;
  closed: boolean;
  closed_at?: string | null;
  color_index: number;
  content?: { [key: string]: any }; // Free-form, `text` is the Markdown summary
}

export class Storyline {
  id: string;
  index: number;
  name: string;
  title: string;
  cards: Card[];
  color?: string;
  colorIndex: number;
  closed: boolean = false;
  closedAt: Date | null = null;
  totalCardsCount?: number;
  content: { [key: string]: any } = {}; // Free-form, `text` is the Markdown summary

  constructor(
    id: string,
    index: number,
    name: string,
    cards: Card[] = [],
    closed: boolean = false,
    colorIndex: number = index,
    content: { [key: string]: any } = {},
    closedAt: Date | string | null = null
  ) {
    this.id = id;
    this.index = index;
    this.name = name;
    this.title = 'S' + (index + 1);
    this.cards = cards;
    this.closed = closed;
    this.colorIndex = colorIndex;
    this.content = content;
    this.closedAt = closedAt ? new Date(closedAt) : null;

    // Get a color based on the persisted color index, or neutral if closed
    if (closed) this.color = 'var(--chart-neutral)';
    else this.color = colors[colorIndex % colors.length];
  }

  get summary(): string {
    const text = this.content?.['text'];
    return typeof text === 'string' ? text : '';
  }

  hasSummary(): boolean {
    return !!this.summary.trim();
  }

  addCard(card: Card): void {
    if (!this.cards.find(c => c._id === card._id)) this.cards.push(card);
  }

  removeCard(cardId: string): void {
    this.cards = this.cards.filter(c => c._id !== cardId);
  }

  updateColor(): void {
    if (this.closed) this.color = 'var(--chart-neutral)';
    else this.color = colors[this.colorIndex % colors.length];
  }

  // Local estimate until the server's closing date comes back over the websocket
  close(closedAt: Date = new Date()): void {
    this.closed = true;
    this.closedAt = closedAt;
    this.updateColor();
  }

  open(): void {
    this.closed = false;
    this.closedAt = null;
    this.updateColor();
  }
}

export interface StorylineCreation {
  name: string;
  color_index?: number;
}
