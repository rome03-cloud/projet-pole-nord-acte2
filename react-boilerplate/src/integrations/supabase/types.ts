export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          created_at: string
          id: string
          message: string
          type: string
          user_email: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          type: string
          user_email?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          type?: string
          user_email?: string | null
        }
        Relationships: []
      }
      tickets: {
        Row: {
          amount: number | null
          code: string
          created_at: string
          deposit_proof_url: string | null
          issued_at: string | null
          phone: string | null
          provider: string | null
          qr_code: string | null
          qr_secret: string | null
          qr_signature: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requested_at: string | null
          scanned_at: string | null
          status: string
          transaction_ref: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        Insert: {
          amount?: number | null
          code: string
          created_at?: string
          deposit_proof_url?: string | null
          issued_at?: string | null
          phone?: string | null
          provider?: string | null
          qr_code?: string | null
          qr_secret?: string | null
          qr_signature?: string | null
          rejected_at?: string | null
          rejection_reason?: string | null
          requested_at?: string | null
          scanned_at?: string | null
          status?: string
          transaction_ref?: string | null
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Update: {
          amount?: number | null
          code?: string
          created_at?: string
          deposit_proof_url?: string | null
          issued_at?: string | null
          phone?: string | null
          provider?: string | null
          qr_code?: string | null
          qr_secret?: string | null
          qr_signature?: string | null
          rejected_at?: string | null
          rejection_reason?: string | null
          requested_at?: string | null
          scanned_at?: string | null
          status?: string
          transaction_ref?: string | null
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_issue_all: { Args: never; Returns: number }
      admin_issue_ticket: {
        Args: { _code: string }
        Returns: {
          amount: number | null
          code: string
          created_at: string
          deposit_proof_url: string | null
          issued_at: string | null
          phone: string | null
          provider: string | null
          qr_code: string | null
          qr_secret: string | null
          qr_signature: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requested_at: string | null
          scanned_at: string | null
          status: string
          transaction_ref: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_reset_all: { Args: never; Returns: number }
      admin_reset_ticket: {
        Args: { _code: string }
        Returns: {
          amount: number | null
          code: string
          created_at: string
          deposit_proof_url: string | null
          issued_at: string | null
          phone: string | null
          provider: string | null
          qr_code: string | null
          qr_secret: string | null
          qr_signature: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requested_at: string | null
          scanned_at: string | null
          status: string
          transaction_ref: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      expire_stale_pending_validations: { Args: never; Returns: number }
      get_ticket_public: {
        Args: { _code: string }
        Returns: {
          code: string
          issued_at: string
          qr_code: string
          rejection_reason: string
          status: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      issue_ticket: {
        Args: { _amount: number; _phone: string; _provider: string }
        Returns: {
          amount: number | null
          code: string
          created_at: string
          deposit_proof_url: string | null
          issued_at: string | null
          phone: string | null
          provider: string | null
          qr_code: string | null
          qr_secret: string | null
          qr_signature: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requested_at: string | null
          scanned_at: string | null
          status: string
          transaction_ref: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reject_ticket: {
        Args: { _code: string; _reason: string }
        Returns: {
          amount: number | null
          code: string
          created_at: string
          deposit_proof_url: string | null
          issued_at: string | null
          phone: string | null
          provider: string | null
          qr_code: string | null
          qr_secret: string | null
          qr_signature: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requested_at: string | null
          scanned_at: string | null
          status: string
          transaction_ref: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      request_ticket: {
        Args: {
          _amount: number
          _deposit_proof_url: string
          _phone: string
          _provider: string
          _transaction_ref: string
        }
        Returns: {
          amount: number | null
          code: string
          created_at: string
          deposit_proof_url: string | null
          issued_at: string | null
          phone: string | null
          provider: string | null
          qr_code: string | null
          qr_secret: string | null
          qr_signature: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requested_at: string | null
          scanned_at: string | null
          status: string
          transaction_ref: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      scan_ticket: {
        Args: { _qr_input: string }
        Returns: {
          amount: number | null
          code: string
          created_at: string
          deposit_proof_url: string | null
          issued_at: string | null
          phone: string | null
          provider: string | null
          qr_code: string | null
          qr_secret: string | null
          qr_signature: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requested_at: string | null
          scanned_at: string | null
          status: string
          transaction_ref: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      validate_ticket: {
        Args: { _code: string }
        Returns: {
          amount: number | null
          code: string
          created_at: string
          deposit_proof_url: string | null
          issued_at: string | null
          phone: string | null
          provider: string | null
          qr_code: string | null
          qr_secret: string | null
          qr_signature: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requested_at: string | null
          scanned_at: string | null
          status: string
          transaction_ref: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      app_role: "admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin"],
    },
  },
} as const
