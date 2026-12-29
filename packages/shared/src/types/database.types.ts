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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      ambulance_facilities: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          label: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_facilities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_facilities_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulance_facility_assignments: {
        Row: {
          ambulance_id: string
          created_at: string
          facility_id: string
          id: string
          rejection_reason: string | null
          updated_at: string
          verification_status: Database["public"]["Enums"]["document_verification_status"]
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          ambulance_id: string
          created_at?: string
          facility_id: string
          id?: string
          rejection_reason?: string | null
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["document_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          ambulance_id?: string
          created_at?: string
          facility_id?: string
          id?: string
          rejection_reason?: string | null
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["document_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_facility_assignments_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_facility_assignments_facility_id_fkey"
            columns: ["facility_id"]
            isOneToOne: false
            referencedRelation: "ambulance_facilities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_facility_assignments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulance_photos: {
        Row: {
          ambulance_id: string
          created_at: string
          file_size_bytes: number
          id: string
          is_current: boolean
          mime_type: string
          rejection_reason: string | null
          review_status: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          rider_id: string
          storage_path: string
          superseded_at: string | null
          superseded_by_id: string | null
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          ambulance_id: string
          created_at?: string
          file_size_bytes: number
          id?: string
          is_current?: boolean
          mime_type: string
          rejection_reason?: string | null
          review_status?: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id: string
          storage_path: string
          superseded_at?: string | null
          superseded_by_id?: string | null
          updated_at?: string
          version: number
        }
        Update: {
          ambulance_id?: string
          created_at?: string
          file_size_bytes?: number
          id?: string
          is_current?: boolean
          mime_type?: string
          rejection_reason?: string | null
          review_status?: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string
          storage_path?: string
          superseded_at?: string | null
          superseded_by_id?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_photos_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_photos_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_photos_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_photos_superseded_by_id_fkey"
            columns: ["superseded_by_id"]
            isOneToOne: false
            referencedRelation: "ambulance_photos"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulance_requests: {
        Row: {
          cancellation_reason: string | null
          cancelled_at: string | null
          city_id: string
          created_at: string
          destination_address: string
          destination_coarse_label: string
          destination_lat: number
          destination_lng: number
          destination_location: unknown
          distance_metres: number
          expires_at: string
          id: string
          pickup_address: string
          pickup_coarse_label: string
          pickup_lat: number
          pickup_lng: number
          pickup_location: unknown
          status: Database["public"]["Enums"]["v2_request_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          city_id: string
          created_at?: string
          destination_address: string
          destination_coarse_label: string
          destination_lat: number
          destination_lng: number
          destination_location: unknown
          distance_metres: number
          expires_at: string
          id?: string
          pickup_address: string
          pickup_coarse_label: string
          pickup_lat: number
          pickup_lng: number
          pickup_location: unknown
          status?: Database["public"]["Enums"]["v2_request_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          city_id?: string
          created_at?: string
          destination_address?: string
          destination_coarse_label?: string
          destination_lat?: number
          destination_lng?: number
          destination_location?: unknown
          distance_metres?: number
          expires_at?: string
          id?: string
          pickup_address?: string
          pickup_coarse_label?: string
          pickup_lat?: number
          pickup_lng?: number
          pickup_location?: unknown
          status?: Database["public"]["Enums"]["v2_request_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ambulance_requests_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "service_cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulance_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ambulances: {
        Row: {
          category: Database["public"]["Enums"]["ambulance_category"]
          created_at: string
          id: string
          is_primary: boolean
          model: string
          registration_number: string
          rejection_reason: string | null
          review_status: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          rider_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: Database["public"]["Enums"]["ambulance_category"]
          created_at?: string
          id?: string
          is_primary?: boolean
          model: string
          registration_number: string
          rejection_reason?: string | null
          review_status?: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id: string
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["ambulance_category"]
          created_at?: string
          id?: string
          is_primary?: boolean
          model?: string
          registration_number?: string
          rejection_reason?: string | null
          review_status?: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ambulances_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ambulances_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_role: string
          after_state: Json | null
          before_state: Json | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          reason: string | null
          request_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_role: string
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          reason?: string | null
          request_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_role?: string
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          reason?: string | null
          request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      blood_donor_responses: {
        Row: {
          blood_request_id: string
          created_at: string
          donor_id: string
          id: string
          responded_at: string
          status: string
          updated_at: string
          user_id: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          blood_request_id: string
          created_at?: string
          donor_id: string
          id?: string
          responded_at?: string
          status?: string
          updated_at?: string
          user_id: string
          withdrawn_at?: string | null
        }
        Update: {
          blood_request_id?: string
          created_at?: string
          donor_id?: string
          id?: string
          responded_at?: string
          status?: string
          updated_at?: string
          user_id?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "blood_donor_responses_blood_request_id_fkey"
            columns: ["blood_request_id"]
            isOneToOne: false
            referencedRelation: "blood_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blood_donor_responses_donor_id_fkey"
            columns: ["donor_id"]
            isOneToOne: false
            referencedRelation: "blood_donors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blood_donor_responses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      blood_donors: {
        Row: {
          age: number | null
          blood_group: Database["public"]["Enums"]["blood_group"]
          city_area: string
          created_at: string
          email: string | null
          full_name: string
          id: string
          is_available: boolean
          is_verified: boolean
          last_donated_on: string | null
          notes: string | null
          phone: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          blood_group: Database["public"]["Enums"]["blood_group"]
          city_area: string
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          is_available?: boolean
          is_verified?: boolean
          last_donated_on?: string | null
          notes?: string | null
          phone: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          age?: number | null
          blood_group?: Database["public"]["Enums"]["blood_group"]
          city_area?: string
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          is_available?: boolean
          is_verified?: boolean
          last_donated_on?: string | null
          notes?: string | null
          phone?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "blood_donors_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      blood_requests: {
        Row: {
          admin_notes: string | null
          blood_group: Database["public"]["Enums"]["blood_group"]
          broadcast_sent_at: string | null
          created_at: string
          handled_by: string | null
          hospital_address: string
          hospital_name: string
          id: string
          needed_by: string | null
          notified_users_count: number
          patient_name: string
          requester_name: string
          requester_phone: string
          status: Database["public"]["Enums"]["blood_request_status"]
          units_required: number
          updated_at: string
          urgency: Database["public"]["Enums"]["blood_request_urgency"]
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          blood_group: Database["public"]["Enums"]["blood_group"]
          broadcast_sent_at?: string | null
          created_at?: string
          handled_by?: string | null
          hospital_address: string
          hospital_name: string
          id?: string
          needed_by?: string | null
          notified_users_count?: number
          patient_name: string
          requester_name: string
          requester_phone: string
          status?: Database["public"]["Enums"]["blood_request_status"]
          units_required?: number
          updated_at?: string
          urgency?: Database["public"]["Enums"]["blood_request_urgency"]
          user_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          blood_group?: Database["public"]["Enums"]["blood_group"]
          broadcast_sent_at?: string | null
          created_at?: string
          handled_by?: string | null
          hospital_address?: string
          hospital_name?: string
          id?: string
          needed_by?: string | null
          notified_users_count?: number
          patient_name?: string
          requester_name?: string
          requester_phone?: string
          status?: Database["public"]["Enums"]["blood_request_status"]
          units_required?: number
          updated_at?: string
          urgency?: Database["public"]["Enums"]["blood_request_urgency"]
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "blood_requests_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blood_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_events: {
        Row: {
          actor_id: string | null
          actor_role: string
          booking_id: string | null
          created_at: string
          event_type: string
          from_status: Database["public"]["Enums"]["booking_status"] | null
          id: string
          metadata: NonNullable<Json>
          request_from_status:
            | Database["public"]["Enums"]["v2_request_status"]
            | null
          request_id: string | null
          request_to_status:
            | Database["public"]["Enums"]["v2_request_status"]
            | null
          response_from_status:
            | Database["public"]["Enums"]["v2_response_status"]
            | null
          response_id: string | null
          response_to_status:
            | Database["public"]["Enums"]["v2_response_status"]
            | null
          to_status: Database["public"]["Enums"]["booking_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_role: string
          booking_id?: string | null
          created_at?: string
          event_type: string
          from_status?: Database["public"]["Enums"]["booking_status"] | null
          id?: string
          metadata?: NonNullable<Json>
          request_from_status?:
            | Database["public"]["Enums"]["v2_request_status"]
            | null
          request_id?: string | null
          request_to_status?:
            | Database["public"]["Enums"]["v2_request_status"]
            | null
          response_from_status?:
            | Database["public"]["Enums"]["v2_response_status"]
            | null
          response_id?: string | null
          response_to_status?:
            | Database["public"]["Enums"]["v2_response_status"]
            | null
          to_status?: Database["public"]["Enums"]["booking_status"] | null
        }
        Update: {
          actor_id?: string | null
          actor_role?: string
          booking_id?: string | null
          created_at?: string
          event_type?: string
          from_status?: Database["public"]["Enums"]["booking_status"] | null
          id?: string
          metadata?: NonNullable<Json>
          request_from_status?:
            | Database["public"]["Enums"]["v2_request_status"]
            | null
          request_id?: string | null
          request_to_status?:
            | Database["public"]["Enums"]["v2_request_status"]
            | null
          response_from_status?:
            | Database["public"]["Enums"]["v2_response_status"]
            | null
          response_id?: string | null
          response_to_status?:
            | Database["public"]["Enums"]["v2_response_status"]
            | null
          to_status?: Database["public"]["Enums"]["booking_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "booking_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_events_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "ambulance_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_events_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "driver_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_offers: {
        Row: {
          booking_id: string
          created_at: string
          distance_meters: number
          expires_at: string
          id: string
          rejection_reason: string | null
          responded_at: string | null
          rider_id: string
          status: Database["public"]["Enums"]["offer_status"]
          updated_at: string
          wave_number: number
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          created_at?: string
          distance_meters: number
          expires_at: string
          id?: string
          rejection_reason?: string | null
          responded_at?: string | null
          rider_id: string
          status?: Database["public"]["Enums"]["offer_status"]
          updated_at?: string
          wave_number?: number
        }
        Update: {
          booking_id?: string
          created_at?: string
          distance_meters?: number
          expires_at?: string
          id?: string
          rejection_reason?: string | null
          responded_at?: string | null
          rider_id?: string
          status?: Database["public"]["Enums"]["offer_status"]
          updated_at?: string
          wave_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "booking_offers_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_offers_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_schedule_blocks: {
        Row: {
          ambulance_id: string
          booking_id: string
          created_at: string
          id: string
          occupied_range: unknown
          released_at: string | null
          rider_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ambulance_id: string
          booking_id: string
          created_at?: string
          id?: string
          occupied_range: unknown
          released_at?: string | null
          rider_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ambulance_id?: string
          booking_id?: string
          created_at?: string
          id?: string
          occupied_range?: unknown
          released_at?: string | null
          rider_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_schedule_blocks_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_schedule_blocks_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: true
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_schedule_blocks_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_schedule_blocks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          accepted_at: string | null
          agreed_fare_paise: number | null
          ambulance_id: string | null
          arrived_at: string | null
          assigned_rider_id: string | null
          base_fare_paise_snapshot: number
          booking_code: string
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_by_role: string | null
          city_id: string | null
          commission_amount_paise: number
          commission_rate_bps_snapshot: number
          commission_settled: boolean
          completed_at: string | null
          created_at: string
          current_wave: number
          destination_address: string
          destination_lat: number
          destination_lng: number
          destination_location: unknown
          dispatch_mode: string
          emergency_notes: string | null
          estimated_distance_meters: number
          estimated_fare_paise: number
          expected_end_at: string | null
          fare_dispute_notes: string | null
          fare_dispute_resolved_at: string | null
          fare_dispute_resolved_by: string | null
          fare_dispute_status: Database["public"]["Enums"]["fare_dispute_status"]
          fare_mismatch: boolean
          id: string
          no_show_at: string | null
          no_show_evidence: Json | null
          no_show_recorded_by: string | null
          patient_name: string | null
          patient_phone: string | null
          payment_method: Database["public"]["Enums"]["ride_payment_method"]
          per_km_rate_paise_snapshot: number
          pickup_address: string
          pickup_landmark: string | null
          pickup_lat: number
          pickup_lng: number
          pickup_location: unknown
          request_id: string | null
          ride_payment_status:
            | Database["public"]["Enums"]["payment_status"]
            | null
          rider_reported_fare_paise: number | null
          schedule_revision: number
          scheduled_start_at: string | null
          selected_response_id: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["booking_status"]
          updated_at: string
          user_confirmed_fare_paise: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          agreed_fare_paise?: number | null
          ambulance_id?: string | null
          arrived_at?: string | null
          assigned_rider_id?: string | null
          base_fare_paise_snapshot?: number
          booking_code: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_role?: string | null
          city_id?: string | null
          commission_amount_paise?: number
          commission_rate_bps_snapshot?: number
          commission_settled?: boolean
          completed_at?: string | null
          created_at?: string
          current_wave?: number
          destination_address: string
          destination_lat: number
          destination_lng: number
          destination_location: unknown
          dispatch_mode?: string
          emergency_notes?: string | null
          estimated_distance_meters?: number
          estimated_fare_paise?: number
          expected_end_at?: string | null
          fare_dispute_notes?: string | null
          fare_dispute_resolved_at?: string | null
          fare_dispute_resolved_by?: string | null
          fare_dispute_status?: Database["public"]["Enums"]["fare_dispute_status"]
          fare_mismatch?: boolean
          id?: string
          no_show_at?: string | null
          no_show_evidence?: Json | null
          no_show_recorded_by?: string | null
          patient_name?: string | null
          patient_phone?: string | null
          payment_method?: Database["public"]["Enums"]["ride_payment_method"]
          per_km_rate_paise_snapshot?: number
          pickup_address: string
          pickup_landmark?: string | null
          pickup_lat: number
          pickup_lng: number
          pickup_location: unknown
          request_id?: string | null
          ride_payment_status?:
            | Database["public"]["Enums"]["payment_status"]
            | null
          rider_reported_fare_paise?: number | null
          schedule_revision?: number
          scheduled_start_at?: string | null
          selected_response_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          user_confirmed_fare_paise?: number | null
          user_id: string
        }
        Update: {
          accepted_at?: string | null
          agreed_fare_paise?: number | null
          ambulance_id?: string | null
          arrived_at?: string | null
          assigned_rider_id?: string | null
          base_fare_paise_snapshot?: number
          booking_code?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_role?: string | null
          city_id?: string | null
          commission_amount_paise?: number
          commission_rate_bps_snapshot?: number
          commission_settled?: boolean
          completed_at?: string | null
          created_at?: string
          current_wave?: number
          destination_address?: string
          destination_lat?: number
          destination_lng?: number
          destination_location?: unknown
          dispatch_mode?: string
          emergency_notes?: string | null
          estimated_distance_meters?: number
          estimated_fare_paise?: number
          expected_end_at?: string | null
          fare_dispute_notes?: string | null
          fare_dispute_resolved_at?: string | null
          fare_dispute_resolved_by?: string | null
          fare_dispute_status?: Database["public"]["Enums"]["fare_dispute_status"]
          fare_mismatch?: boolean
          id?: string
          no_show_at?: string | null
          no_show_evidence?: Json | null
          no_show_recorded_by?: string | null
          patient_name?: string | null
          patient_phone?: string | null
          payment_method?: Database["public"]["Enums"]["ride_payment_method"]
          per_km_rate_paise_snapshot?: number
          pickup_address?: string
          pickup_landmark?: string | null
          pickup_lat?: number
          pickup_lng?: number
          pickup_location?: unknown
          request_id?: string | null
          ride_payment_status?:
            | Database["public"]["Enums"]["payment_status"]
            | null
          rider_reported_fare_paise?: number | null
          schedule_revision?: number
          scheduled_start_at?: string | null
          selected_response_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          user_confirmed_fare_paise?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_assigned_rider_id_fkey"
            columns: ["assigned_rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "service_cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_fare_dispute_resolved_by_fkey"
            columns: ["fare_dispute_resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_no_show_recorded_by_fkey"
            columns: ["no_show_recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "ambulance_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_selected_response_id_fkey"
            columns: ["selected_response_id"]
            isOneToOne: false
            referencedRelation: "driver_responses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      camps: {
        Row: {
          city: string
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          end_time: string
          featured: boolean
          id: string
          kind: string
          name: string
          partner: string
          published: boolean
          slots_total: number
          start_time: string
          updated_at: string
          venue: string
        }
        ComputedFields: never
        Insert: {
          city: string
          created_at?: string
          created_by?: string | null
          date: string
          description?: string | null
          end_time: string
          featured?: boolean
          id?: string
          kind: string
          name: string
          partner: string
          published?: boolean
          slots_total: number
          start_time: string
          updated_at?: string
          venue: string
        }
        Update: {
          city?: string
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          end_time?: string
          featured?: boolean
          id?: string
          kind?: string
          name?: string
          partner?: string
          published?: boolean
          slots_total?: number
          start_time?: string
          updated_at?: string
          venue?: string
        }
        Relationships: [
          {
            foreignKeyName: "camps_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      complaints: {
        Row: {
          against_rider_id: string | null
          assigned_to: string | null
          booking_id: string | null
          category: string
          created_at: string
          description: string
          id: string
          reporter_user_id: string
          resolution_notes: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["complaint_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          against_rider_id?: string | null
          assigned_to?: string | null
          booking_id?: string | null
          category: string
          created_at?: string
          description: string
          id?: string
          reporter_user_id: string
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["complaint_status"]
          updated_at?: string
        }
        Update: {
          against_rider_id?: string | null
          assigned_to?: string | null
          booking_id?: string | null
          category?: string
          created_at?: string
          description?: string
          id?: string
          reporter_user_id?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["complaint_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "complaints_against_rider_id_fkey"
            columns: ["against_rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_reporter_user_id_fkey"
            columns: ["reporter_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_enquiries: {
        Row: {
          created_at: string
          email: string | null
          full_name: string
          handled_by: string | null
          id: string
          message: string
          phone: string | null
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name: string
          handled_by?: string | null
          id?: string
          message: string
          phone?: string | null
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string
          handled_by?: string | null
          id?: string
          message?: string
          phone?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_enquiries_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      csr_requests: {
        Row: {
          admin_notes: string | null
          amount_paise: number
          bank_reference: string | null
          company_name: string
          contact_person: string
          created_at: string
          email: string
          handled_by: string | null
          id: string
          message: string | null
          phone: string
          received_amount_paise: number | null
          received_on: string | null
          reference: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          amount_paise: number
          bank_reference?: string | null
          company_name: string
          contact_person: string
          created_at?: string
          email: string
          handled_by?: string | null
          id?: string
          message?: string | null
          phone: string
          received_amount_paise?: number | null
          received_on?: string | null
          reference?: string
          status?: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          amount_paise?: number
          bank_reference?: string | null
          company_name?: string
          contact_person?: string
          created_at?: string
          email?: string
          handled_by?: string | null
          id?: string
          message?: string | null
          phone?: string
          received_amount_paise?: number | null
          received_on?: string | null
          reference?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "csr_requests_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      device_tokens: {
        Row: {
          created_at: string
          device_id: string | null
          fcm_token: string
          id: string
          is_active: boolean
          last_seen_at: string
          platform: Database["public"]["Enums"]["device_platform"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id?: string | null
          fcm_token: string
          id?: string
          is_active?: boolean
          last_seen_at?: string
          platform: Database["public"]["Enums"]["device_platform"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_id?: string | null
          fcm_token?: string
          id?: string
          is_active?: boolean
          last_seen_at?: string
          platform?: Database["public"]["Enums"]["device_platform"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      donations: {
        Row: {
          amount_paise: number
          captured_at: string | null
          created_at: string
          currency: string
          donor_address: string | null
          donor_email: string | null
          donor_name: string
          donor_pan: string | null
          donor_phone: string | null
          failure_reason: string | null
          id: string
          notes: string | null
          raw_payload: NonNullable<Json>
          razorpay_order_id: string
          razorpay_payment_id: string | null
          receipt_issued_at: string | null
          receipt_number: string | null
          requires_80g: boolean
          status: Database["public"]["Enums"]["donation_status"]
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          captured_at?: string | null
          created_at?: string
          currency?: string
          donor_address?: string | null
          donor_email?: string | null
          donor_name?: string
          donor_pan?: string | null
          donor_phone?: string | null
          failure_reason?: string | null
          id?: string
          notes?: string | null
          raw_payload?: NonNullable<Json>
          razorpay_order_id: string
          razorpay_payment_id?: string | null
          receipt_issued_at?: string | null
          receipt_number?: string | null
          requires_80g?: boolean
          status?: Database["public"]["Enums"]["donation_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount_paise?: number
          captured_at?: string | null
          created_at?: string
          currency?: string
          donor_address?: string | null
          donor_email?: string | null
          donor_name?: string
          donor_pan?: string | null
          donor_phone?: string | null
          failure_reason?: string | null
          id?: string
          notes?: string | null
          raw_payload?: NonNullable<Json>
          razorpay_order_id?: string
          razorpay_payment_id?: string | null
          receipt_issued_at?: string | null
          receipt_number?: string | null
          requires_80g?: boolean
          status?: Database["public"]["Enums"]["donation_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "donations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_application_reviews: {
        Row: {
          application_id: string
          audit_log_id: string | null
          created_at: string
          decision: Database["public"]["Enums"]["rider_approval_status"]
          id: string
          item_decisions: NonNullable<Json>
          overall_reason: string | null
          review_round: number
          reviewer_id: string | null
          rider_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          audit_log_id?: string | null
          created_at?: string
          decision: Database["public"]["Enums"]["rider_approval_status"]
          id?: string
          item_decisions?: NonNullable<Json>
          overall_reason?: string | null
          review_round: number
          reviewer_id?: string | null
          rider_id: string
        }
        Update: {
          application_id?: string
          audit_log_id?: string | null
          created_at?: string
          decision?: Database["public"]["Enums"]["rider_approval_status"]
          id?: string
          item_decisions?: NonNullable<Json>
          overall_reason?: string | null
          review_round?: number
          reviewer_id?: string | null
          rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_application_reviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "rider_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_application_reviews_audit_log_id_fkey"
            columns: ["audit_log_id"]
            isOneToOne: false
            referencedRelation: "audit_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_application_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_application_reviews_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_availability_exceptions: {
        Row: {
          created_at: string
          end_at: string
          id: string
          reason: string | null
          rider_id: string
          start_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_at: string
          id?: string
          reason?: string | null
          rider_id: string
          start_at: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          end_at?: string
          id?: string
          reason?: string | null
          rider_id?: string
          start_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_availability_exceptions_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_availability_rules: {
        Row: {
          created_at: string
          end_minute: number
          id: string
          rider_id: string
          start_minute: number
          updated_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_minute: number
          id?: string
          rider_id: string
          start_minute: number
          updated_at?: string
          weekday: number
        }
        Update: {
          created_at?: string
          end_minute?: number
          id?: string
          rider_id?: string
          start_minute?: number
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "driver_availability_rules_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_portraits: {
        Row: {
          created_at: string
          file_size_bytes: number
          id: string
          is_current: boolean
          mime_type: string
          rejection_reason: string | null
          review_status: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          rider_id: string
          storage_path: string
          superseded_at: string | null
          superseded_by_id: string | null
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_size_bytes: number
          id?: string
          is_current?: boolean
          mime_type: string
          rejection_reason?: string | null
          review_status?: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id: string
          storage_path: string
          superseded_at?: string | null
          superseded_by_id?: string | null
          updated_at?: string
          version: number
        }
        Update: {
          created_at?: string
          file_size_bytes?: number
          id?: string
          is_current?: boolean
          mime_type?: string
          rejection_reason?: string | null
          review_status?: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string
          storage_path?: string
          superseded_at?: string | null
          superseded_by_id?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "driver_portraits_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_portraits_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_portraits_superseded_by_id_fkey"
            columns: ["superseded_by_id"]
            isOneToOne: false
            referencedRelation: "driver_portraits"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_responses: {
        Row: {
          ambulance_id: string
          created_at: string
          estimated_fare_paise: number | null
          id: string
          rate_paise_per_km: number | null
          recipient_id: string
          request_id: string
          responded_at: string | null
          rider_id: string
          status: Database["public"]["Enums"]["v2_response_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ambulance_id: string
          created_at?: string
          estimated_fare_paise?: number | null
          id?: string
          rate_paise_per_km?: number | null
          recipient_id: string
          request_id: string
          responded_at?: string | null
          rider_id: string
          status?: Database["public"]["Enums"]["v2_response_status"]
          updated_at?: string
        }
        Update: {
          ambulance_id?: string
          created_at?: string
          estimated_fare_paise?: number | null
          id?: string
          rate_paise_per_km?: number | null
          recipient_id?: string
          request_id?: string
          responded_at?: string | null
          rider_id?: string
          status?: Database["public"]["Enums"]["v2_response_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_responses_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_driver_responses_recipient_composite"
            columns: ["recipient_id", "request_id", "rider_id"]
            isOneToOne: false
            referencedRelation: "request_recipients"
            referencedColumns: ["id", "request_id", "rider_id"]
          },
        ]
      }
      driver_service_locations: {
        Row: {
          approval_status: Database["public"]["Enums"]["rider_approval_status"]
          city_id: string
          created_at: string
          id: string
          is_active: boolean
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          rider_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_status?: Database["public"]["Enums"]["rider_approval_status"]
          city_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id: string
          updated_at?: string
        }
        Update: {
          approval_status?: Database["public"]["Enums"]["rider_approval_status"]
          city_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_service_locations_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "service_cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_service_locations_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_service_locations_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      fare_change_requests: {
        Row: {
          booking_id: string
          created_at: string
          id: string
          previous_fare_paise: number | null
          proposed_fare_paise: number
          reason: string
          requested_by_rider_id: string
          responded_at: string | null
          responded_by_user_id: string | null
          status: Database["public"]["Enums"]["fare_change_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          created_at?: string
          id?: string
          previous_fare_paise?: number | null
          proposed_fare_paise: number
          reason: string
          requested_by_rider_id: string
          responded_at?: string | null
          responded_by_user_id?: string | null
          status?: Database["public"]["Enums"]["fare_change_status"]
          updated_at?: string
        }
        Update: {
          booking_id?: string
          created_at?: string
          id?: string
          previous_fare_paise?: number | null
          proposed_fare_paise?: number
          reason?: string
          requested_by_rider_id?: string
          responded_at?: string | null
          responded_by_user_id?: string | null
          status?: Database["public"]["Enums"]["fare_change_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fare_change_requests_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fare_change_requests_requested_by_rider_id_fkey"
            columns: ["requested_by_rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fare_change_requests_responded_by_user_id_fkey"
            columns: ["responded_by_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      idempotency_keys: {
        Row: {
          actor_id: string | null
          created_at: string
          expires_at: string
          id: string
          idempotency_key: string
          request_hash: string
          response_body: Json | null
          response_status: number | null
          scope: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          idempotency_key: string
          request_hash: string
          response_body?: Json | null
          response_status?: number | null
          scope: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          idempotency_key?: string
          request_hash?: string
          response_body?: Json | null
          response_status?: number | null
          scope?: string
        }
        Relationships: [
          {
            foreignKeyName: "idempotency_keys_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      legacy_vehicle_reviews: {
        Row: {
          application_id: string | null
          assigned_category:
            | Database["public"]["Enums"]["ambulance_category"]
            | null
          conflict_reason: string | null
          created_at: string
          id: string
          legacy_vehicle_model: string | null
          legacy_vehicle_number: string
          legacy_vehicle_type: string
          mapped_ambulance_id: string | null
          normalized_registration_number: string
          notes: string | null
          review_status: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          rider_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          application_id?: string | null
          assigned_category?:
            | Database["public"]["Enums"]["ambulance_category"]
            | null
          conflict_reason?: string | null
          created_at?: string
          id?: string
          legacy_vehicle_model?: string | null
          legacy_vehicle_number: string
          legacy_vehicle_type: string
          mapped_ambulance_id?: string | null
          normalized_registration_number: string
          notes?: string | null
          review_status?: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string | null
          updated_at?: string
        }
        Update: {
          application_id?: string | null
          assigned_category?:
            | Database["public"]["Enums"]["ambulance_category"]
            | null
          conflict_reason?: string | null
          created_at?: string
          id?: string
          legacy_vehicle_model?: string | null
          legacy_vehicle_number?: string
          legacy_vehicle_type?: string
          mapped_ambulance_id?: string | null
          normalized_registration_number?: string
          notes?: string | null
          review_status?: Database["public"]["Enums"]["rider_approval_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "legacy_vehicle_reviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "rider_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legacy_vehicle_reviews_mapped_ambulance_id_fkey"
            columns: ["mapped_ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legacy_vehicle_reviews_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legacy_vehicle_reviews_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      medical_aid_applications: {
        Row: {
          address: string
          admission_status: string
          alt_phone: string | null
          amount_requested_paise: number
          applicant_name: string
          approved_amount_paise: number | null
          bank_reference: string | null
          checklist: NonNullable<Json>
          city: string
          consent_at: string
          created_at: string
          decision: string | null
          decision_notes: string | null
          diagnosis: string
          email: string | null
          estimated_cost_paise: number
          family_members: number
          hospital_accepts_transfer: boolean
          hospital_city: string
          hospital_name: string
          id: string
          information_true: boolean
          monthly_income_paise: number
          other_support: string | null
          paid_amount_paise: number | null
          paid_on: string | null
          patient_age: number
          patient_gender: string
          patient_name: string
          phone: string
          reference: string
          relation: string
          status: string
          treating_doctor: string
          updated_at: string
          urgency: string
          user_id: string | null
          verification_consent: boolean
        }
        ComputedFields: never
        Insert: {
          address: string
          admission_status: string
          alt_phone?: string | null
          amount_requested_paise: number
          applicant_name: string
          approved_amount_paise?: number | null
          bank_reference?: string | null
          checklist?: NonNullable<Json>
          city: string
          consent_at?: string
          created_at?: string
          decision?: string | null
          decision_notes?: string | null
          diagnosis: string
          email?: string | null
          estimated_cost_paise: number
          family_members: number
          hospital_accepts_transfer: boolean
          hospital_city: string
          hospital_name: string
          id?: string
          information_true: boolean
          monthly_income_paise: number
          other_support?: string | null
          paid_amount_paise?: number | null
          paid_on?: string | null
          patient_age: number
          patient_gender: string
          patient_name: string
          phone: string
          reference: string
          relation: string
          status?: string
          treating_doctor: string
          updated_at?: string
          urgency?: string
          user_id?: string | null
          verification_consent: boolean
        }
        Update: {
          address?: string
          admission_status?: string
          alt_phone?: string | null
          amount_requested_paise?: number
          applicant_name?: string
          approved_amount_paise?: number | null
          bank_reference?: string | null
          checklist?: NonNullable<Json>
          city?: string
          consent_at?: string
          created_at?: string
          decision?: string | null
          decision_notes?: string | null
          diagnosis?: string
          email?: string | null
          estimated_cost_paise?: number
          family_members?: number
          hospital_accepts_transfer?: boolean
          hospital_city?: string
          hospital_name?: string
          id?: string
          information_true?: boolean
          monthly_income_paise?: number
          other_support?: string | null
          paid_amount_paise?: number | null
          paid_on?: string | null
          patient_age?: number
          patient_gender?: string
          patient_name?: string
          phone?: string
          reference?: string
          relation?: string
          status?: string
          treating_doctor?: string
          updated_at?: string
          urgency?: string
          user_id?: string | null
          verification_consent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "medical_aid_applications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      medical_aid_documents: {
        Row: {
          application_id: string
          created_at: string
          expires_at: string | null
          file_name: string
          id: string
          kind: string
          mime_type: string
          replacement_hash: string | null
          replaces_id: string | null
          size_bytes: number
          status: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          created_at?: string
          expires_at?: string | null
          file_name: string
          id?: string
          kind: string
          mime_type: string
          replacement_hash?: string | null
          replaces_id?: string | null
          size_bytes: number
          status?: string
          storage_path: string
        }
        Update: {
          application_id?: string
          created_at?: string
          expires_at?: string | null
          file_name?: string
          id?: string
          kind?: string
          mime_type?: string
          replacement_hash?: string | null
          replaces_id?: string | null
          size_bytes?: number
          status?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "medical_aid_documents_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "medical_aid_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medical_aid_documents_replaces_id_fkey"
            columns: ["replaces_id"]
            isOneToOne: true
            referencedRelation: "medical_aid_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      medical_aid_reference_counters: {
        Row: {
          last_number: number
          year: number
        }
        ComputedFields: never
        Insert: {
          last_number: number
          year: number
        }
        Update: {
          last_number?: number
          year?: number
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          booking_id: string | null
          channel: string
          created_at: string
          data: NonNullable<Json>
          delivered_at: string | null
          delivery_state: string
          device_results: NonNullable<Json>
          due_at: string
          fcm_error: string | null
          fcm_status: Database["public"]["Enums"]["notification_delivery_status"]
          id: string
          last_attempted_at: string | null
          next_retry_at: string | null
          read_at: string | null
          recipient_id: string | null
          reminder_offset_minutes: number
          request_id: string | null
          retry_count: number
          schedule_revision: number
          sms_error: string | null
          sms_provider_message_id: string | null
          sms_status: Database["public"]["Enums"]["sms_delivery_status"]
          title: string
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          booking_id?: string | null
          channel?: string
          created_at?: string
          data?: NonNullable<Json>
          delivered_at?: string | null
          delivery_state?: string
          device_results?: NonNullable<Json>
          due_at?: string
          fcm_error?: string | null
          fcm_status?: Database["public"]["Enums"]["notification_delivery_status"]
          id?: string
          last_attempted_at?: string | null
          next_retry_at?: string | null
          read_at?: string | null
          recipient_id?: string | null
          reminder_offset_minutes?: number
          request_id?: string | null
          retry_count?: number
          schedule_revision?: number
          sms_error?: string | null
          sms_provider_message_id?: string | null
          sms_status?: Database["public"]["Enums"]["sms_delivery_status"]
          title: string
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          booking_id?: string | null
          channel?: string
          created_at?: string
          data?: NonNullable<Json>
          delivered_at?: string | null
          delivery_state?: string
          device_results?: NonNullable<Json>
          due_at?: string
          fcm_error?: string | null
          fcm_status?: Database["public"]["Enums"]["notification_delivery_status"]
          id?: string
          last_attempted_at?: string | null
          next_retry_at?: string | null
          read_at?: string | null
          recipient_id?: string | null
          reminder_offset_minutes?: number
          request_id?: string | null
          retry_count?: number
          schedule_revision?: number
          sms_error?: string | null
          sms_provider_message_id?: string | null
          sms_status?: Database["public"]["Enums"]["sms_delivery_status"]
          title?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "request_recipients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "ambulance_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_status: Database["public"]["Enums"]["account_status"]
          avatar_url: string | null
          blood_alert_opt_in: boolean
          city: string | null
          created_at: string
          email: string | null
          emergency_contact_phone: string | null
          full_name: string
          id: string
          phone: string | null
          ride_updates_enabled: boolean
          role: Database["public"]["Enums"]["user_role"]
          status_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_status?: Database["public"]["Enums"]["account_status"]
          avatar_url?: string | null
          blood_alert_opt_in?: boolean
          city?: string | null
          created_at?: string
          email?: string | null
          emergency_contact_phone?: string | null
          full_name?: string
          id: string
          phone?: string | null
          ride_updates_enabled?: boolean
          role?: Database["public"]["Enums"]["user_role"]
          status_reason?: string | null
          updated_at?: string
        }
        Update: {
          account_status?: Database["public"]["Enums"]["account_status"]
          avatar_url?: string | null
          blood_alert_opt_in?: boolean
          city?: string | null
          created_at?: string
          email?: string | null
          emergency_contact_phone?: string | null
          full_name?: string
          id?: string
          phone?: string | null
          ride_updates_enabled?: boolean
          role?: Database["public"]["Enums"]["user_role"]
          status_reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          bucket_key: string
          request_count: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket_key: string
          request_count?: number
          window_start: string
        }
        Update: {
          bucket_key?: string
          request_count?: number
          window_start?: string
        }
        Relationships: []
      }
      request_recipients: {
        Row: {
          ambulance_id: string
          created_at: string
          id: string
          invited_at: string
          notification_id: string | null
          request_id: string
          rider_id: string
        }
        ComputedFields: never
        Insert: {
          ambulance_id: string
          created_at?: string
          id?: string
          invited_at?: string
          notification_id?: string | null
          request_id: string
          rider_id: string
        }
        Update: {
          ambulance_id?: string
          created_at?: string
          id?: string
          invited_at?: string
          notification_id?: string | null
          request_id?: string
          rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_request_recipients_notification"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_recipients_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_recipients_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "ambulance_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_recipients_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_feedback: {
        Row: {
          booking_id: string
          comment: string | null
          created_at: string
          id: string
          rating: number
          rider_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          comment?: string | null
          created_at?: string
          id?: string
          rating: number
          rider_id: string
          user_id: string
        }
        Update: {
          booking_id?: string
          comment?: string | null
          created_at?: string
          id?: string
          rating?: number
          rider_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_feedback_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: true
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_feedback_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_feedback_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_payments: {
        Row: {
          booking_id: string
          commission_amount_paise: number
          commission_rate_bps: number
          created_at: string
          currency: string
          failure_reason: string | null
          gross_amount_paise: number
          id: string
          paid_at: string | null
          raw_payload: NonNullable<Json>
          razorpay_order_id: string
          razorpay_payment_id: string | null
          rider_id: string | null
          rider_net_amount_paise: number
          status: Database["public"]["Enums"]["payment_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          commission_amount_paise: number
          commission_rate_bps: number
          created_at?: string
          currency?: string
          failure_reason?: string | null
          gross_amount_paise: number
          id?: string
          paid_at?: string | null
          raw_payload?: NonNullable<Json>
          razorpay_order_id: string
          razorpay_payment_id?: string | null
          rider_id?: string | null
          rider_net_amount_paise: number
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          booking_id?: string
          commission_amount_paise?: number
          commission_rate_bps?: number
          created_at?: string
          currency?: string
          failure_reason?: string | null
          gross_amount_paise?: number
          id?: string
          paid_at?: string | null
          raw_payload?: NonNullable<Json>
          razorpay_order_id?: string
          razorpay_payment_id?: string | null
          rider_id?: string | null
          rider_net_amount_paise?: number
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_payments_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_payments_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_payments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_applications: {
        Row: {
          ambulance_category:
            | Database["public"]["Enums"]["ambulance_category"]
            | null
          ambulance_id: string | null
          ambulance_photo_id: string | null
          city_area: string
          city_id: string | null
          created_at: string
          document_ids: NonNullable<Json>
          driving_license_number: string
          email: string | null
          emergency_contact_phone: string | null
          experience_years: number | null
          facility_ids: string[]
          full_name: string
          id: string
          is_v2: boolean
          notes: string | null
          phone: string
          portrait_asset_id: string | null
          previous_application_id: string | null
          rate_paise_per_km: number | null
          rejection_reason: string | null
          review_summary: NonNullable<Json>
          reviewed_at: string | null
          reviewed_by: string | null
          rider_id: string | null
          source: string
          status: Database["public"]["Enums"]["rider_approval_status"]
          updated_at: string
          user_id: string | null
          vehicle_model: string | null
          vehicle_number: string
          vehicle_type: string
        }
        ComputedFields: never
        Insert: {
          ambulance_category?:
            | Database["public"]["Enums"]["ambulance_category"]
            | null
          ambulance_id?: string | null
          ambulance_photo_id?: string | null
          city_area: string
          city_id?: string | null
          created_at?: string
          document_ids?: NonNullable<Json>
          driving_license_number: string
          email?: string | null
          emergency_contact_phone?: string | null
          experience_years?: number | null
          facility_ids?: string[]
          full_name: string
          id?: string
          is_v2?: boolean
          notes?: string | null
          phone: string
          portrait_asset_id?: string | null
          previous_application_id?: string | null
          rate_paise_per_km?: number | null
          rejection_reason?: string | null
          review_summary?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string | null
          source: string
          status?: Database["public"]["Enums"]["rider_approval_status"]
          updated_at?: string
          user_id?: string | null
          vehicle_model?: string | null
          vehicle_number: string
          vehicle_type: string
        }
        Update: {
          ambulance_category?:
            | Database["public"]["Enums"]["ambulance_category"]
            | null
          ambulance_id?: string | null
          ambulance_photo_id?: string | null
          city_area?: string
          city_id?: string | null
          created_at?: string
          document_ids?: NonNullable<Json>
          driving_license_number?: string
          email?: string | null
          emergency_contact_phone?: string | null
          experience_years?: number | null
          facility_ids?: string[]
          full_name?: string
          id?: string
          is_v2?: boolean
          notes?: string | null
          phone?: string
          portrait_asset_id?: string | null
          previous_application_id?: string | null
          rate_paise_per_km?: number | null
          rejection_reason?: string | null
          review_summary?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string | null
          source?: string
          status?: Database["public"]["Enums"]["rider_approval_status"]
          updated_at?: string
          user_id?: string | null
          vehicle_model?: string | null
          vehicle_number?: string
          vehicle_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "rider_applications_ambulance_id_fkey"
            columns: ["ambulance_id"]
            isOneToOne: false
            referencedRelation: "ambulances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_applications_ambulance_photo_id_fkey"
            columns: ["ambulance_photo_id"]
            isOneToOne: false
            referencedRelation: "ambulance_photos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_applications_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "service_cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_applications_portrait_asset_id_fkey"
            columns: ["portrait_asset_id"]
            isOneToOne: false
            referencedRelation: "driver_portraits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_applications_previous_application_id_fkey"
            columns: ["previous_application_id"]
            isOneToOne: false
            referencedRelation: "rider_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_applications_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_applications_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_applications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_commission_ledger: {
        Row: {
          booking_id: string | null
          commission_delta_paise: number
          commission_due_after_paise: number
          created_at: string
          created_by: string | null
          entry_type: Database["public"]["Enums"]["commission_ledger_entry_type"]
          id: string
          notes: string | null
          rider_id: string
          rider_net_earnings_delta_paise: number
          settlement_id: string | null
          unpaid_cash_rides_after: number
          unpaid_cash_rides_delta: number
        }
        ComputedFields: never
        Insert: {
          booking_id?: string | null
          commission_delta_paise: number
          commission_due_after_paise: number
          created_at?: string
          created_by?: string | null
          entry_type: Database["public"]["Enums"]["commission_ledger_entry_type"]
          id?: string
          notes?: string | null
          rider_id: string
          rider_net_earnings_delta_paise?: number
          settlement_id?: string | null
          unpaid_cash_rides_after: number
          unpaid_cash_rides_delta?: number
        }
        Update: {
          booking_id?: string | null
          commission_delta_paise?: number
          commission_due_after_paise?: number
          created_at?: string
          created_by?: string | null
          entry_type?: Database["public"]["Enums"]["commission_ledger_entry_type"]
          id?: string
          notes?: string | null
          rider_id?: string
          rider_net_earnings_delta_paise?: number
          settlement_id?: string | null
          unpaid_cash_rides_after?: number
          unpaid_cash_rides_delta?: number
        }
        Relationships: [
          {
            foreignKeyName: "rider_commission_ledger_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_commission_ledger_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_commission_ledger_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_commission_ledger_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "rider_commission_settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_commission_settlements: {
        Row: {
          amount_paise: number
          created_at: string
          currency: string
          failure_reason: string | null
          id: string
          notes: string | null
          paid_at: string | null
          raw_payload: NonNullable<Json>
          razorpay_order_id: string | null
          razorpay_payment_id: string | null
          recorded_by_admin_id: string | null
          rider_id: string
          rides_covered_count: number
          settlement_method: Database["public"]["Enums"]["commission_settlement_method"]
          status: Database["public"]["Enums"]["payment_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          created_at?: string
          currency?: string
          failure_reason?: string | null
          id?: string
          notes?: string | null
          paid_at?: string | null
          raw_payload?: NonNullable<Json>
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          recorded_by_admin_id?: string | null
          rider_id: string
          rides_covered_count?: number
          settlement_method?: Database["public"]["Enums"]["commission_settlement_method"]
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          currency?: string
          failure_reason?: string | null
          id?: string
          notes?: string | null
          paid_at?: string | null
          raw_payload?: NonNullable<Json>
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          recorded_by_admin_id?: string | null
          rider_id?: string
          rides_covered_count?: number
          settlement_method?: Database["public"]["Enums"]["commission_settlement_method"]
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rider_commission_settlements_recorded_by_admin_id_fkey"
            columns: ["recorded_by_admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_commission_settlements_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_documents: {
        Row: {
          created_at: string
          document_type: Database["public"]["Enums"]["rider_document_type"]
          file_size_bytes: number
          id: string
          mime_type: string
          rejection_reason: string | null
          rider_id: string
          storage_path: string
          updated_at: string
          verification_status: Database["public"]["Enums"]["document_verification_status"]
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_type: Database["public"]["Enums"]["rider_document_type"]
          file_size_bytes: number
          id?: string
          mime_type: string
          rejection_reason?: string | null
          rider_id: string
          storage_path: string
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["document_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          document_type?: Database["public"]["Enums"]["rider_document_type"]
          file_size_bytes?: number
          id?: string
          mime_type?: string
          rejection_reason?: string | null
          rider_id?: string
          storage_path?: string
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["document_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rider_documents_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_documents_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_locations: {
        Row: {
          accuracy_meters: number | null
          heading: number | null
          latitude: number
          location: unknown
          longitude: number
          rider_id: string
          speed_mps: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accuracy_meters?: number | null
          heading?: number | null
          latitude: number
          location: unknown
          longitude: number
          rider_id: string
          speed_mps?: number | null
          updated_at?: string
        }
        Update: {
          accuracy_meters?: number | null
          heading?: number | null
          latitude?: number
          location?: unknown
          longitude?: number
          rider_id?: string
          speed_mps?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rider_locations_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: true
            referencedRelation: "riders"
            referencedColumns: ["id"]
          },
        ]
      }
      riders: {
        Row: {
          application_id: string | null
          approval_status: Database["public"]["Enums"]["rider_approval_status"]
          approved_at: string | null
          approved_by: string | null
          approved_portrait_id: string | null
          commission_due_paise: number
          created_at: string
          driving_license_number: string | null
          emergency_contact_phone: string | null
          id: string
          is_dues_blocked: boolean
          is_online: boolean
          last_commission_settled_at: string | null
          last_online_at: string | null
          online_earnings_payable_paise: number
          rate_paise_per_km: number | null
          requests_enabled: boolean
          schedule_revision: number
          suspension_reason: string | null
          unpaid_cash_rides_count: number
          updated_at: string
          user_id: string
          vehicle_model: string | null
          vehicle_number: string | null
          vehicle_type: string | null
        }
        ComputedFields: never
        Insert: {
          application_id?: string | null
          approval_status?: Database["public"]["Enums"]["rider_approval_status"]
          approved_at?: string | null
          approved_by?: string | null
          approved_portrait_id?: string | null
          commission_due_paise?: number
          created_at?: string
          driving_license_number?: string | null
          emergency_contact_phone?: string | null
          id?: string
          is_dues_blocked?: boolean
          is_online?: boolean
          last_commission_settled_at?: string | null
          last_online_at?: string | null
          online_earnings_payable_paise?: number
          rate_paise_per_km?: number | null
          requests_enabled?: boolean
          schedule_revision?: number
          suspension_reason?: string | null
          unpaid_cash_rides_count?: number
          updated_at?: string
          user_id: string
          vehicle_model?: string | null
          vehicle_number?: string | null
          vehicle_type?: string | null
        }
        Update: {
          application_id?: string | null
          approval_status?: Database["public"]["Enums"]["rider_approval_status"]
          approved_at?: string | null
          approved_by?: string | null
          approved_portrait_id?: string | null
          commission_due_paise?: number
          created_at?: string
          driving_license_number?: string | null
          emergency_contact_phone?: string | null
          id?: string
          is_dues_blocked?: boolean
          is_online?: boolean
          last_commission_settled_at?: string | null
          last_online_at?: string | null
          online_earnings_payable_paise?: number
          rate_paise_per_km?: number | null
          requests_enabled?: boolean
          schedule_revision?: number
          suspension_reason?: string | null
          unpaid_cash_rides_count?: number
          updated_at?: string
          user_id?: string
          vehicle_model?: string | null
          vehicle_number?: string | null
          vehicle_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "riders_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "rider_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "riders_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "riders_approved_portrait_id_fkey"
            columns: ["approved_portrait_id"]
            isOneToOne: false
            referencedRelation: "driver_portraits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "riders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      service_cities: {
        Row: {
          boundary: unknown
          code: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          label: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          boundary: unknown
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          boundary?: unknown
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "service_cities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_cities_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      service_settings: {
        Row: {
          active_ride_location_interval_seconds: number
          auto_broadcast_blood_requests: boolean
          base_fare_paise: number
          calendar_horizon_days: number
          calendar_timezone: string
          city_name: string
          commission_rate_bps: number
          donation_preset_amounts_paise: number[]
          earliest_pickup_departure_minutes: number
          emergency_phone: string
          id: number
          idle_location_interval_seconds: number
          initial_matching_radius_meters: number
          intake_mode: Database["public"]["Enums"]["intake_mode"]
          location_stale_seconds: number
          max_matching_radius_meters: number
          max_offer_waves: number
          max_unpaid_cash_rides: number
          minimum_fare_paise: number
          ngo_80g_registration_number: string | null
          ngo_pan: string | null
          offer_batch_size: number
          offer_timeout_seconds: number
          per_km_rate_paise: number
          planning_speed_kmh: number
          request_expiry_seconds: number
          request_rate_limit_max: number
          request_rate_limit_window_seconds: number
          road_distance_multiplier: number
          service_center: unknown
          service_polygon: unknown
          service_radius_meters: number
          slot_grid_minutes: number
          turnaround_minutes: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active_ride_location_interval_seconds?: number
          auto_broadcast_blood_requests?: boolean
          base_fare_paise?: number
          calendar_horizon_days?: number
          calendar_timezone?: string
          city_name: string
          commission_rate_bps?: number
          donation_preset_amounts_paise?: number[]
          earliest_pickup_departure_minutes?: number
          emergency_phone: string
          id?: number
          idle_location_interval_seconds?: number
          initial_matching_radius_meters?: number
          intake_mode?: Database["public"]["Enums"]["intake_mode"]
          location_stale_seconds?: number
          max_matching_radius_meters?: number
          max_offer_waves?: number
          max_unpaid_cash_rides?: number
          minimum_fare_paise?: number
          ngo_80g_registration_number?: string | null
          ngo_pan?: string | null
          offer_batch_size?: number
          offer_timeout_seconds?: number
          per_km_rate_paise?: number
          planning_speed_kmh?: number
          request_expiry_seconds?: number
          request_rate_limit_max?: number
          request_rate_limit_window_seconds?: number
          road_distance_multiplier?: number
          service_center: unknown
          service_polygon?: unknown
          service_radius_meters?: number
          slot_grid_minutes?: number
          turnaround_minutes?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active_ride_location_interval_seconds?: number
          auto_broadcast_blood_requests?: boolean
          base_fare_paise?: number
          calendar_horizon_days?: number
          calendar_timezone?: string
          city_name?: string
          commission_rate_bps?: number
          donation_preset_amounts_paise?: number[]
          earliest_pickup_departure_minutes?: number
          emergency_phone?: string
          id?: number
          idle_location_interval_seconds?: number
          initial_matching_radius_meters?: number
          intake_mode?: Database["public"]["Enums"]["intake_mode"]
          location_stale_seconds?: number
          max_matching_radius_meters?: number
          max_offer_waves?: number
          max_unpaid_cash_rides?: number
          minimum_fare_paise?: number
          ngo_80g_registration_number?: string | null
          ngo_pan?: string | null
          offer_batch_size?: number
          offer_timeout_seconds?: number
          per_km_rate_paise?: number
          planning_speed_kmh?: number
          request_expiry_seconds?: number
          request_rate_limit_max?: number
          request_rate_limit_window_seconds?: number
          road_distance_multiplier?: number
          service_center?: unknown
          service_polygon?: unknown
          service_radius_meters?: number
          slot_grid_minutes?: number
          turnaround_minutes?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "service_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      volunteer_applications: {
        Row: {
          admin_notes: string | null
          availability: string
          certificate_no: string | null
          certificate_sent_at: string | null
          city: string
          consent: boolean
          consent_at: string
          created_at: string
          date_of_birth: string
          email: string
          full_name: string
          id: string
          interests: string[]
          motivation: string
          occupation: string | null
          phone: string
          reference: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          availability: string
          certificate_no?: string | null
          certificate_sent_at?: string | null
          city: string
          consent: boolean
          consent_at?: string
          created_at?: string
          date_of_birth: string
          email: string
          full_name: string
          id?: string
          interests: string[]
          motivation: string
          occupation?: string | null
          phone: string
          reference?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          availability?: string
          certificate_no?: string | null
          certificate_sent_at?: string | null
          city?: string
          consent?: boolean
          consent_at?: string
          created_at?: string
          date_of_birth?: string
          email?: string
          full_name?: string
          id?: string
          interests?: string[]
          motivation?: string
          occupation?: string | null
          phone?: string
          reference?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "volunteer_applications_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "volunteer_applications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          created_at: string
          error_message: string | null
          event_id: string
          event_type: string
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          provider: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          event_id: string
          event_type: string
          id?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          provider: string
          status?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          event_id?: string
          event_type?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider?: string
          status?: string
        }
        Relationships: []
      }
    }
    Views: {
      public_service_settings: {
        Row: {
          active_ride_location_interval_seconds: number | null
          base_fare_paise: number | null
          city_name: string | null
          donation_preset_amounts_paise: number[] | null
          emergency_phone: string | null
          idle_location_interval_seconds: number | null
          intake_mode: Database["public"]["Enums"]["intake_mode"] | null
          minimum_fare_paise: number | null
          ngo_80g_registration_number: string | null
          per_km_rate_paise: number | null
          road_distance_multiplier: number | null
        }
        ComputedFields: never
        Insert: {
          active_ride_location_interval_seconds?: number | null
          base_fare_paise?: number | null
          city_name?: string | null
          donation_preset_amounts_paise?: number[] | null
          emergency_phone?: string | null
          idle_location_interval_seconds?: number | null
          intake_mode?: Database["public"]["Enums"]["intake_mode"] | null
          minimum_fare_paise?: number | null
          ngo_80g_registration_number?: string | null
          per_km_rate_paise?: number | null
          road_distance_multiplier?: number | null
        }
        Update: {
          active_ride_location_interval_seconds?: number | null
          base_fare_paise?: number | null
          city_name?: string | null
          donation_preset_amounts_paise?: number[] | null
          emergency_phone?: string | null
          idle_location_interval_seconds?: number | null
          intake_mode?: Database["public"]["Enums"]["intake_mode"] | null
          minimum_fare_paise?: number | null
          ngo_80g_registration_number?: string | null
          per_km_rate_paise?: number | null
          road_distance_multiplier?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_booking_offer: { Args: { p_offer_id: string }; Returns: Json }
      accept_request: {
        Args: {
          p_expected_rate_paise_per_km: number
          p_idempotency_key?: string
          p_recipient_id: string
        }
        Returns: Json
      }
      admin_assign_or_reassign_rider: {
        Args: { p_booking_id: string; p_reason: string; p_rider_id: string }
        Returns: Json
      }
      admin_create_camp: {
        Args: { p_data: Json }
        Returns: {
          city: string
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          end_time: string
          featured: boolean
          id: string
          kind: string
          name: string
          partner: string
          published: boolean
          slots_total: number
          start_time: string
          updated_at: string
          venue: string
        }
        SetofOptions: {
          from: "*"
          to: "camps"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_delete_camp: {
        Args: { p_id: string }
        Returns: {
          city: string
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          end_time: string
          featured: boolean
          id: string
          kind: string
          name: string
          partner: string
          published: boolean
          slots_total: number
          start_time: string
          updated_at: string
          venue: string
        }
        SetofOptions: {
          from: "*"
          to: "camps"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_get_dashboard_stats: {
        Args: { p_from_date?: string; p_to_date?: string }
        Returns: Json
      }
      admin_get_v2_funnel_metrics: {
        Args: { p_city_id?: string; p_from_date?: string; p_to_date?: string }
        Returns: Json
      }
      admin_list_bookings: {
        Args: {
          p_city_id?: string
          p_date?: string
          p_fare_dispute_status?: Database["public"]["Enums"]["fare_dispute_status"]
          p_from_date?: string
          p_only_fare_mismatch?: boolean
          p_page?: number
          p_page_size?: number
          p_payment_method?: Database["public"]["Enums"]["ride_payment_method"]
          p_rider_id?: string
          p_search?: string
          p_sort_by?: string
          p_sort_dir?: string
          p_status?: Database["public"]["Enums"]["booking_status"]
          p_to_date?: string
        }
        Returns: Json
      }
      admin_list_financial_records: {
        Args: {
          p_from_date?: string
          p_page?: number
          p_page_size?: number
          p_record_type: string
          p_requires_80g?: boolean
          p_rider_id?: string
          p_sort_dir?: string
          p_status?: string
          p_to_date?: string
        }
        Returns: Json
      }
      admin_list_operations_queue: {
        Args: {
          p_blood_group?: Database["public"]["Enums"]["blood_group"]
          p_from_date?: string
          p_page?: number
          p_page_size?: number
          p_queue_type: string
          p_sort_dir?: string
          p_status?: string
          p_to_date?: string
        }
        Returns: Json
      }
      admin_list_requests: {
        Args: {
          p_city_id?: string
          p_date?: string
          p_page?: number
          p_page_size?: number
          p_status?: string
        }
        Returns: Json
      }
      admin_list_riders: {
        Args: {
          p_approval_status?: Database["public"]["Enums"]["rider_approval_status"]
          p_city_id?: string
          p_is_dues_blocked?: boolean
          p_is_online?: boolean
          p_page?: number
          p_page_size?: number
          p_requests_enabled?: boolean
          p_search?: string
          p_sort_by?: string
          p_sort_dir?: string
        }
        Returns: Json
      }
      admin_manage_facility: {
        Args: {
          p_code?: string
          p_facility_id?: string
          p_idempotency_key?: string
          p_is_active?: boolean
          p_label?: string
        }
        Returns: Json
      }
      admin_manage_service_city: {
        Args: {
          p_boundary_geojson?: Json
          p_city_id?: string
          p_code?: string
          p_idempotency_key?: string
          p_is_active?: boolean
          p_label?: string
        }
        Returns: Json
      }
      admin_moderate_display_asset: {
        Args: {
          p_asset_id: string
          p_asset_type: string
          p_reason?: string
          p_status: Database["public"]["Enums"]["rider_approval_status"]
        }
        Returns: Json
      }
      admin_record_csr_payment: {
        Args: {
          p_bank_reference: string
          p_id: string
          p_received_amount_paise: number
          p_received_on: string
        }
        Returns: {
          admin_notes: string | null
          amount_paise: number
          bank_reference: string | null
          company_name: string
          contact_person: string
          created_at: string
          email: string
          handled_by: string | null
          id: string
          message: string | null
          phone: string
          received_amount_paise: number | null
          received_on: string | null
          reference: string
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "csr_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_record_no_show: {
        Args: {
          p_booking_id: string
          p_evidence: Json
          p_idempotency_key?: string
        }
        Returns: Json
      }
      admin_record_rider_commission_settlement: {
        Args: { p_amount_paise: number; p_notes: string; p_rider_id: string }
        Returns: Json
      }
      admin_resolve_fare_dispute: {
        Args: {
          p_booking_id: string
          p_notes: string
          p_status: Database["public"]["Enums"]["fare_dispute_status"]
        }
        Returns: Json
      }
      admin_review_driver: {
        Args: { p_application_id: string; p_decisions: Json; p_reason?: string }
        Returns: Json
      }
      admin_review_medical_aid: {
        Args: { p_action: string; p_data?: Json; p_id: string }
        Returns: Json
      }
      admin_review_rider_application: {
        Args: {
          p_application_id: string
          p_decision: Database["public"]["Enums"]["rider_approval_status"]
          p_linked_user_id?: string
          p_reason?: string
        }
        Returns: Json
      }
      admin_review_volunteer_application: {
        Args: { p_id: string; p_notes?: string; p_status: string }
        Returns: {
          admin_notes: string | null
          availability: string
          certificate_no: string | null
          certificate_sent_at: string | null
          city: string
          consent: boolean
          consent_at: string
          created_at: string
          date_of_birth: string
          email: string
          full_name: string
          id: string
          interests: string[]
          motivation: string
          occupation: string | null
          phone: string
          reference: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "volunteer_applications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_search_blood_donors: {
        Args: {
          p_blood_group?: Database["public"]["Enums"]["blood_group"]
          p_city_area?: string
          p_only_available?: boolean
          p_only_eligible_cooldown?: boolean
          p_only_verified?: boolean
          p_page?: number
          p_page_size?: number
        }
        Returns: Json
      }
      admin_set_camp_publication: {
        Args: { p_id: string; p_published: boolean }
        Returns: {
          city: string
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          end_time: string
          featured: boolean
          id: string
          kind: string
          name: string
          partner: string
          published: boolean
          slots_total: number
          start_time: string
          updated_at: string
          venue: string
        }
        SetofOptions: {
          from: "*"
          to: "camps"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_set_featured_camp: {
        Args: { p_id: string }
        Returns: {
          city: string
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          end_time: string
          featured: boolean
          id: string
          kind: string
          name: string
          partner: string
          published: boolean
          slots_total: number
          start_time: string
          updated_at: string
          venue: string
        }
        SetofOptions: {
          from: "*"
          to: "camps"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_set_rider_status: {
        Args: {
          p_approval_status: Database["public"]["Enums"]["rider_approval_status"]
          p_reason?: string
          p_rider_id: string
        }
        Returns: Json
      }
      admin_update_account_status: {
        Args: {
          p_reason?: string
          p_status: Database["public"]["Enums"]["account_status"]
          p_target_user_id: string
        }
        Returns: Json
      }
      admin_update_blood_donor: {
        Args: {
          p_donor_id: string
          p_is_available?: boolean
          p_is_verified?: boolean
          p_last_donated_on?: string
          p_notes?: string
        }
        Returns: Json
      }
      admin_update_blood_request: {
        Args: {
          p_admin_notes?: string
          p_request_id: string
          p_status: Database["public"]["Enums"]["blood_request_status"]
        }
        Returns: Json
      }
      admin_update_camp: {
        Args: { p_data: Json; p_id: string }
        Returns: {
          city: string
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          end_time: string
          featured: boolean
          id: string
          kind: string
          name: string
          partner: string
          published: boolean
          slots_total: number
          start_time: string
          updated_at: string
          venue: string
        }
        SetofOptions: {
          from: "*"
          to: "camps"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_update_complaint: {
        Args: {
          p_assigned_to?: string
          p_complaint_id: string
          p_resolution_notes?: string
          p_status: Database["public"]["Enums"]["complaint_status"]
        }
        Returns: Json
      }
      admin_update_contact_enquiry: {
        Args: { p_enquiry_id: string; p_status: string }
        Returns: Json
      }
      admin_update_csr_request: {
        Args: { p_id: string; p_notes?: string; p_status: string }
        Returns: {
          admin_notes: string | null
          amount_paise: number
          bank_reference: string | null
          company_name: string
          contact_person: string
          created_at: string
          email: string
          handled_by: string | null
          id: string
          message: string | null
          phone: string
          received_amount_paise: number | null
          received_on: string | null
          reference: string
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "csr_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_update_service_settings: {
        Args: { p_payload: Json }
        Returns: Json
      }
      admin_update_volunteer_notes: {
        Args: { p_id: string; p_notes: string }
        Returns: {
          admin_notes: string | null
          availability: string
          certificate_no: string | null
          certificate_sent_at: string | null
          city: string
          consent: boolean
          consent_at: string
          created_at: string
          date_of_birth: string
          email: string
          full_name: string
          id: string
          interests: string[]
          motivation: string
          occupation: string | null
          phone: string
          reference: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "volunteer_applications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_verify_rider_document: {
        Args: {
          p_document_id: string
          p_reason?: string
          p_status: Database["public"]["Enums"]["document_verification_status"]
        }
        Returns: Json
      }
      assert_legacy_intake_enabled: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      assert_legacy_offer_response_enabled: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      assert_v2_intake_enabled: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      auth_can_view_rider_location: {
        Args: { target_rider_id: string }
        Returns: boolean
      }
      auth_current_rider_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      auth_is_active_user: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      auth_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      auth_is_approved_rider: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      backend_health_check: { Args: Record<PropertyKey, never>; Returns: Json }
      backend_security_audit_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      block_driver_availability: {
        Args: {
          p_end_at: string
          p_reason?: string
          p_revision: number
          p_start_at: string
        }
        Returns: Json
      }
      cancel_ambulance_request: {
        Args: {
          p_idempotency_key?: string
          p_reason?: string
          p_request_id: string
        }
        Returns: Json
      }
      cancel_booking: {
        Args: {
          p_booking_id: string
          p_idempotency_key?: string
          p_reason?: string
        }
        Returns: Json
      }
      check_and_increment_rate_limit: {
        Args: {
          p_bucket_key: string
          p_max_requests: number
          p_window_seconds: number
        }
        Returns: Json
      }
      claim_blood_request_broadcast: {
        Args: { p_force_rebroadcast?: boolean; p_request_id: string }
        Returns: Json
      }
      claim_due_notification_intents: {
        Args: {
          p_batch_size?: number
          p_notification_ids?: string[]
          p_request_id?: string
        }
        Returns: Json
      }
      cleanup_expired_backend_state: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      confirm_selected_booking: {
        Args: {
          p_idempotency_key?: string
          p_payment_method?: Database["public"]["Enums"]["ride_payment_method"]
          p_request_id: string
          p_response_id: string
          p_start_at: string
        }
        Returns: Json
      }
      create_ambulance_request: {
        Args: {
          p_destination_address: string
          p_destination_lat: number
          p_destination_lng: number
          p_idempotency_key?: string
          p_pickup_address: string
          p_pickup_lat: number
          p_pickup_lng: number
        }
        Returns: Json
      }
      create_booking_and_dispatch_wave: {
        Args: {
          p_destination_address: string
          p_destination_lat: number
          p_destination_lng: number
          p_emergency_notes?: string
          p_patient_name?: string
          p_patient_phone?: string
          p_payment_method?: Database["public"]["Enums"]["ride_payment_method"]
          p_pickup_address: string
          p_pickup_landmark?: string
          p_pickup_lat: number
          p_pickup_lng: number
        }
        Returns: Json
      }
      create_csr_request: { Args: { p_data: Json }; Returns: Json }
      create_medical_aid_application: {
        Args: { p_documents: Json; p_form: Json; p_user_id: string }
        Returns: Json
      }
      create_volunteer_application: {
        Args: { p_data: Json; p_user_id?: string }
        Returns: Json
      }
      deactivate_device_token: { Args: { p_fcm_token: string }; Returns: Json }
      dispatch_due_booking_notifications_cron: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      dispatch_next_booking_wave: {
        Args: { p_booking_id: string }
        Returns: Json
      }
      enqueue_legacy_vehicles_for_review: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      ensure_pending_rider_identity: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      estimate_ambulance_fare: {
        Args: {
          p_destination_lat: number
          p_destination_lng: number
          p_pickup_lat: number
          p_pickup_lng: number
        }
        Returns: Json
      }
      expire_ambulance_requests: {
        Args: { p_batch_size?: number }
        Returns: Json
      }
      expire_single_ambulance_request: {
        Args: { p_request_id: string }
        Returns: boolean
      }
      finalize_notification_intent_delivery: {
        Args: {
          p_delivery_state: string
          p_device_results?: Json
          p_fcm_error?: string
          p_fcm_status: Database["public"]["Enums"]["notification_delivery_status"]
          p_invalid_tokens?: string[]
          p_next_retry_at?: string
          p_notification_id: string
          p_retry_count?: number
        }
        Returns: Json
      }
      get_active_ride_tracking: {
        Args: { p_booking_id: string }
        Returns: Json
      }
      get_ambulance_profile: { Args: { p_response_id: string }; Returns: Json }
      get_available_slots: {
        Args: {
          p_booking_id?: string
          p_from_date?: string
          p_response_id: string
          p_to_date?: string
        }
        Returns: Json
      }
      get_blood_request_responses: {
        Args: { p_request_id: string }
        Returns: {
          donor_name: string
          responded_at: string
          response_id: string
        }[]
      }
      get_donation_receipt: {
        Args: { p_donation_id: string; p_razorpay_order_id: string }
        Returns: Json
      }
      get_driver_calendar: {
        Args: { p_from: string; p_rider_id?: string; p_to: string }
        Returns: Json
      }
      get_driver_v2_eligibility: {
        Args: { p_rider_id?: string }
        Returns: Json
      }
      get_live_location: { Args: { p_booking_id: string }; Returns: Json }
      get_my_bookings: {
        Args: { p_page?: number; p_page_size?: number; p_status?: string }
        Returns: Json
      }
      get_my_requests: {
        Args: {
          p_page?: number
          p_page_size?: number
          p_status?: Database["public"]["Enums"]["v2_request_status"]
        }
        Returns: Json
      }
      get_my_ride_history: {
        Args: {
          p_mode?: string
          p_page?: number
          p_page_size?: number
          p_status?: Database["public"]["Enums"]["booking_status"]
        }
        Returns: Json
      }
      get_my_session_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_request_responses: {
        Args: {
          p_category?: Database["public"]["Enums"]["ambulance_category"]
          p_request_id: string
          p_sort?: string
        }
        Returns: Json
      }
      get_rider_eligibility_status: {
        Args: { p_rider_id?: string }
        Returns: Json
      }
      is_driver_v2_profile_eligible: {
        Args: { p_require_requests_enabled?: boolean; p_rider_id: string }
        Returns: boolean
      }
      is_driver_v2_slot_eligible: {
        Args: {
          p_distance_metres: number
          p_reference_time?: string
          p_rider_id: string
        }
        Returns: boolean
      }
      is_point_in_service_area: {
        Args: { p_lat: number; p_lng: number }
        Returns: boolean
      }
      is_rider_dispatch_eligible: {
        Args: { p_rider_id: string }
        Returns: boolean
      }
      list_facilities: {
        Args: { p_page?: number; p_page_size?: number }
        Returns: Json
      }
      list_incoming_requests: {
        Args: {
          p_page?: number
          p_page_size?: number
          p_status?: Database["public"]["Enums"]["v2_response_status"]
        }
        Returns: Json
      }
      list_service_cities: {
        Args: { p_page?: number; p_page_size?: number }
        Returns: Json
      }
      mark_notifications_read: {
        Args: { p_notification_ids?: string[] }
        Returns: Json
      }
      preview_driver_available_slots: {
        Args: {
          p_distance_metres: number
          p_exclude_booking_id?: string
          p_from_date?: string
          p_reference_time?: string
          p_rider_id?: string
          p_to_date?: string
        }
        Returns: Json
      }
      process_expired_booking_offers: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      register_ambulance: {
        Args: {
          p_ambulance_id?: string
          p_category: Database["public"]["Enums"]["ambulance_category"]
          p_facility_ids?: string[]
          p_idempotency_key?: string
          p_is_primary?: boolean
          p_model: string
          p_registration_number: string
        }
        Returns: Json
      }
      register_ambulance_photo_upload: {
        Args: {
          p_ambulance_id: string
          p_file_size_bytes: number
          p_mime_type: string
          p_storage_path: string
        }
        Returns: Json
      }
      register_device_token: {
        Args: {
          p_device_id?: string
          p_fcm_token: string
          p_platform: Database["public"]["Enums"]["device_platform"]
        }
        Returns: Json
      }
      register_driver_portrait_upload: {
        Args: {
          p_file_size_bytes: number
          p_mime_type: string
          p_storage_path: string
        }
        Returns: Json
      }
      register_rider_document: {
        Args: {
          p_document_type: Database["public"]["Enums"]["rider_document_type"]
          p_file_size_bytes: number
          p_mime_type: string
          p_storage_path: string
        }
        Returns: Json
      }
      reject_booking_offer: {
        Args: { p_offer_id: string; p_reason?: string }
        Returns: Json
      }
      reject_request: {
        Args: {
          p_idempotency_key?: string
          p_reason?: string
          p_recipient_id: string
        }
        Returns: Json
      }
      replace_medical_aid_document: {
        Args: {
          p_file: Json
          p_phone: string
          p_reference: string
          p_token: string
        }
        Returns: undefined
      }
      request_fare_change: {
        Args: {
          p_booking_id: string
          p_proposed_fare_paise: number
          p_reason: string
        }
        Returns: Json
      }
      reschedule_booking: {
        Args: {
          p_booking_id: string
          p_idempotency_key?: string
          p_revision: number
          p_start_at: string
        }
        Returns: Json
      }
      resolve_blood_request_alert_recipients: {
        Args: {
          p_include_general_app_users?: boolean
          p_limit?: number
          p_request_id: string
        }
        Returns: Json
      }
      resolve_service_city: {
        Args: { p_pickup_lat: number; p_pickup_lng: number }
        Returns: Json
      }
      respond_fare_change: {
        Args: {
          p_decision: Database["public"]["Enums"]["fare_change_status"]
          p_request_id: string
        }
        Returns: Json
      }
      respond_to_blood_request: {
        Args: { p_request_id: string }
        Returns: Json
      }
      set_driver_schedule: {
        Args: { p_revision: number; p_weekly_windows: Json }
        Returns: Json
      }
      set_request_availability: { Args: { p_enabled: boolean }; Returns: Json }
      set_rider_online_status: { Args: { p_is_online: boolean }; Returns: Json }
      settle_commission_payment_capture: {
        Args: {
          p_amount_paise: number
          p_raw_payload?: Json
          p_razorpay_order_id: string
          p_razorpay_payment_id: string
        }
        Returns: Json
      }
      settle_commission_payment_failure: {
        Args: {
          p_failure_reason?: string
          p_raw_payload?: Json
          p_razorpay_order_id: string
          p_razorpay_payment_id?: string
        }
        Returns: Json
      }
      settle_donation_capture: {
        Args: {
          p_amount_paise: number
          p_raw_payload?: Json
          p_razorpay_order_id: string
          p_razorpay_payment_id: string
        }
        Returns: Json
      }
      settle_donation_failure: {
        Args: {
          p_failure_reason?: string
          p_raw_payload?: Json
          p_razorpay_order_id: string
          p_razorpay_payment_id?: string
        }
        Returns: Json
      }
      settle_ride_payment_capture: {
        Args: {
          p_amount_paise: number
          p_raw_payload?: Json
          p_razorpay_order_id: string
          p_razorpay_payment_id: string
        }
        Returns: Json
      }
      settle_ride_payment_failure: {
        Args: {
          p_failure_reason?: string
          p_raw_payload?: Json
          p_razorpay_order_id: string
          p_razorpay_payment_id?: string
        }
        Returns: Json
      }
      start_pickup: {
        Args: { p_booking_id: string; p_idempotency_key?: string }
        Returns: Json
      }
      submit_complaint: {
        Args: {
          p_booking_id?: string
          p_category?: string
          p_description?: string
        }
        Returns: Json
      }
      submit_driver_application: {
        Args: {
          p_ambulance_id: string
          p_ambulance_photo_id: string
          p_city_id: string
          p_document_ids: Json
          p_facility_ids?: string[]
          p_idempotency_key?: string
          p_portrait_asset_id: string
          p_profile: Json
          p_rate_paise_per_km: number
        }
        Returns: Json
      }
      submit_ride_feedback: {
        Args: { p_booking_id: string; p_comment?: string; p_rating: number }
        Returns: Json
      }
      submit_rider_application: {
        Args: {
          p_city_area?: string
          p_driving_license_number?: string
          p_email?: string
          p_emergency_contact_phone?: string
          p_experience_years?: number
          p_full_name: string
          p_notes?: string
          p_phone: string
          p_vehicle_model?: string
          p_vehicle_number?: string
          p_vehicle_type?: string
        }
        Returns: Json
      }
      submit_user_fare_confirmation: {
        Args: { p_booking_id: string; p_confirmed_fare_paise: number }
        Returns: Json
      }
      transition_ride_status: {
        Args: {
          p_booking_id: string
          p_next_status: Database["public"]["Enums"]["booking_status"]
          p_rider_reported_fare_paise?: number
        }
        Returns: Json
      }
      unblock_driver_availability: {
        Args: { p_exception_id: string; p_revision: number }
        Returns: Json
      }
      update_driver_rate: {
        Args: { p_idempotency_key?: string; p_rate_paise_per_km: number }
        Returns: Json
      }
      update_driver_service_city: {
        Args: { p_city_id: string; p_idempotency_key?: string }
        Returns: Json
      }
      update_my_profile: {
        Args: {
          p_city: string
          p_emergency_contact_phone: string
          p_ride_updates_enabled: boolean
        }
        Returns: Json
      }
      update_my_rider_profile: {
        Args: {
          p_driving_license_number?: string
          p_emergency_contact_phone?: string
          p_vehicle_model?: string
          p_vehicle_number?: string
          p_vehicle_type?: string
        }
        Returns: Json
      }
      upsert_rider_location: {
        Args: {
          p_accuracy_meters?: number
          p_heading?: number
          p_lat: number
          p_lng: number
          p_speed_mps?: number
        }
        Returns: Json
      }
      withdraw_blood_donor_response: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      withdraw_response: {
        Args: {
          p_idempotency_key?: string
          p_reason?: string
          p_response_id: string
        }
        Returns: Json
      }
      write_audit_log: {
        Args: {
          p_action: string
          p_actor_id: string
          p_actor_role: string
          p_after_state?: Json
          p_before_state?: Json
          p_entity_id?: string
          p_entity_type: string
          p_reason?: string
          p_request_id?: string
        }
        Returns: string
      }
      write_camp: {
        Args: { p_action: string; p_data: Json; p_id: string }
        Returns: {
          city: string
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          end_time: string
          featured: boolean
          id: string
          kind: string
          name: string
          partner: string
          published: boolean
          slots_total: number
          start_time: string
          updated_at: string
          venue: string
        }
        SetofOptions: {
          from: "*"
          to: "camps"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      account_status: "active" | "suspended" | "deactivated"
      ambulance_category: "basic" | "medium" | "advanced"
      blood_group: "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-"
      blood_request_status:
        | "open"
        | "in_progress"
        | "fulfilled"
        | "cancelled"
        | "expired"
      blood_request_urgency: "normal" | "urgent" | "critical"
      booking_status:
        | "requested"
        | "offering"
        | "accepted"
        | "arrived_at_pickup"
        | "in_progress"
        | "completed"
        | "no_rider_available"
        | "cancelled_by_user"
        | "cancelled_by_rider"
        | "cancelled_by_admin"
        | "expired"
        | "confirmed"
        | "driver_en_route"
        | "cancelled"
        | "no_show"
      commission_ledger_entry_type:
        | "cash_ride_commission"
        | "online_ride_commission"
        | "settlement_payment"
        | "admin_adjustment"
      commission_settlement_method: "razorpay_online" | "admin_manual"
      complaint_status: "open" | "in_review" | "resolved" | "dismissed"
      device_platform: "android" | "ios" | "web"
      document_verification_status: "pending" | "verified" | "rejected"
      donation_status:
        | "created"
        | "authorized"
        | "captured"
        | "failed"
        | "refunded"
      fare_change_status: "pending" | "approved" | "rejected" | "expired"
      fare_dispute_status: "none" | "flagged" | "under_review" | "resolved"
      intake_mode: "legacy" | "paused" | "v2"
      notification_delivery_status:
        | "pending"
        | "sent"
        | "partial"
        | "failed"
        | "skipped"
      offer_status:
        | "pending"
        | "accepted"
        | "rejected"
        | "expired"
        | "superseded"
      payment_status:
        | "created"
        | "authorized"
        | "captured"
        | "failed"
        | "refunded"
      ride_payment_method: "cash" | "online"
      rider_approval_status: "pending" | "approved" | "rejected" | "suspended"
      rider_document_type:
        | "driving_license"
        | "aadhaar_or_id"
        | "vehicle_rc"
        | "vehicle_insurance"
        | "ambulance_permit"
        | "profile_photo"
      sms_delivery_status:
        | "not_applicable"
        | "pending"
        | "sent"
        | "failed"
        | "skipped"
      user_role: "user" | "admin"
      v2_request_status:
        | "created"
        | "broadcasting"
        | "collecting"
        | "no_drivers_available"
        | "confirmed"
        | "expired"
        | "cancelled"
      v2_response_status:
        | "pending"
        | "accepted"
        | "rejected"
        | "withdrawn"
        | "selected"
        | "not_selected"
        | "expired"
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
      account_status: ["active", "suspended", "deactivated"],
      ambulance_category: ["basic", "medium", "advanced"],
      blood_group: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
      blood_request_status: [
        "open",
        "in_progress",
        "fulfilled",
        "cancelled",
        "expired",
      ],
      blood_request_urgency: ["normal", "urgent", "critical"],
      booking_status: [
        "requested",
        "offering",
        "accepted",
        "arrived_at_pickup",
        "in_progress",
        "completed",
        "no_rider_available",
        "cancelled_by_user",
        "cancelled_by_rider",
        "cancelled_by_admin",
        "expired",
        "confirmed",
        "driver_en_route",
        "cancelled",
        "no_show",
      ],
      commission_ledger_entry_type: [
        "cash_ride_commission",
        "online_ride_commission",
        "settlement_payment",
        "admin_adjustment",
      ],
      commission_settlement_method: ["razorpay_online", "admin_manual"],
      complaint_status: ["open", "in_review", "resolved", "dismissed"],
      device_platform: ["android", "ios", "web"],
      document_verification_status: ["pending", "verified", "rejected"],
      donation_status: [
        "created",
        "authorized",
        "captured",
        "failed",
        "refunded",
      ],
      fare_change_status: ["pending", "approved", "rejected", "expired"],
      fare_dispute_status: ["none", "flagged", "under_review", "resolved"],
      intake_mode: ["legacy", "paused", "v2"],
      notification_delivery_status: [
        "pending",
        "sent",
        "partial",
        "failed",
        "skipped",
      ],
      offer_status: [
        "pending",
        "accepted",
        "rejected",
        "expired",
        "superseded",
      ],
      payment_status: [
        "created",
        "authorized",
        "captured",
        "failed",
        "refunded",
      ],
      ride_payment_method: ["cash", "online"],
      rider_approval_status: ["pending", "approved", "rejected", "suspended"],
      rider_document_type: [
        "driving_license",
        "aadhaar_or_id",
        "vehicle_rc",
        "vehicle_insurance",
        "ambulance_permit",
        "profile_photo",
      ],
      sms_delivery_status: [
        "not_applicable",
        "pending",
        "sent",
        "failed",
        "skipped",
      ],
      user_role: ["user", "admin"],
      v2_request_status: [
        "created",
        "broadcasting",
        "collecting",
        "no_drivers_available",
        "confirmed",
        "expired",
        "cancelled",
      ],
      v2_response_status: [
        "pending",
        "accepted",
        "rejected",
        "withdrawn",
        "selected",
        "not_selected",
        "expired",
      ],
    },
  },
} as const
