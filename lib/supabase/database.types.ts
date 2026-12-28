export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "owner" | "user";

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          username: string;
          display_name: string;
          role: UserRole;
          avatar_url: string | null;
          mfa_faceid_enabled: boolean;
          e2ee_public_key: string | null;
          e2ee_encrypted_backup: Json | null;
          created_at: string;
        };
        Insert: {
          id: string;
          username: string;
          display_name: string;
          role?: UserRole;
          avatar_url?: string | null;
          mfa_faceid_enabled?: boolean;
          e2ee_public_key?: string | null;
          e2ee_encrypted_backup?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          username?: string;
          display_name?: string;
          role?: UserRole;
          avatar_url?: string | null;
          mfa_faceid_enabled?: boolean;
          e2ee_public_key?: string | null;
          e2ee_encrypted_backup?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      invite_codes: {
        Row: {
          code: string;
          created_by: string;
          used_by: string | null;
          is_used: boolean;
          created_at: string;
          used_at: string | null;
        };
        Insert: {
          code: string;
          created_by: string;
          used_by?: string | null;
          is_used?: boolean;
          created_at?: string;
          used_at?: string | null;
        };
        Update: {
          code?: string;
          created_by?: string;
          used_by?: string | null;
          is_used?: boolean;
          created_at?: string;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "invite_codes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invite_codes_used_by_fkey";
            columns: ["used_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          id: string;
          is_group: boolean;
          name: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          is_group?: boolean;
          name?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          is_group?: boolean;
          name?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      conversation_members: {
        Row: {
          conversation_id: string;
          user_id: string;
          joined_at: string;
        };
        Insert: {
          conversation_id: string;
          user_id: string;
          joined_at?: string;
        };
        Update: {
          conversation_id?: string;
          user_id?: string;
          joined_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversation_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          id: string;
          conversation_id: string;
          sender_id: string;
          content: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          conversation_id: string;
          sender_id: string;
          content: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          conversation_id?: string;
          sender_id?: string;
          content?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          endpoint?: string;
          p256dh?: string;
          auth?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_passkeys: {
        Row: {
          id: string;
          user_id: string;
          public_key: string;
          counter: number;
          device_name: string;
          transports: string[] | null;
          backed_up: boolean;
          created_at: string;
          last_used_at: string | null;
        };
        Insert: {
          id: string;
          user_id: string;
          public_key: string;
          counter?: number;
          device_name: string;
          transports?: string[] | null;
          backed_up?: boolean;
          created_at?: string;
          last_used_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          public_key?: string;
          counter?: number;
          device_name?: string;
          transports?: string[] | null;
          backed_up?: boolean;
          created_at?: string;
          last_used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "user_passkeys_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      webauthn_challenges: {
        Row: {
          id: string;
          user_id: string;
          challenge: string;
          type: "registration" | "authentication";
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          challenge: string;
          type: "registration" | "authentication";
          expires_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          challenge?: string;
          type?: "registration" | "authentication";
          expires_at?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webauthn_challenges_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      conversation_keys: {
        Row: {
          conversation_id: string;
          user_id: string;
          encrypted_key: string;
          sender_public_key: string;
          iv: string;
          key_version: number;
          created_at: string;
        };
        Insert: {
          conversation_id: string;
          user_id: string;
          encrypted_key: string;
          sender_public_key: string;
          iv: string;
          key_version?: number;
          created_at?: string;
        };
        Update: {
          conversation_id?: string;
          user_id?: string;
          encrypted_key?: string;
          sender_public_key?: string;
          iv?: string;
          key_version?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversation_keys_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversation_keys_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_user_conversations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          is_group: boolean;
          name: string | null;
          created_at: string;
          members: Json;
          last_message: Json | null;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
