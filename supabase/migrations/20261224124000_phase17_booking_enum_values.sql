-- ============================================================================
-- Phase 17, Migration 1 (Task 17.1a): Add V2 Booking Status Enum Values
-- Must commit in its own migration before referencing new enum values in
-- indexes, check constraints, triggers, or functions.
-- ============================================================================

ALTER TYPE public.booking_status ADD VALUE IF NOT EXISTS 'confirmed';
ALTER TYPE public.booking_status ADD VALUE IF NOT EXISTS 'driver_en_route';
ALTER TYPE public.booking_status ADD VALUE IF NOT EXISTS 'cancelled';
ALTER TYPE public.booking_status ADD VALUE IF NOT EXISTS 'no_show';
