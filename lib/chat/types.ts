export interface ChatMember {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  e2ee_public_key?: string | null;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  optimistic?: boolean;
}

export interface ConversationKeyRecord {
  conversation_id: string;
  user_id: string;
  encrypted_key: string;
  sender_public_key: string;
  iv: string;
  key_version: number;
}

export interface ConversationListItem {
  id: string;
  is_group: boolean;
  name: string | null;
  title: string;
  subtitle: string;
  created_at: string;
  members: ChatMember[];
  last_message: ChatMessage | null;
}

export interface ConversationDetail {
  id: string;
  is_group: boolean;
  name: string | null;
  title: string;
  subtitle: string;
  created_at: string;
  members: ChatMember[];
  messages: ChatMessage[];
  myConversationKey: ConversationKeyRecord | null;
}
