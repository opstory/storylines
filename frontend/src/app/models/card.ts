import { copyTextToClipboard } from '../utils/clipboard';

export type CardStatus = 'ongoing' | 'done' | 'expired';

export type CardType = 'info' | 'todo';

export type CardSourceType = 'manual' | 'mockup' | 'data' | 'smart_pen';
// A value of the source filter: a source type, or an edition's finer filter (see Edition.cardSourceFilters)
export type CardSourceFilterValue = CardSourceType | `edition:${string}`;

export interface CardSource {
  type: CardSourceType;
  metadata: { [key: string]: any };
}

export interface CardCreationWithAttachments {
  title: string;
  description?: string;
  tags: string[];
  type?: CardType;
  deadline?: Date | null;
  reminder_date?: Date | null;
  attachments?: any[];
}

export class CardCreation {
  title: string;
  description?: string | null;
  tags?: string[];
  timestamp?: Date;
  status?: CardStatus;
  type?: CardType;
  deadline?: Date | null;
  reminder_date?: Date | null;

  constructor(
    title: string,
    tags?: string[],
    timestamp?: Date,
    status?: CardStatus,
    type?: CardType,
    deadline?: Date | null,
    reminder_date?: Date | null,
    description?: string | null
  ) {
    this.title = title;
    this.description = description;
    this.tags = tags;
    this.timestamp = timestamp;
    this.status = status;
    this.type = type;
    this.deadline = deadline;
    this.reminder_date = reminder_date;
  }
}

export class Card extends CardCreation {
  _id: string;
  override description: string | null = null;
  override timestamp: Date;
  workspace_id: string;
  organization_id: string;

  user_id: string | null;
  workspace_name: string | null;
  organization_name: string | null;
  collection_id: string | null = null;
  position: number;
  override reminder_date: Date | null = null;
  reminder_acknowledged: boolean = false;
  high_priority: boolean = false;
  override status: CardStatus = 'ongoing';
  override tags: string[] = [];
  is_unread: boolean = true;
  is_sticky: boolean = false;
  featured_attachment_id: string | null = null;
  override type: CardType = 'info';
  override deadline: Date | null = null;
  source: CardSource;
  content: { [key: string]: any } = {};

  deleted_at?: Date;
  deleted_by?: string;

  constructor(cardData: Partial<Card>) {
    // Check mandatory fields
    if (
      !cardData._id ||
      cardData.title === null ||
      cardData.title === undefined ||
      !cardData.workspace_id ||
      !cardData.organization_id ||
      !cardData.timestamp
    ) {
      throw new Error('Mandatory fields are missing');
    }

    super(cardData.title);
    this._id = cardData._id;
    this.workspace_id = cardData.workspace_id;
    this.organization_id = cardData.organization_id;
    this.timestamp = new Date(cardData.timestamp);

    this.description = cardData.description || null;
    this.user_id = cardData.user_id || null;
    this.workspace_name = cardData.workspace_name || null;
    this.organization_name = cardData.organization_name || null;
    this.collection_id = cardData.collection_id || null;
    this.position = cardData.position || 0;
    this.tags = cardData.tags || [];

    this.reminder_date = cardData.reminder_date || null;
    if (this.reminder_date) this.reminder_date = new Date(this.reminder_date);
    this.reminder_acknowledged = cardData.reminder_acknowledged ?? false;
    this.high_priority = cardData.high_priority ?? false;
    this.status = cardData.status ?? 'ongoing';
    this.is_unread = cardData.is_unread ?? false;
    this.is_sticky = cardData.is_sticky ?? false;
    this.featured_attachment_id = cardData.featured_attachment_id ?? null;
    this.type = cardData.type ?? 'info';
    this.deadline = cardData.deadline ? new Date(cardData.deadline) : null;
    this.source = cardData.source || { type: 'manual', metadata: {} };
    this.content = cardData.content || {};

    this.deleted_at = cardData.deleted_at ? new Date(cardData.deleted_at) : undefined;
    this.deleted_by = cardData.deleted_by || undefined;
  }

  generateUrl(): string {
    // Return a URL that points to the card from the current url
    const baseUrl = window.location.origin;
    const workspacePath = `/workspaces/${this.workspace_id}`;
    const cardPath = `/cards/${this._id}`;
    return `${baseUrl}${workspacePath}${cardPath}`;
  }

  async copyUrl(): Promise<boolean> {
    return copyTextToClipboard(this.generateUrl());
  }

  hasActiveReminder(): boolean {
    return this.reminder_date !== null && !this.reminder_acknowledged;
  }

  // Reminders on the current day only show their time, others spell out the date.
  isReminderToday(): boolean {
    if (!this.reminder_date) return false;

    const now = new Date();
    return (
      this.reminder_date.getDate() === now.getDate() &&
      this.reminder_date.getMonth() === now.getMonth() &&
      this.reminder_date.getFullYear() === now.getFullYear()
    );
  }

  isReminderPast(): boolean {
    if (!this.reminder_date) return false;

    return new Date() > this.reminder_date;
  }

  isTodo(): boolean {
    return this.type === 'todo';
  }

  // A deadline is an exact moment, precise to the minute.
  // Purely for display: the status itself is always set by hand.
  isPastDeadline(): boolean {
    if (!this.isTodo() || !this.deadline) return false;

    return new Date() > this.deadline;
  }
}
