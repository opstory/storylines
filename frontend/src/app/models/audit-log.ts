export enum AuditActionType {
  CARD_EDITED = 'card_edited',
  ATTACHMENT_ADDED = 'attachment_added',
  ATTACHMENT_REMOVED = 'attachment_removed',
  REMINDER_SET = 'reminder_set',
  REMINDER_UNSET = 'reminder_unset',
  REMINDER_ACKNOWLEDGED = 'reminder_acknowledged',
  MARKED_DONE = 'marked_done',
  MARKED_UNDONE = 'marked_undone',
  MARKED_EXPIRED = 'marked_expired',
  // Kept so audit logs written before the obsolete -> expired rename stay readable
  MARKED_OBSOLETE = 'marked_obsolete',
  COMMENT_ADDED = 'comment_added',
  CARD_COPIED = 'card_copied',
  COLLECTION_CHANGED = 'collection_changed',
  STORYLINE_ASSIGNED = 'storyline_assigned',
  STORYLINE_UNASSIGNED = 'storyline_unassigned',
}

export interface AuditLogResponse {
  _id: string;
  action_type: AuditActionType;
  card_id: string;
  user_id: string;
  timestamp: string;
  details: { [key: string]: any };
  previous_value?: { [key: string]: any };
  new_value?: { [key: string]: any };
  organization_id: string;
  workspace_id: string;
}

export class AuditLog {
  id: string;
  actionType: AuditActionType;
  cardId: string;
  userId: string;
  timestamp: Date;
  details: { [key: string]: any };
  previousValue?: { [key: string]: any };
  newValue?: { [key: string]: any };
  organizationId: string;
  workspaceId: string;

  constructor(data: AuditLogResponse) {
    this.id = data._id;
    this.actionType = data.action_type;
    this.cardId = data.card_id;
    this.userId = data.user_id;
    this.timestamp = new Date(data.timestamp);
    this.details = data.details;
    this.previousValue = data.previous_value;
    this.newValue = data.new_value;
    this.organizationId = data.organization_id;
    this.workspaceId = data.workspace_id;
  }

  getActionDescription(): string {
    switch (this.actionType) {
      case AuditActionType.CARD_EDITED:
        const fields = this.details['changed_fields'] || [];
        if (fields.length === 1) {
          return `updated the field "${this.getFieldDisplayName(fields[0])}"`;
        }
        return `updated ${fields.length} fields`;

      case AuditActionType.ATTACHMENT_ADDED:
        return `added the attachment "${this.details['attachment_name']}"`;

      case AuditActionType.ATTACHMENT_REMOVED:
        return `removed the attachment "${this.details['attachment_name']}"`;

      case AuditActionType.REMINDER_SET:
        return 'enabled the reminder';

      case AuditActionType.REMINDER_UNSET:
        return 'disabled the reminder';

      case AuditActionType.REMINDER_ACKNOWLEDGED:
        return 'marked the reminder as read';

      case AuditActionType.MARKED_DONE:
        return 'marked as done';

      case AuditActionType.MARKED_UNDONE:
        return 'marked as ongoing';

      case AuditActionType.MARKED_EXPIRED:
      case AuditActionType.MARKED_OBSOLETE:
        return 'marked as expired';

      case AuditActionType.COMMENT_ADDED:
        return '';

      case AuditActionType.CARD_COPIED: {
        const workspaceName = this.details['other_workspace_name'];
        const organizationName = this.details['other_organization_name'];
        return this.details['direction'] === 'copied_from'
          ? `copied from "${workspaceName}" (${organizationName})`
          : `copied to "${workspaceName}" (${organizationName})`;
      }

      case AuditActionType.COLLECTION_CHANGED: {
        const previousName = this.details['previous_collection_name'];
        const newName = this.details['new_collection_name'];
        if (!previousName && newName) {
          return `moved to the collection "${newName}"`;
        }
        if (previousName && !newName) {
          return `removed from the collection "${previousName}"`;
        }
        return `moved from the collection "${previousName}" to "${newName}"`;
      }

      case AuditActionType.STORYLINE_ASSIGNED:
        return `assigned to the storyline "${this.details['storyline_name']}"`;

      case AuditActionType.STORYLINE_UNASSIGNED:
        return `removed from the storyline "${this.details['storyline_name']}"`;

      default:
        return 'performed an action';
    }
  }

  private getFieldDisplayName(field: string): string {
    const fieldNames: { [key: string]: string } = {
      title: 'title',
      description: 'description',
      tags: 'tags',
      collection_id: 'collection',
      type: 'type',
      deadline: 'deadline',
    };
    return fieldNames[field] || field;
  }

  getChangeDetails(): string[] {
    const details: string[] = [];

    if (this.actionType === AuditActionType.COMMENT_ADDED) {
      // For comments, we want to display the comment text
      const commentText = this.details['comment'];
      if (commentText) details.push(commentText);
    } else if (
      this.actionType === AuditActionType.CARD_EDITED &&
      this.previousValue &&
      this.newValue
    ) {
      Object.keys(this.newValue).forEach(field => {
        const oldValue = this.previousValue![field];
        const newValue = this.newValue![field];
        const fieldName = this.getFieldDisplayName(field);

        if (field === 'tags') {
          const oldTags = Array.isArray(oldValue) ? oldValue : [];
          const newTags = Array.isArray(newValue) ? newValue : [];
          if (oldTags.length === 0 && newTags.length > 0) {
            details.push(`${fieldName}: added [${newTags.join(', ')}]`);
          } else if (oldTags.length > 0 && newTags.length === 0) {
            details.push(`${fieldName}: removed [${oldTags.join(', ')}]`);
          } else {
            details.push(`${fieldName}: [${oldTags.join(', ')}] → [${newTags.join(', ')}]`);
          }
        } else if (field === 'description') {
          // Descriptions are long and multi-line: report the change, not the diff
          if (!oldValue && newValue) details.push(`${fieldName}: added`);
          else if (oldValue && !newValue) details.push(`${fieldName}: removed`);
          else details.push(`${fieldName}: updated`);
        } else {
          details.push(`${fieldName}: "${oldValue}" → "${newValue}"`);
        }
      });
    }

    return details;
  }
}
