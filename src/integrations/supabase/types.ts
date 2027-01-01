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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      command_activity: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string
          created_at: string
          id: string
          is_ai: boolean
          record_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name: string
          created_at?: string
          id?: string
          is_ai?: boolean
          record_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          id?: string
          is_ai?: boolean
          record_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "command_activity_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "command_records"
            referencedColumns: ["id"]
          },
        ]
      }
      command_ai_access: {
        Row: {
          code: number | null
          id: number
          paused: boolean
          reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code?: number | null
          id?: number
          paused?: boolean
          reason?: string | null
          updated_at?: string
        }
        Update: {
          code?: number | null
          id?: number
          paused?: boolean
          reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      command_audit: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string
          approval_reference: string | null
          created_at: string
          environment: string
          error: string | null
          id: string
          is_demo: boolean
          module: string
          previous_values: Json | null
          provider_reference: string | null
          reason: string | null
          record_id: string | null
          reference: string | null
          result: string
          updated_at: string
          updated_values: Json | null
          version: number | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name: string
          approval_reference?: string | null
          created_at?: string
          environment?: string
          error?: string | null
          id?: string
          is_demo?: boolean
          module: string
          previous_values?: Json | null
          provider_reference?: string | null
          reason?: string | null
          record_id?: string | null
          reference?: string | null
          result?: string
          updated_at?: string
          updated_values?: Json | null
          version?: number | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string
          approval_reference?: string | null
          created_at?: string
          environment?: string
          error?: string | null
          id?: string
          is_demo?: boolean
          module?: string
          previous_values?: Json | null
          provider_reference?: string | null
          reason?: string | null
          record_id?: string | null
          reference?: string | null
          result?: string
          updated_at?: string
          updated_values?: Json | null
          version?: number | null
        }
        Relationships: []
      }
      command_config: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string | null
          id: string
          module: string
          payload: NonNullable<Json>
          reason: string | null
          state: string
          test_results: Json | null
          title: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          module: string
          payload?: NonNullable<Json>
          reason?: string | null
          state?: string
          test_results?: Json | null
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          module?: string
          payload?: NonNullable<Json>
          reason?: string | null
          state?: string
          test_results?: Json | null
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      command_imports: {
        Row: {
          created_at: string
          created_records: number
          duplicate_rows: number
          errors: NonNullable<Json>
          file_name: string
          id: string
          invalid_rows: number
          source: string
          status: string
          total_rows: number
          updated_at: string
          updated_records: number
          uploaded_by: string
          valid_rows: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_records?: number
          duplicate_rows?: number
          errors?: NonNullable<Json>
          file_name: string
          id?: string
          invalid_rows?: number
          source: string
          status?: string
          total_rows?: number
          updated_at?: string
          updated_records?: number
          uploaded_by: string
          valid_rows?: number
        }
        Update: {
          created_at?: string
          created_records?: number
          duplicate_rows?: number
          errors?: NonNullable<Json>
          file_name?: string
          id?: string
          invalid_rows?: number
          source?: string
          status?: string
          total_rows?: number
          updated_at?: string
          updated_records?: number
          uploaded_by?: string
          valid_rows?: number
        }
        Relationships: []
      }
      command_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          full_name: string
          id: string
          role: Database["public"]["Enums"]["command_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          full_name: string
          id?: string
          role: Database["public"]["Enums"]["command_role"]
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          full_name?: string
          id?: string
          role?: Database["public"]["Enums"]["command_role"]
          updated_at?: string
        }
        Relationships: []
      }
      command_login_limits: {
        Row: {
          attempts: number
          key: string
          locked_until: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          key: string
          locked_until?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          key?: string
          locked_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      command_nav_preferences: {
        Row: {
          layout: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          layout?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Update: {
          layout?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      command_outreach_broadcast_test_results: {
        Row: {
          batch_id: string
          campaign_id: string
          channel: string
          completed_at: string
          eligible: number
          simulated: number
          state: string
          template_verified: boolean
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          campaign_id: string
          channel: string
          completed_at?: string
          eligible: number
          simulated: number
          state: string
          template_verified?: boolean
        }
        Update: {
          batch_id?: string
          campaign_id?: string
          channel?: string
          completed_at?: string
          eligible?: number
          simulated?: number
          state?: string
          template_verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "command_outreach_broadcast_test_results_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "command_records"
            referencedColumns: ["id"]
          },
        ]
      }
      command_outreach_prospects: {
        Row: {
          company: string
          created_at: string
          email: string
          email_permission: string
          environment: string
          id: string
          name: string
          owner_id: string
          phone: string
          segment: string
          team: string | null
          updated_at: string
          whatsapp_permission: string
        }
        ComputedFields: never
        Insert: {
          company?: string
          created_at?: string
          email?: string
          email_permission?: string
          environment?: string
          id?: string
          name: string
          owner_id: string
          phone?: string
          segment?: string
          team?: string | null
          updated_at?: string
          whatsapp_permission?: string
        }
        Update: {
          company?: string
          created_at?: string
          email?: string
          email_permission?: string
          environment?: string
          id?: string
          name?: string
          owner_id?: string
          phone?: string
          segment?: string
          team?: string | null
          updated_at?: string
          whatsapp_permission?: string
        }
        Relationships: []
      }
      command_permissions: {
        Row: {
          actions: string[]
          id: string
          module: string
          role: Database["public"]["Enums"]["command_role"]
        }
        ComputedFields: never
        Insert: {
          actions: string[]
          id?: string
          module: string
          role: Database["public"]["Enums"]["command_role"]
        }
        Update: {
          actions?: string[]
          id?: string
          module?: string
          role?: Database["public"]["Enums"]["command_role"]
        }
        Relationships: []
      }
      command_records: {
        Row: {
          amount: number
          approval_state: string
          assigned_to: string | null
          company: string | null
          created_at: string
          customer_key: string | null
          delivery_state: string
          details: NonNullable<Json>
          due_at: string | null
          environment: string
          execution_state: string
          id: string
          is_ai: boolean
          is_demo: boolean
          module: string
          next_action: string | null
          owner_name: string
          reference: string
          related_record_id: string | null
          source: string
          stage_changed_at: string
          status: string
          team: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          approval_state?: string
          assigned_to?: string | null
          company?: string | null
          created_at?: string
          customer_key?: string | null
          delivery_state?: string
          details?: NonNullable<Json>
          due_at?: string | null
          environment?: string
          execution_state?: string
          id?: string
          is_ai?: boolean
          is_demo?: boolean
          module: string
          next_action?: string | null
          owner_name?: string
          reference: string
          related_record_id?: string | null
          source?: string
          stage_changed_at?: string
          status?: string
          team?: string
          title: string
          updated_at?: string
        }
        Update: {
          amount?: number
          approval_state?: string
          assigned_to?: string | null
          company?: string | null
          created_at?: string
          customer_key?: string | null
          delivery_state?: string
          details?: NonNullable<Json>
          due_at?: string | null
          environment?: string
          execution_state?: string
          id?: string
          is_ai?: boolean
          is_demo?: boolean
          module?: string
          next_action?: string | null
          owner_name?: string
          reference?: string
          related_record_id?: string | null
          source?: string
          stage_changed_at?: string
          status?: string
          team?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "command_records_related_record_id_fkey"
            columns: ["related_record_id"]
            isOneToOne: false
            referencedRelation: "command_records"
            referencedColumns: ["id"]
          },
        ]
      }
      command_settings: {
        Row: {
          created_at: string
          environment: string
          id: number
          invitation_days: number
          lockout_minutes: number
          max_login_attempts: number
          session_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          environment?: string
          id?: number
          invitation_days?: number
          lockout_minutes?: number
          max_login_attempts?: number
          session_minutes?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          environment?: string
          id?: number
          invitation_days?: number
          lockout_minutes?: number
          max_login_attempts?: number
          session_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      command_social_drafts: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          payload: NonNullable<Json>
          team: string | null
          title: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          payload: NonNullable<Json>
          team?: string | null
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          payload?: NonNullable<Json>
          team?: string | null
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "command_social_drafts_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      command_social_network: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          next_follow_up: string | null
          notes: string
          owner_id: string
          profile_url: string | null
          status: string
          team: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          name: string
          next_follow_up?: string | null
          notes?: string
          owner_id: string
          profile_url?: string | null
          status?: string
          team?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          next_follow_up?: string | null
          notes?: string
          owner_id?: string
          profile_url?: string | null
          status?: string
          team?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "command_social_network_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      command_social_posts: {
        Row: {
          caption: string
          channel: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          draft_id: string
          draft_version: number
          id: string
          media: NonNullable<Json>
          processed_at: string | null
          scheduled_at: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          caption: string
          channel: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          draft_id: string
          draft_version: number
          id?: string
          media: NonNullable<Json>
          processed_at?: string | null
          scheduled_at?: string | null
          status?: string
          title: string
        }
        Update: {
          caption?: string
          channel?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          draft_id?: string
          draft_version?: number
          id?: string
          media?: NonNullable<Json>
          processed_at?: string | null
          scheduled_at?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "command_social_posts_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "command_social_posts_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "command_social_drafts"
            referencedColumns: ["id"]
          },
        ]
      }
      command_template_messages: {
        Row: {
          block_reasons: string[]
          channel: string
          created_at: string
          created_by: string
          customer_record_id: string
          delivery_state: string
          environment: string
          followup_record_id: string | null
          id: string
          outcome: string
          preview: string
          provider: string
          provider_template_id: string
          reference: string
          request_key: string
          subject: string | null
          template_language: string | null
          template_name: string
          variables: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          block_reasons?: string[]
          channel: string
          created_at?: string
          created_by?: string
          customer_record_id: string
          delivery_state?: string
          environment?: string
          followup_record_id?: string | null
          id?: string
          outcome: string
          preview: string
          provider: string
          provider_template_id: string
          reference?: string
          request_key: string
          subject?: string | null
          template_language?: string | null
          template_name: string
          variables?: NonNullable<Json>
        }
        Update: {
          block_reasons?: string[]
          channel?: string
          created_at?: string
          created_by?: string
          customer_record_id?: string
          delivery_state?: string
          environment?: string
          followup_record_id?: string | null
          id?: string
          outcome?: string
          preview?: string
          provider?: string
          provider_template_id?: string
          reference?: string
          request_key?: string
          subject?: string | null
          template_language?: string | null
          template_name?: string
          variables?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "command_template_messages_customer_record_id_fkey"
            columns: ["customer_record_id"]
            isOneToOne: false
            referencedRelation: "command_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "command_template_messages_followup_record_id_fkey"
            columns: ["followup_record_id"]
            isOneToOne: false
            referencedRelation: "command_records"
            referencedColumns: ["id"]
          },
        ]
      }
      command_user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["command_role"]
          scope: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["command_role"]
          scope?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["command_role"]
          scope?: string
          user_id?: string
        }
        Relationships: []
      }
      staff_profiles: {
        Row: {
          active: boolean
          created_at: string
          full_name: string
          id: string
          notifications: boolean
          team: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          full_name?: string
          id: string
          notifications?: boolean
          team?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          full_name?: string
          id?: string
          notifications?: boolean
          team?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_webhook_events: {
        Row: {
          attempts: number
          delivery_id: string
          event: string
          id: string
          next_attempt_at: string
          outcome: string | null
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          delivery_id: string
          event: string
          id?: string
          next_attempt_at?: string
          outcome?: string | null
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Update: {
          attempts?: number
          delivery_id?: string
          event?: string
          id?: string
          next_attempt_at?: string
          outcome?: string | null
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      command_outreach_brevo_test_results: {
        Row: {
          campaign_id: string | null
          customer_recipient_count: number | null
          delivered: number | null
          provider_status: string | null
          reply_verified_at: string | null
          report_updated_at: string | null
          sent: number | null
          staff_suppressed: boolean | null
          unsubscribed: number | null
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          customer_recipient_count?: never
          delivered?: never
          provider_status?: never
          reply_verified_at?: string | null
          report_updated_at?: string | null
          sent?: never
          staff_suppressed?: never
          unsubscribed?: never
        }
        Update: {
          campaign_id?: string | null
          customer_recipient_count?: never
          delivered?: never
          provider_status?: never
          reply_verified_at?: string | null
          report_updated_at?: string | null
          sent?: never
          staff_suppressed?: never
          unsubscribed?: never
        }
        Relationships: []
      }
    }
    Functions: {
      command_assignable_staff: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          id: string
          team: string
        }[]
      }
      command_can: {
        Args: { _action: string; _module: string }
        Returns: boolean
      }
      command_can_read_role_permissions: {
        Args: { _role: Database["public"]["Enums"]["command_role"] }
        Returns: boolean
      }
      command_capture_scoped_razorpay_receipt: {
        Args: { _order: string; _payment: string }
        Returns: boolean
      }
      command_claim_brevo_internal:
        | { Args: Record<PropertyKey, never>; Returns: Json }
        | { Args: { _tracked: boolean }; Returns: Json }
      command_claim_enquiry_analysis: {
        Args: { _intake_id: string; _lease_token: string }
        Returns: Json
      }
      command_claim_meera_whatsapp_followup: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      command_claim_razorpay_test_receipt: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      command_claim_website_ack_job: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      command_claim_website_email_status: {
        Args: { _id: string; _token: string }
        Returns: string
      }
      command_claim_whatsapp_customer_reply: {
        Args: { _message_id: string; _recipient: string }
        Returns: Json
      }
      command_claim_whatsapp_staff_alert_test: {
        Args: { _task_reference: string }
        Returns: Json
      }
      command_claim_whatsapp_staff_greeting: {
        Args: { _message_id: string; _recipient: string }
        Returns: boolean
      }
      command_claim_whatsapp_staff_message: {
        Args: {
          _body: string
          _id: string
          _marketing: boolean
          _request: string
          _staff: string
          _template: boolean
        }
        Returns: string
      }
      command_claim_whatsapp_template_job: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      command_complete_whatsapp_meera_callback: {
        Args: { _call: string; _conversation: string }
        Returns: boolean
      }
      command_decide_whatsapp_staff_callback: {
        Args: {
          _conversation: string
          _decision: string
          _meera_ready: boolean
          _token: string
        }
        Returns: Json
      }
      command_enquiry_knowledge_context: {
        Args: { _interest: string; _message: string }
        Returns: Json
      }
      command_ensure_enquiry_review_task: {
        Args: { _enquiry_id: string }
        Returns: Json
      }
      command_fail_whatsapp_meera_callback: {
        Args: { _conversation: string }
        Returns: boolean
      }
      command_finish_enquiry_analysis: {
        Args: {
          _failure_code?: string
          _intake_id: string
          _lease_token: string
          _model?: string
          _result?: Json
        }
        Returns: Json
      }
      command_finish_meera_whatsapp_followup: {
        Args: { _id: string; _provider: string; _state: string }
        Returns: undefined
      }
      command_finish_razorpay_test_receipt: {
        Args: { _error: string; _id: string; _provider: string; _state: string }
        Returns: undefined
      }
      command_finish_website_ack_job: {
        Args: { _error: string; _id: string; _provider: string; _state: string }
        Returns: undefined
      }
      command_finish_website_email_status: {
        Args: { _id: string; _provider: string; _status: string }
        Returns: undefined
      }
      command_finish_whatsapp_staff_message: {
        Args: { _provider: string; _request: string; _state: string }
        Returns: boolean
      }
      command_finish_whatsapp_template_job: {
        Args: { _error: string; _id: string; _provider: string; _state: string }
        Returns: undefined
      }
      command_get_brevo_internal_report_job: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      command_import_contacts: {
        Args: { _file: string; _rows: Json; _source: string }
        Returns: string
      }
      command_import_outreach_prospects_test: {
        Args: { _default_segment?: string; _rows: Json }
        Returns: Json
      }
      command_ingest_enquiry: {
        Args: { _event_id: string; _input: Json; _source: string }
        Returns: Json
      }
      command_ingest_website_test: {
        Args: { _event_id: string; _payload: Json }
        Returns: Json
      }
      command_ingest_whatsapp_test_batch: {
        Args: { _events: Json }
        Returns: Json
      }
      command_ingest_whatsapp_test_message: {
        Args: { _event: Json }
        Returns: Json
      }
      command_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      command_login_check: { Args: { _key: string }; Returns: boolean }
      command_login_result: {
        Args: { _key: string; _success: boolean }
        Returns: undefined
      }
      command_match_outreach_upload_test: {
        Args: { _channel: string; _destinations: string[] }
        Returns: Json
      }
      command_meera_followup_mode: {
        Args: { _automatic?: boolean }
        Returns: boolean
      }
      command_outreach_audience_test: {
        Args: { _channel: string; _customer_ids?: string[]; _demo?: boolean }
        Returns: {
          customer_id: string
          decision: string
          destination_fingerprint: string
        }[]
      }
      command_outreach_preview_test: {
        Args: { _channel: string; _customer_ids?: string[]; _demo?: boolean }
        Returns: Json
      }
      command_pending_enquiry_analysis: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      command_phase3_request: { Args: { _id: string }; Returns: string }
      command_pipeline_stages: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      command_prepare_ecommerce_quote_test: {
        Args: { _enquiry_id: string }
        Returns: Json
      }
      command_publish_config: {
        Args: { _id: string; _mapping?: Json }
        Returns: undefined
      }
      command_queue_retention_review_test: {
        Args: { _channel: string; _demo: boolean }
        Returns: Json
      }
      command_queue_whatsapp_sales_handoff_test: {
        Args: {
          _kind: string
          _message_id: string
          _preference: string
          _requirement: string
        }
        Returns: Json
      }
      command_queue_whatsapp_template: {
        Args: {
          _body: string
          _category: string
          _due: string
          _id: string
          _language: string
          _name: string
          _parameters: Json
          _request: string
          _selected?: string[]
          _staff: string
        }
        Returns: number
      }
      command_quote_action: {
        Args: { _action: string; _id: string }
        Returns: string
      }
      command_quote_order_payment_test: {
        Args: { _payment_simulated?: boolean; _quote_id: string }
        Returns: Json
      }
      command_read_live_call_transcript: {
        Args: { _id: string }
        Returns: string
      }
      command_read_whatsapp_template_jobs: {
        Args: { _ids: string[] }
        Returns: {
          body: string
          due_at: string
          id: string
          source_id: string
          status: string
        }[]
      }
      command_record_brevo_internal: {
        Args: {
          _accepted: boolean
          _campaign_id: string
          _provider_campaign_id: number
        }
        Returns: Json
      }
      command_record_brevo_internal_report: {
        Args: {
          _delivered: number
          _provider_campaign_id: number
          _sent: number
          _staff_suppressed: boolean
          _status: string
          _unsubscribed: number
        }
        Returns: Json
      }
      command_record_elevenlabs_staff_test_event: {
        Args: { _event: Json }
        Returns: Json
      }
      command_record_elevenlabs_support_test_event: {
        Args: { _event: Json }
        Returns: Json
      }
      command_record_elevenlabs_test_call: {
        Args: { _event: Json }
        Returns: Json
      }
      command_record_whatsapp_callback_outcome: {
        Args: {
          _call: string
          _conversation: string
          _follow_up_signal: string
          _transcript: string
        }
        Returns: boolean
      }
      command_record_whatsapp_customer_reply: {
        Args: {
          _message_id: string
          _provider_id: string
          _reply_text: string
          _state: string
        }
        Returns: boolean
      }
      command_record_whatsapp_meera_callback: {
        Args: { _conversation: string; _task_reference: string }
        Returns: boolean
      }
      command_record_whatsapp_staff_alert_test: {
        Args: { _conversation_id: string; _task_reference: string }
        Returns: Json
      }
      command_record_whatsapp_staff_greeting: {
        Args: { _message_id: string; _provider_id: string; _state: string }
        Returns: boolean
      }
      command_redact: { Args: { _value: Json }; Returns: Json }
      command_reporting_viewer_test: {
        Args: { _from?: string; _to?: string }
        Returns: Json
      }
      command_retention_review_test: {
        Args: { _channel: string; _demo: boolean }
        Returns: Json
      }
      command_run_outreach_broadcast_test: {
        Args: { _channel: string; _max?: number }
        Returns: Json
      }
      command_sales_recovery_staff_review_test: {
        Args: { _demo: boolean; _opportunity_id: string }
        Returns: Json
      }
      command_sales_recovery_test: {
        Args: { _demo: boolean; _opportunity_id?: string }
        Returns: Json
      }
      command_save_outreach_draft_test: {
        Args: {
          _channel: string
          _customer_ids?: string[]
          _draft_id: string
          _message: string
          _scheduled_at?: string
          _subject: string
          _title: string
        }
        Returns: Json
      }
      command_save_outreach_draft_with_template_test: {
        Args: {
          _channel: string
          _customer_ids?: string[]
          _draft_id: string
          _message: string
          _scheduled_at?: string
          _subject: string
          _title: string
          _wa_template?: Json
        }
        Returns: Json
      }
      command_scope: {
        Args: { _assigned: string; _team: string }
        Returns: boolean
      }
      command_social_post_action_test: {
        Args: {
          _action: string
          _note?: string
          _post_id: string
          _scheduled_at?: string
        }
        Returns: {
          caption: string
          channel: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          draft_id: string
          draft_version: number
          id: string
          media: NonNullable<Json>
          processed_at: string | null
          scheduled_at: string | null
          status: string
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "command_social_posts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      command_social_submit_test: {
        Args: {
          _channels: string[]
          _draft_id: string
          _scheduled_at?: string
          _version: number
        }
        Returns: {
          caption: string
          channel: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          draft_id: string
          draft_version: number
          id: string
          media: NonNullable<Json>
          processed_at: string | null
          scheduled_at: string | null
          status: string
          title: string
        }[]
        SetofOptions: {
          from: "*"
          to: "command_social_posts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      command_staff_callback_route_test: {
        Args: { _conversation?: string; _operation: string; _status?: number }
        Returns: Json
      }
      command_staff_change: {
        Args: {
          _action: string
          _id: string
          _reason: string
          _replacement?: string
          _value: string
        }
        Returns: undefined
      }
      command_stage_outreach_test: {
        Args: { _campaign_id: string; _customer_ids?: string[] }
        Returns: Json
      }
      command_store_live_call_transcript: {
        Args: { _id: string; _transcript: string }
        Returns: boolean
      }
      command_submit_dashboard_enquiry: {
        Args: { _actor: string; _event_id: string; _form?: Json; _input: Json }
        Returns: Json
      }
      command_whatsapp_handoff_assignment: {
        Args: { _phone?: string; _staff?: string }
        Returns: Json
      }
      command_whatsapp_inbox_automation_allowed: {
        Args: { _message_id: string; _recipient: string }
        Returns: boolean
      }
      command_whatsapp_inbox_info: { Args: { _ids: string[] }; Returns: Json }
      command_whatsapp_inbox_takeover: {
        Args: { _id: string; _paused: boolean; _staff: string }
        Returns: boolean
      }
      staff_voice_pilot_allowed: { Args: { _email: string }; Returns: boolean }
      staff_voice_pilot_test: {
        Args: { cid: string; code: string; op: string; uid: string }
        Returns: Json
      }
      staff_voice_test: {
        Args: {
          cid: string
          code: string
          op: string
          summary_json: Json
          uid: string
        }
        Returns: Json
      }
    }
    Enums: {
      command_role:
        | "Super Admin"
        | "Sales/Operations User"
        | "Knowledge Contributor"
        | "Reporting Viewer"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      command_role: [
        "Super Admin",
        "Sales/Operations User",
        "Knowledge Contributor",
        "Reporting Viewer",
      ],
    },
  },
} as const
