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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string
          admin_user_id: string
          created_at: string
          details: Json | null
          id: string
          target_email: string | null
          target_user_id: string | null
        }
        Insert: {
          action: string
          admin_user_id: string
          created_at?: string
          details?: Json | null
          id?: string
          target_email?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          admin_user_id?: string
          created_at?: string
          details?: Json | null
          id?: string
          target_email?: string | null
          target_user_id?: string | null
        }
        Relationships: []
      }
      ai_match_suggestions: {
        Row: {
          confidence_score: number | null
          created_at: string
          id: string
          normalized_name: string | null
          raw_name: string
          reviewed_at: string | null
          reviewed_by: string | null
          source_record_id: string
          source_type: string
          status: string
          suggested_product_id: string | null
          suggestion_reason: string | null
          updated_at: string
        }
        Insert: {
          confidence_score?: number | null
          created_at?: string
          id?: string
          normalized_name?: string | null
          raw_name: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_record_id: string
          source_type: string
          status?: string
          suggested_product_id?: string | null
          suggestion_reason?: string | null
          updated_at?: string
        }
        Update: {
          confidence_score?: number | null
          created_at?: string
          id?: string
          normalized_name?: string | null
          raw_name?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_record_id?: string
          source_type?: string
          status?: string
          suggested_product_id?: string | null
          suggestion_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_match_suggestions_suggested_product_id_fkey"
            columns: ["suggested_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      api_configurations: {
        Row: {
          config_key: string
          config_value: string
          created_at: string
          id: string
          location: string
          service: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          config_key: string
          config_value: string
          created_at?: string
          id?: string
          location: string
          service: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config_key?: string
          config_value?: string
          created_at?: string
          id?: string
          location?: string
          service?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cost_centers: {
        Row: {
          created_at: string
          id: string
          name: string
          type: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          type?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          type?: string
        }
        Relationships: []
      }
      count_allocations: {
        Row: {
          allocated_qty: number
          created_at: string
          id: string
          location_id: string
          product_id: string
          session_id: string
        }
        Insert: {
          allocated_qty?: number
          created_at?: string
          id?: string
          location_id: string
          product_id: string
          session_id: string
        }
        Update: {
          allocated_qty?: number
          created_at?: string
          id?: string
          location_id?: string
          product_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "count_allocations_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "count_allocations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "count_allocations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "shared_count_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboard_card_settings: {
        Row: {
          created_at: string
          id: string
          show_break_even: boolean
          show_cogs: boolean
          show_labor_analytics: boolean
          show_profit_loss: boolean
          show_quick_stats: boolean
          show_sales_chart: boolean
          show_sales_overview: boolean
          show_schedule: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          show_break_even?: boolean
          show_cogs?: boolean
          show_labor_analytics?: boolean
          show_profit_loss?: boolean
          show_quick_stats?: boolean
          show_sales_chart?: boolean
          show_sales_overview?: boolean
          show_schedule?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          show_break_even?: boolean
          show_cogs?: boolean
          show_labor_analytics?: boolean
          show_profit_loss?: boolean
          show_quick_stats?: boolean
          show_sales_chart?: boolean
          show_sales_overview?: boolean
          show_schedule?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      delivery_execution: {
        Row: {
          created_at: string
          date: string
          delivered_by: string | null
          id: string
          product_id: string
          quantity_delivered: number
          request_id: string
        }
        Insert: {
          created_at?: string
          date?: string
          delivered_by?: string | null
          id?: string
          product_id: string
          quantity_delivered: number
          request_id: string
        }
        Update: {
          created_at?: string
          date?: string
          delivered_by?: string | null
          id?: string
          product_id?: string
          quantity_delivered?: number
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_execution_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_execution_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "delivery_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_requests: {
        Row: {
          created_at: string
          date: string
          id: string
          location_id: string
          product_id: string
          quantity_requested: number
          requested_by: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          date?: string
          id?: string
          location_id: string
          product_id: string
          quantity_requested: number
          requested_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          location_id?: string
          product_id?: string
          quantity_requested?: number
          requested_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_requests_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_balances: {
        Row: {
          avg_unit_cost: number | null
          id: string
          location_id: string
          product_id: string
          qty_on_hand: number
          updated_at: string
        }
        Insert: {
          avg_unit_cost?: number | null
          id?: string
          location_id: string
          product_id: string
          qty_on_hand?: number
          updated_at?: string
        }
        Update: {
          avg_unit_cost?: number | null
          id?: string
          location_id?: string
          product_id?: string
          qty_on_hand?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_balances_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_balances_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_lines: {
        Row: {
          created_at: string
          detected_product_id: string | null
          final_product_id: string | null
          id: string
          normalized_product_name: string | null
          notes: string | null
          quantity: number | null
          raw_product_name: string
          review_status: string
          stock_post_status: string
          total_price: number | null
          unit: string | null
          unit_price: number | null
          upload_id: string
        }
        Insert: {
          created_at?: string
          detected_product_id?: string | null
          final_product_id?: string | null
          id?: string
          normalized_product_name?: string | null
          notes?: string | null
          quantity?: number | null
          raw_product_name: string
          review_status?: string
          stock_post_status?: string
          total_price?: number | null
          unit?: string | null
          unit_price?: number | null
          upload_id: string
        }
        Update: {
          created_at?: string
          detected_product_id?: string | null
          final_product_id?: string | null
          id?: string
          normalized_product_name?: string | null
          notes?: string | null
          quantity?: number | null
          raw_product_name?: string
          review_status?: string
          stock_post_status?: string
          total_price?: number | null
          unit?: string | null
          unit_price?: number | null
          upload_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_lines_detected_product_id_fkey"
            columns: ["detected_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_lines_final_product_id_fkey"
            columns: ["final_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_lines_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "inventory_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          location_id: string
          movement_type: Database["public"]["Enums"]["movement_type"]
          product_id: string
          qty: number
          reference_id: string | null
          reference_type: string | null
          supplier_qty: number | null
          supplier_unit: string | null
          unit_cost: number | null
          unit_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          location_id: string
          movement_type: Database["public"]["Enums"]["movement_type"]
          product_id: string
          qty: number
          reference_id?: string | null
          reference_type?: string | null
          supplier_qty?: number | null
          supplier_unit?: string | null
          unit_cost?: number | null
          unit_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          location_id?: string
          movement_type?: Database["public"]["Enums"]["movement_type"]
          product_id?: string
          qty?: number
          reference_id?: string | null
          reference_type?: string | null
          supplier_qty?: number | null
          supplier_unit?: string | null
          unit_cost?: number | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_snapshots: {
        Row: {
          counted_by: string | null
          created_at: string
          date: string
          id: string
          location_id: string
          product_id: string
          quantity: number
          restaurant_qty: number | null
          storage_qty: number | null
        }
        Insert: {
          counted_by?: string | null
          created_at?: string
          date?: string
          id?: string
          location_id: string
          product_id: string
          quantity: number
          restaurant_qty?: number | null
          storage_qty?: number | null
        }
        Update: {
          counted_by?: string | null
          created_at?: string
          date?: string
          id?: string
          location_id?: string
          product_id?: string
          quantity?: number
          restaurant_qty?: number | null
          storage_qty?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_snapshots_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_snapshots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_uploads: {
        Row: {
          created_at: string
          file_name: string | null
          id: string
          location_id: string
          matched_lines: number | null
          notes: string | null
          source: string
          status: string
          total_lines: number | null
          unmatched_lines: number | null
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          file_name?: string | null
          id?: string
          location_id: string
          matched_lines?: number | null
          notes?: string | null
          source?: string
          status?: string
          total_lines?: number | null
          unmatched_lines?: number | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string | null
          id?: string
          location_id?: string
          matched_lines?: number | null
          notes?: string | null
          source?: string
          status?: string
          total_lines?: number | null
          unmatched_lines?: number | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_uploads_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_product_mapping: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          invoice_product_name: string
          product_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_product_name: string
          product_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_product_name?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_product_mapping_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_units: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          language: string
          normalized_unit: string
          notes: string | null
          raw_unit: string
          supplier_id: string | null
          unit_category: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          language?: string
          normalized_unit: string
          notes?: string | null
          raw_unit: string
          supplier_id?: string | null
          unit_category: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          language?: string
          normalized_unit?: string
          notes?: string | null
          raw_unit?: string
          supplier_id?: string | null
          unit_category?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_units_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      labor_costs: {
        Row: {
          created_at: string
          date: string
          id: string
          location: string
          total_cost: number
        }
        Insert: {
          created_at?: string
          date?: string
          id?: string
          location?: string
          total_cost?: number
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          location?: string
          total_cost?: number
        }
        Relationships: []
      }
      location_products: {
        Row: {
          created_at: string
          id: string
          location_id: string
          product_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          location_id: string
          product_id: string
        }
        Update: {
          created_at?: string
          id?: string
          location_id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_products_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      location_recipes: {
        Row: {
          created_at: string
          id: string
          location_id: string
          recipe_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          location_id: string
          recipe_id: string
        }
        Update: {
          created_at?: string
          id?: string
          location_id?: string
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_recipes_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_recipes_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          parent_location_id: string | null
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          parent_location_id?: string | null
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          parent_location_id?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "locations_parent_location_id_fkey"
            columns: ["parent_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      login_history: {
        Row: {
          email: string | null
          id: string
          ip_address: string | null
          logged_in_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          email?: string | null
          id?: string
          ip_address?: string | null
          logged_in_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          email?: string | null
          id?: string
          ip_address?: string | null
          logged_in_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      menu_items: {
        Row: {
          category: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          pos_code: string | null
          recipe_id: string | null
          sales_price: number | null
          updated_at: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          pos_code?: string | null
          recipe_id?: string | null
          sales_price?: number | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          pos_code?: string | null
          recipe_id?: string | null
          sales_price?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      org_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string | null
          id: string
          invited_by: string | null
          org_id: string
          role: string
          token: string | null
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string | null
          id?: string
          invited_by?: string | null
          org_id: string
          role?: string
          token?: string | null
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string | null
          id?: string
          invited_by?: string | null
          org_id?: string
          role?: string
          token?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "org_invitations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      org_members: {
        Row: {
          accepted_at: string | null
          created_at: string
          id: string
          invited_at: string | null
          invited_by: string | null
          is_active: boolean
          org_id: string
          role: string
          user_id: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          is_active?: boolean
          org_id: string
          role?: string
          user_id: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          is_active?: boolean
          org_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_members_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      orgs: {
        Row: {
          created_at: string
          currency: string
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          plan: string
          slug: string | null
          timezone: string
          trial_ends_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          plan?: string
          slug?: string | null
          timezone?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          plan?: string
          slug?: string | null
          timezone?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      product_aliases: {
        Row: {
          alias_name: string
          alias_type: string
          confidence_score: number | null
          created_at: string
          created_by: string | null
          id: string
          is_verified: boolean
          language: string | null
          product_id: string
          supplier_id: string | null
          updated_at: string
        }
        Insert: {
          alias_name: string
          alias_type?: string
          confidence_score?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_verified?: boolean
          language?: string | null
          product_id: string
          supplier_id?: string | null
          updated_at?: string
        }
        Update: {
          alias_name?: string
          alias_type?: string
          confidence_score?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_verified?: boolean
          language?: string | null
          product_id?: string
          supplier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_aliases_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_aliases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      product_pack_conversions: {
        Row: {
          base_unit: string
          conversion_source: string | null
          created_at: string
          effective_from: string | null
          effective_to: string | null
          id: string
          is_active: boolean
          normalized_unit: string
          notes: string | null
          product_id: string
          quantity_per_pack: number
          supplier_id: string | null
          updated_at: string
        }
        Insert: {
          base_unit: string
          conversion_source?: string | null
          created_at?: string
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          is_active?: boolean
          normalized_unit: string
          notes?: string | null
          product_id: string
          quantity_per_pack: number
          supplier_id?: string | null
          updated_at?: string
        }
        Update: {
          base_unit?: string
          conversion_source?: string | null
          created_at?: string
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          is_active?: boolean
          normalized_unit?: string
          notes?: string | null
          product_id?: string
          quantity_per_pack?: number
          supplier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_pack_conversions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_pack_conversions_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          base_unit: string | null
          category: string | null
          created_at: string
          default_unit_id: string | null
          default_yield: number | null
          display_name: string | null
          id: string
          image_url: string | null
          is_active: boolean
          name: string
          producer: string | null
          setup_complete: boolean
          storage_type: string | null
          supplier_code: string | null
          updated_at: string
          yield_type: string | null
        }
        Insert: {
          base_unit?: string | null
          category?: string | null
          created_at?: string
          default_unit_id?: string | null
          default_yield?: number | null
          display_name?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name: string
          producer?: string | null
          setup_complete?: boolean
          storage_type?: string | null
          supplier_code?: string | null
          updated_at?: string
          yield_type?: string | null
        }
        Update: {
          base_unit?: string | null
          category?: string | null
          created_at?: string
          default_unit_id?: string | null
          default_yield?: number | null
          display_name?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name?: string
          producer?: string | null
          setup_complete?: boolean
          storage_type?: string | null
          supplier_code?: string | null
          updated_at?: string
          yield_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_default_unit_id_fkey"
            columns: ["default_unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      purchase_line_items: {
        Row: {
          conversion_rule_id: string | null
          conversion_source: string | null
          cost_center_id: string | null
          created_at: string
          description: string
          detected_product_id: string | null
          discount: number | null
          final_product_id: string | null
          gross_weight: number | null
          id: string
          is_vat: boolean
          net_weight: number | null
          normalized_product_name: string | null
          normalized_qty: number | null
          normalized_unit: string | null
          normalized_unit_cost: number | null
          packaging_rule_id: string | null
          purchase_id: string
          purchase_unit: string | null
          quantity: number | null
          raw_product_name: string | null
          resolution_notes: string | null
          resolution_status: string | null
          review_status: string
          stock_post_status: string
          supplier_product_code: string | null
          total_price: number | null
          unit: string | null
          unit_price: number | null
          vat_percent: number | null
          yield_ratio: number | null
        }
        Insert: {
          conversion_rule_id?: string | null
          conversion_source?: string | null
          cost_center_id?: string | null
          created_at?: string
          description: string
          detected_product_id?: string | null
          discount?: number | null
          final_product_id?: string | null
          gross_weight?: number | null
          id?: string
          is_vat?: boolean
          net_weight?: number | null
          normalized_product_name?: string | null
          normalized_qty?: number | null
          normalized_unit?: string | null
          normalized_unit_cost?: number | null
          packaging_rule_id?: string | null
          purchase_id: string
          purchase_unit?: string | null
          quantity?: number | null
          raw_product_name?: string | null
          resolution_notes?: string | null
          resolution_status?: string | null
          review_status?: string
          stock_post_status?: string
          supplier_product_code?: string | null
          total_price?: number | null
          unit?: string | null
          unit_price?: number | null
          vat_percent?: number | null
          yield_ratio?: number | null
        }
        Update: {
          conversion_rule_id?: string | null
          conversion_source?: string | null
          cost_center_id?: string | null
          created_at?: string
          description?: string
          detected_product_id?: string | null
          discount?: number | null
          final_product_id?: string | null
          gross_weight?: number | null
          id?: string
          is_vat?: boolean
          net_weight?: number | null
          normalized_product_name?: string | null
          normalized_qty?: number | null
          normalized_unit?: string | null
          normalized_unit_cost?: number | null
          packaging_rule_id?: string | null
          purchase_id?: string
          purchase_unit?: string | null
          quantity?: number | null
          raw_product_name?: string | null
          resolution_notes?: string | null
          resolution_status?: string | null
          review_status?: string
          stock_post_status?: string
          supplier_product_code?: string | null
          total_price?: number | null
          unit?: string | null
          unit_price?: number | null
          vat_percent?: number | null
          yield_ratio?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_line_items_conversion_rule_id_fkey"
            columns: ["conversion_rule_id"]
            isOneToOne: false
            referencedRelation: "unit_conversions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_line_items_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_line_items_detected_product_id_fkey"
            columns: ["detected_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_line_items_final_product_id_fkey"
            columns: ["final_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_line_items_packaging_rule_id_fkey"
            columns: ["packaging_rule_id"]
            isOneToOne: false
            referencedRelation: "supplier_packaging_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_line_items_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      purchases: {
        Row: {
          attachment_url: string | null
          category: string
          created_at: string
          created_by: string | null
          currency: string
          document_source: string
          due_date: string | null
          extraction_json: Json | null
          extraction_model: string | null
          extraction_version: string | null
          force_confirmed: boolean
          id: string
          import_status: string
          invoice_date: string
          invoice_number: string | null
          location: string
          notes: string | null
          payment_date: string | null
          status: string
          subtotal: number | null
          supplier_id: string
          total_amount: number
          updated_at: string
          vat_amount: number | null
        }
        Insert: {
          attachment_url?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          currency?: string
          document_source?: string
          due_date?: string | null
          extraction_json?: Json | null
          extraction_model?: string | null
          extraction_version?: string | null
          force_confirmed?: boolean
          id?: string
          import_status?: string
          invoice_date: string
          invoice_number?: string | null
          location: string
          notes?: string | null
          payment_date?: string | null
          status?: string
          subtotal?: number | null
          supplier_id: string
          total_amount: number
          updated_at?: string
          vat_amount?: number | null
        }
        Update: {
          attachment_url?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          document_source?: string
          due_date?: string | null
          extraction_json?: Json | null
          extraction_model?: string | null
          extraction_version?: string | null
          force_confirmed?: boolean
          id?: string
          import_status?: string
          invoice_date?: string
          invoice_number?: string | null
          location?: string
          notes?: string | null
          payment_date?: string | null
          status?: string
          subtotal?: number | null
          supplier_id?: string
          total_amount?: number
          updated_at?: string
          vat_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_import_lines: {
        Row: {
          confidence_score: number | null
          created_at: string
          id: string
          import_id: string
          line_type: string
          linked_product_id: string | null
          parsed_name: string | null
          qty: number | null
          raw_line_text: string | null
          review_status: string
          suggested_product_id: string | null
          unit: string | null
        }
        Insert: {
          confidence_score?: number | null
          created_at?: string
          id?: string
          import_id: string
          line_type?: string
          linked_product_id?: string | null
          parsed_name?: string | null
          qty?: number | null
          raw_line_text?: string | null
          review_status?: string
          suggested_product_id?: string | null
          unit?: string | null
        }
        Update: {
          confidence_score?: number | null
          created_at?: string
          id?: string
          import_id?: string
          line_type?: string
          linked_product_id?: string | null
          parsed_name?: string | null
          qty?: number | null
          raw_line_text?: string | null
          review_status?: string
          suggested_product_id?: string | null
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recipe_import_lines_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "recipe_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_import_lines_linked_product_id_fkey"
            columns: ["linked_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_import_lines_suggested_product_id_fkey"
            columns: ["suggested_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_imports: {
        Row: {
          ai_parse_status: string
          created_at: string
          created_by: string | null
          id: string
          original_text: string | null
          parsed_instructions: string | null
          parsed_notes: string | null
          recipe_id: string | null
          source_type: string
          uploaded_file_url: string | null
        }
        Insert: {
          ai_parse_status?: string
          created_at?: string
          created_by?: string | null
          id?: string
          original_text?: string | null
          parsed_instructions?: string | null
          parsed_notes?: string | null
          recipe_id?: string | null
          source_type?: string
          uploaded_file_url?: string | null
        }
        Update: {
          ai_parse_status?: string
          created_at?: string
          created_by?: string | null
          id?: string
          original_text?: string | null
          parsed_instructions?: string | null
          parsed_notes?: string | null
          recipe_id?: string | null
          source_type?: string
          uploaded_file_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recipe_imports_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_ingredients: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          prep_loss_pct: number | null
          product_id: string | null
          quantity: number
          recipe_id: string
          sub_recipe_id: string | null
          unit: string
        }
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          prep_loss_pct?: number | null
          product_id?: string | null
          quantity: number
          recipe_id: string
          sub_recipe_id?: string | null
          unit: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          prep_loss_pct?: number | null
          product_id?: string | null
          quantity?: number
          recipe_id?: string
          sub_recipe_id?: string | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_ingredients_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_ingredients_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_ingredients_sub_recipe_id_fkey"
            columns: ["sub_recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipes: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          type: string
          updated_at: string
          valid_from: string | null
          valid_to: string | null
          yield_portions: number | null
          yield_qty: number
          yield_unit: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          type?: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
          yield_portions?: number | null
          yield_qty?: number
          yield_unit?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          type?: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
          yield_portions?: number | null
          yield_qty?: number
          yield_unit?: string
        }
        Relationships: []
      }
      reconciliation_records: {
        Row: {
          counted_qty: number
          created_at: string
          date: string
          expected_qty: number
          id: string
          location_id: string
          notes: string | null
          product_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          snapshot_id: string | null
          status: string
          variance: number | null
          variance_cost: number | null
          variance_pct: number | null
        }
        Insert: {
          counted_qty?: number
          created_at?: string
          date?: string
          expected_qty?: number
          id?: string
          location_id: string
          notes?: string | null
          product_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          snapshot_id?: string | null
          status?: string
          variance?: number | null
          variance_cost?: number | null
          variance_pct?: number | null
        }
        Update: {
          counted_qty?: number
          created_at?: string
          date?: string
          expected_qty?: number
          id?: string
          location_id?: string
          notes?: string | null
          product_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          snapshot_id?: string | null
          status?: string
          variance?: number | null
          variance_cost?: number | null
          variance_pct?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "reconciliation_records_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reconciliation_records_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reconciliation_records_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "inventory_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_purchases: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          day_of_month: number | null
          day_of_week: number | null
          frequency: string
          id: string
          is_active: boolean
          last_created_at: string | null
          location: string
          next_due_date: string | null
          notes: string | null
          supplier_id: string
          total_amount: number
          updated_at: string
          vat_amount: number | null
        }
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          day_of_month?: number | null
          day_of_week?: number | null
          frequency?: string
          id?: string
          is_active?: boolean
          last_created_at?: string | null
          location: string
          next_due_date?: string | null
          notes?: string | null
          supplier_id: string
          total_amount: number
          updated_at?: string
          vat_amount?: number | null
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          day_of_month?: number | null
          day_of_week?: number | null
          frequency?: string
          id?: string
          is_active?: boolean
          last_created_at?: string | null
          location?: string
          next_due_date?: string | null
          notes?: string | null
          supplier_id?: string
          total_amount?: number
          updated_at?: string
          vat_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "recurring_purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          amount: number
          created_at: string
          date: string
          hour: number | null
          id: string
          location: string
          order_count: number | null
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          date?: string
          hour?: number | null
          id?: string
          location?: string
          order_count?: number | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          date?: string
          hour?: number | null
          id?: string
          location?: string
          order_count?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      sales_daily: {
        Row: {
          cost_center_id: string | null
          created_at: string
          date: string
          gross_sales: number
          id: string
          location: string
          net_sales: number
          source: string
        }
        Insert: {
          cost_center_id?: string | null
          created_at?: string
          date?: string
          gross_sales?: number
          id?: string
          location: string
          net_sales?: number
          source?: string
        }
        Update: {
          cost_center_id?: string | null
          created_at?: string
          date?: string
          gross_sales?: number
          id?: string
          location?: string
          net_sales?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_daily_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_item_lines: {
        Row: {
          created_at: string
          date: string
          id: string
          location: string
          menu_item_id: string | null
          pos_item_name: string | null
          quantity: number
          total_price: number | null
          unit_price: number | null
        }
        Insert: {
          created_at?: string
          date?: string
          id?: string
          location: string
          menu_item_id?: string | null
          pos_item_name?: string | null
          quantity?: number
          total_price?: number | null
          unit_price?: number | null
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          location?: string
          menu_item_id?: string | null
          pos_item_name?: string | null
          quantity?: number
          total_price?: number | null
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_item_lines_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      schedules: {
        Row: {
          created_at: string
          date: string
          end_time: string
          id: string
          is_active: boolean | null
          location: string | null
          staff_id: string
          start_time: string
        }
        Insert: {
          created_at?: string
          date?: string
          end_time: string
          id?: string
          is_active?: boolean | null
          location?: string | null
          staff_id: string
          start_time: string
        }
        Update: {
          created_at?: string
          date?: string
          end_time?: string
          id?: string
          is_active?: boolean | null
          location?: string | null
          staff_id?: string
          start_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedules_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_count_entries: {
        Row: {
          created_at: string
          id: string
          product_id: string
          quantity: number
          session_id: string
          storage_zone_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          quantity?: number
          session_id: string
          storage_zone_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          quantity?: number
          session_id?: string
          storage_zone_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_count_entries_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_count_entries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "shared_count_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_count_entries_storage_zone_id_fkey"
            columns: ["storage_zone_id"]
            isOneToOne: false
            referencedRelation: "storage_zones"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_count_sessions: {
        Row: {
          allocated_by: string | null
          completed_at: string | null
          counted_by: string | null
          created_at: string
          date: string
          id: string
          status: string
          storage_group_id: string
        }
        Insert: {
          allocated_by?: string | null
          completed_at?: string | null
          counted_by?: string | null
          created_at?: string
          date?: string
          id?: string
          status?: string
          storage_group_id: string
        }
        Update: {
          allocated_by?: string | null
          completed_at?: string | null
          counted_by?: string | null
          created_at?: string
          date?: string
          id?: string
          status?: string
          storage_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_count_sessions_storage_group_id_fkey"
            columns: ["storage_group_id"]
            isOneToOne: false
            referencedRelation: "storage_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      staff: {
        Row: {
          created_at: string
          hourly_rate: number | null
          id: string
          location: string
          name: string
          role: string
        }
        Insert: {
          created_at?: string
          hourly_rate?: number | null
          id?: string
          location?: string
          name: string
          role: string
        }
        Update: {
          created_at?: string
          hourly_rate?: number | null
          id?: string
          location?: string
          name?: string
          role?: string
        }
        Relationships: []
      }
      storage_group_members: {
        Row: {
          created_at: string
          id: string
          location_id: string
          storage_group_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          location_id: string
          storage_group_id: string
        }
        Update: {
          created_at?: string
          id?: string
          location_id?: string
          storage_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "storage_group_members_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storage_group_members_storage_group_id_fkey"
            columns: ["storage_group_id"]
            isOneToOne: false
            referencedRelation: "storage_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      storage_groups: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      storage_zones: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          storage_group_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          storage_group_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          storage_group_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "storage_zones_storage_group_id_fkey"
            columns: ["storage_group_id"]
            isOneToOne: false
            referencedRelation: "storage_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_expenses: {
        Row: {
          amount: number
          created_at: string
          date: string
          description: string | null
          id: string
          supplier_id: string
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          date?: string
          description?: string | null
          id?: string
          supplier_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          date?: string
          description?: string | null
          id?: string
          supplier_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_expenses_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_packaging_rules: {
        Row: {
          base_unit: string
          confidence: number
          contains_qty: number
          created_at: string
          effective_from: string | null
          effective_to: string | null
          id: string
          is_active: boolean
          multiplier: number | null
          product_id: string | null
          purchase_unit: string
          raw_description_pattern: string
          source: string
          supplier_id: string
          updated_at: string
        }
        Insert: {
          base_unit: string
          confidence?: number
          contains_qty: number
          created_at?: string
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          is_active?: boolean
          multiplier?: number | null
          product_id?: string | null
          purchase_unit: string
          raw_description_pattern: string
          source?: string
          supplier_id: string
          updated_at?: string
        }
        Update: {
          base_unit?: string
          confidence?: number
          contains_qty?: number
          created_at?: string
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          is_active?: boolean
          multiplier?: number | null
          product_id?: string | null
          purchase_unit?: string
          raw_description_pattern?: string
          source?: string
          supplier_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_packaging_rules_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_packaging_rules_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_price_history: {
        Row: {
          created_at: string
          id: string
          invoice_date: string
          normalized_qty: number | null
          normalized_unit: string | null
          normalized_unit_cost: number | null
          product_id: string
          purchase_id: string | null
          quantity: number | null
          supplier_id: string
          supplier_product_code: string | null
          total_price: number | null
          unit: string | null
          unit_price: number
        }
        Insert: {
          created_at?: string
          id?: string
          invoice_date: string
          normalized_qty?: number | null
          normalized_unit?: string | null
          normalized_unit_cost?: number | null
          product_id: string
          purchase_id?: string | null
          quantity?: number | null
          supplier_id: string
          supplier_product_code?: string | null
          total_price?: number | null
          unit?: string | null
          unit_price: number
        }
        Update: {
          created_at?: string
          id?: string
          invoice_date?: string
          normalized_qty?: number | null
          normalized_unit?: string | null
          normalized_unit_cost?: number | null
          product_id?: string
          purchase_id?: string | null
          quantity?: number | null
          supplier_id?: string
          supplier_product_code?: string | null
          total_price?: number | null
          unit?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "supplier_price_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_product_map: {
        Row: {
          confidence_score: number | null
          created_at: string
          id: string
          inventory_product_id: string
          match_count: number | null
          supplier_id: string
          supplier_product_code: string
          supplier_product_name: string | null
          updated_at: string
        }
        Insert: {
          confidence_score?: number | null
          created_at?: string
          id?: string
          inventory_product_id: string
          match_count?: number | null
          supplier_id: string
          supplier_product_code: string
          supplier_product_name?: string | null
          updated_at?: string
        }
        Update: {
          confidence_score?: number | null
          created_at?: string
          id?: string
          inventory_product_id?: string
          match_count?: number | null
          supplier_id?: string
          supplier_product_code?: string
          supplier_product_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_product_map_inventory_product_id_fkey"
            columns: ["inventory_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_product_map_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          country: string | null
          created_at: string
          cvr: string | null
          default_category: string | null
          email: string | null
          id: string
          is_active: boolean
          name: string
          payment_terms: string | null
          phone: string | null
          stk_is_pack: boolean
          supplier_code: string | null
          updated_at: string
        }
        Insert: {
          country?: string | null
          created_at?: string
          cvr?: string | null
          default_category?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          payment_terms?: string | null
          phone?: string | null
          stk_is_pack?: boolean
          supplier_code?: string | null
          updated_at?: string
        }
        Update: {
          country?: string | null
          created_at?: string
          cvr?: string | null
          default_category?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          payment_terms?: string | null
          phone?: string | null
          stk_is_pack?: boolean
          supplier_code?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      theoretical_consumption: {
        Row: {
          calculation_source: string
          created_at: string
          date: string
          id: string
          location: string
          menu_item_id: string | null
          product_id: string
          quantity_used: number
          recipe_id: string | null
          total_cost: number | null
          unit: string
          unit_cost: number | null
        }
        Insert: {
          calculation_source?: string
          created_at?: string
          date: string
          id?: string
          location: string
          menu_item_id?: string | null
          product_id: string
          quantity_used: number
          recipe_id?: string | null
          total_cost?: number | null
          unit: string
          unit_cost?: number | null
        }
        Update: {
          calculation_source?: string
          created_at?: string
          date?: string
          id?: string
          location?: string
          menu_item_id?: string | null
          product_id?: string
          quantity_used?: number
          recipe_id?: string | null
          total_cost?: number | null
          unit?: string
          unit_cost?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "theoretical_consumption_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "theoretical_consumption_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "theoretical_consumption_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_conversions: {
        Row: {
          created_at: string
          from_unit: string
          id: string
          is_default: boolean
          multiplier: number
          notes: string | null
          product_id: string
          to_unit: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          from_unit: string
          id?: string
          is_default?: boolean
          multiplier: number
          notes?: string | null
          product_id: string
          to_unit: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          from_unit?: string
          id?: string
          is_default?: boolean
          multiplier?: number
          notes?: string | null
          product_id?: string
          to_unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_conversions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
        }
        Relationships: []
      }
      user_locations: {
        Row: {
          created_at: string
          id: string
          location: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          location: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          location?: string
          user_id?: string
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
      cleanup_old_login_history: { Args: never; Returns: undefined }
      get_monthly_sales_comparison: {
        Args: { _locations: string[] }
        Returns: Json
      }
      get_profit_data: {
        Args: {
          _locations: string[]
          _month_end: string
          _month_start: string
          _selected_date: string
          _week_end: string
          _week_start: string
          _year_start: string
        }
        Returns: Json
      }
      get_sales_breakdown: {
        Args: {
          _locations: string[]
          _month_end: string
          _month_start: string
          _selected_date: string
          _week_end: string
          _week_start: string
          _year_start: string
        }
        Returns: Json
      }
      get_sales_summary: {
        Args: {
          _2024_month_end: string
          _2024_month_start: string
          _2024_same_day: string
          _2024_week_end: string
          _2024_week_start: string
          _locations: string[]
          _ly_month_end: string
          _ly_month_start: string
          _ly_same_day: string
          _ly_week_end: string
          _ly_week_start: string
          _ly_year_end: string
          _ly_year_start: string
          _month_end: string
          _month_start: string
          _selected_date: string
          _week_end: string
          _week_start: string
          _year_start: string
        }
        Returns: Json
      }
      get_user_locations: { Args: { _user_id: string }; Returns: string[] }
      get_user_org_ids: { Args: { _user_id: string }; Returns: string[] }
      has_org_role: {
        Args: { _org_id: string; _role?: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_authenticated: { Args: never; Returns: boolean }
      merge_products: {
        Args: { _keeper_id: string; _loser_id: string }
        Returns: Json
      }
      recalculate_inventory_balances: { Args: never; Returns: Json }
      upsert_inventory_snapshot: {
        Args: {
          _counted_by: string
          _date: string
          _location_id: string
          _product_id: string
          _qty: number
          _zone: string
        }
        Returns: undefined
      }
      user_has_location_access: {
        Args: { _location: string; _user_id: string }
        Returns: boolean
      }
      user_has_location_id_access: {
        Args: { _location_id: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "manager" | "staff" | "super_admin"
      movement_type:
        | "purchase"
        | "import"
        | "transfer_in"
        | "transfer_out"
        | "adjustment"
        | "sale_usage"
        | "waste"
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
      app_role: ["admin", "manager", "staff", "super_admin"],
      movement_type: [
        "purchase",
        "import",
        "transfer_in",
        "transfer_out",
        "adjustment",
        "sale_usage",
        "waste",
      ],
    },
  },
} as const
