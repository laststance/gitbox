export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      board: {
        Row: {
          created_at: string | null
          id: string
          is_favorite: boolean
          name: string
          position: number
          settings: Json | null
          subtitle: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          is_favorite?: boolean
          name: string
          position?: number
          settings?: Json | null
          subtitle?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_favorite?: boolean
          name?: string
          position?: number
          settings?: Json | null
          subtitle?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      projectinfo: {
        Row: {
          comment: string | null
          comment_color: string | null
          created_at: string | null
          github_repo_id: number | null
          id: string
          links: Json | null
          note: string | null
          repo_key: string | null
          repo_name: string
          repo_owner: string
          show_comment: boolean | null
          updated_at: string | null
          user_id: string
          v1_approved_at: string | null
          v1_definition: string | null
          v1_done_at: string | null
          v1_proof_url: string | null
          v1_release_url: string | null
          v1_steps: NonNullable<Json>
        }
        Insert: {
          comment?: string | null
          comment_color?: string | null
          created_at?: string | null
          github_repo_id?: number | null
          id?: string
          links?: Json | null
          note?: string | null
          repo_key?: never
          repo_name: string
          repo_owner: string
          show_comment?: boolean | null
          updated_at?: string | null
          user_id?: string
          v1_approved_at?: string | null
          v1_definition?: string | null
          v1_done_at?: string | null
          v1_proof_url?: string | null
          v1_release_url?: string | null
          v1_steps?: NonNullable<Json>
        }
        Update: {
          comment?: string | null
          comment_color?: string | null
          created_at?: string | null
          github_repo_id?: number | null
          id?: string
          links?: Json | null
          note?: string | null
          repo_key?: never
          repo_name?: string
          repo_owner?: string
          show_comment?: boolean | null
          updated_at?: string | null
          user_id?: string
          v1_approved_at?: string | null
          v1_definition?: string | null
          v1_done_at?: string | null
          v1_proof_url?: string | null
          v1_release_url?: string | null
          v1_steps?: NonNullable<Json>
        }
        Relationships: []
      }
      repocard: {
        Row: {
          board_id: string
          created_at: string | null
          github_identity_checked_at: string | null
          github_repo_id: number | null
          id: string
          meta: Json | null
          order: number
          repo_name: string
          repo_owner: string
          status_id: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          board_id: string
          created_at?: string | null
          github_identity_checked_at?: string | null
          github_repo_id?: number | null
          id?: string
          meta?: Json | null
          order?: number
          repo_name: string
          repo_owner: string
          status_id: string
          updated_at?: string | null
          user_id?: string
        }
        Update: {
          board_id?: string
          created_at?: string | null
          github_identity_checked_at?: string | null
          github_repo_id?: number | null
          id?: string
          meta?: Json | null
          order?: number
          repo_name?: string
          repo_owner?: string
          status_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'repocard_board_id_fkey'
            columns: ['board_id']
            isOneToOne: false
            referencedRelation: 'board'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'repocard_status_id_fkey'
            columns: ['status_id']
            isOneToOne: false
            referencedRelation: 'statuslist'
            referencedColumns: ['id']
          },
        ]
      }
      repository_portfolio: {
        Row: {
          created_at: string
          github_repo_id: number
          next_action: string
          priority: string
          stage: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          github_repo_id: number
          next_action?: string
          priority?: string
          stage?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          github_repo_id?: number
          next_action?: string
          priority?: string
          stage?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      statuslist: {
        Row: {
          board_id: string
          color: string | null
          created_at: string | null
          grid_col: number
          grid_row: number
          id: string
          name: string
          order: number
          updated_at: string | null
        }
        Insert: {
          board_id: string
          color?: string | null
          created_at?: string | null
          grid_col?: number
          grid_row?: number
          id?: string
          name: string
          order?: number
          updated_at?: string | null
        }
        Update: {
          board_id?: string
          color?: string | null
          created_at?: string | null
          grid_col?: number
          grid_row?: number
          id?: string
          name?: string
          order?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'statuslist_board_id_fkey'
            columns: ['board_id']
            isOneToOne: false
            referencedRelation: 'board'
            referencedColumns: ['id']
          },
        ]
      }
      user_link_presets: {
        Row: {
          created_at: string | null
          icon: string | null
          id: string
          label: string
          updated_at: string | null
          user_id: string
          value: string
        }
        Insert: {
          created_at?: string | null
          icon?: string | null
          id?: string
          label: string
          updated_at?: string | null
          user_id: string
          value: string
        }
        Update: {
          created_at?: string | null
          icon?: string | null
          id?: string
          label?: string
          updated_at?: string | null
          user_id?: string
          value?: string
        }
        Relationships: []
      }
      user_settings: {
        Row: {
          user_id: string
          allow_repository_on_several_boards: boolean
          boards_page_title: string | null
          boards_page_subtitle: string | null
          show_inbox: boolean
          show_onboarding_boards: boolean
          show_onboarding_cockpit: boolean
          show_onboarding_focus: boolean
          show_onboarding_inbox: boolean
          show_onboarding_vigil: boolean
          show_focus: boolean
          show_cockpit: boolean
          show_vigil: boolean
          show_boards: boolean
          show_favorites: boolean
          created_at: string | null
          updated_at: string | null
        }
        Insert: {
          user_id: string
          allow_repository_on_several_boards?: boolean
          boards_page_title?: string | null
          boards_page_subtitle?: string | null
          show_inbox?: boolean
          show_onboarding_boards?: boolean
          show_onboarding_cockpit?: boolean
          show_onboarding_focus?: boolean
          show_onboarding_inbox?: boolean
          show_onboarding_vigil?: boolean
          show_focus?: boolean
          show_cockpit?: boolean
          show_vigil?: boolean
          show_boards?: boolean
          show_favorites?: boolean
          created_at?: string | null
          updated_at?: string | null
        }
        Update: {
          user_id?: string
          allow_repository_on_several_boards?: boolean
          boards_page_title?: string | null
          boards_page_subtitle?: string | null
          show_inbox?: boolean
          show_onboarding_boards?: boolean
          show_onboarding_cockpit?: boolean
          show_onboarding_focus?: boolean
          show_onboarding_inbox?: boolean
          show_onboarding_vigil?: boolean
          show_focus?: boolean
          show_cockpit?: boolean
          show_vigil?: boolean
          show_boards?: boolean
          show_favorites?: boolean
          created_at?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      saved_repository_mark: {
        Row: {
          github_repo_id: number | null
          has_comment: boolean
          has_note: boolean
          id: string
          link_count: number
          repo_name: string
          repo_owner: string
          user_id: string
        }
        Relationships: []
      }
    }
    Functions: {
      batch_update_board_positions: {
        Args: { p_updates: Json }
        Returns: undefined
      }
      batch_update_repocard_orders: {
        Args: { p_updates: Json }
        Returns: undefined
      }
      batch_update_statuslist_positions: {
        Args: { p_updates: Json }
        Returns: undefined
      }
      create_board_with_status_lists: {
        Args: { p_name: string; p_columns: Json }
        Returns: Json
      }
      create_first_board_if_needed: {
        Args: { p_name: string; p_columns: Json }
        Returns: Json
      }
      delete_status_list: {
        Args: { p_board_id: string; p_status_list_id: string }
        Returns: boolean
      }
      ensure_default_status_lists: {
        Args: { p_board_id: string; p_columns: Json }
        Returns: Json
      }
      merge_board_settings: {
        Args: { p_board_id: string; p_patch: Json }
        Returns: Json
      }
      move_card_to_board: {
        Args: {
          p_card_id: string
          p_target_board_id: string
          p_target_status_id: string
        }
        Returns: undefined
      }
      projectinfo: {
        Args: { '': Database['public']['Tables']['repocard']['Row'] }
        Returns: {
          comment: string | null
          comment_color: string | null
          created_at: string | null
          github_repo_id: number | null
          id: string
          links: Json | null
          note: string | null
          repo_key: string | null
          repo_name: string
          repo_owner: string
          show_comment: boolean | null
          updated_at: string | null
          user_id: string
          v1_approved_at: string | null
          v1_definition: string | null
          v1_done_at: string | null
          v1_proof_url: string | null
          v1_release_url: string | null
          v1_steps: NonNullable<Json>
        }
        SetofOptions: {
          from: 'repocard'
          to: 'projectinfo'
          isOneToOne: true
          isSetofReturn: true
        }
      }
      swap_statuslist_positions: {
        Args: { id_a: string; id_b: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

// Convenience type aliases for common table types
export type Board = Tables<'board'>
type StatusList = Tables<'statuslist'>
type RepoCard = Tables<'repocard'>
type ProjectInfo = Tables<'projectinfo'>
type UserLinkPreset = Tables<'user_link_presets'>

// Comment color type (stored as string in projectinfo.comment_color)
// Matches COMMENT_BORDER_COLORS keys in CommentDisplay.tsx
export type CommentColor =
  | 'primary'
  | 'blue'
  | 'green'
  | 'amber'
  | 'purple'
  | 'rose'
  | 'cyan'
  | 'neutral'
