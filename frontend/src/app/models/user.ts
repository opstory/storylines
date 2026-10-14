export interface UserInfo {
  name: string;
  email: string;
  username: string;
  is_admin: boolean;
  snooze_duration?: number;
  preferred_workspace?: string | null;
  highlight_linked_cards?: boolean;
}

export interface UserProfile {
  id: string;
  user_id: string;
  email?: string;
  organization_ids: string[];
  active_organization_id?: string | null;
  is_admin: boolean;
  created_at: string;
  last_connection?: string | null;
}

export interface UpdateUserAdmin {
  is_admin: boolean;
}
