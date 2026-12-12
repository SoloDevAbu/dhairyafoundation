-- ============================================================================
-- Dhairya Foundation — Local Development Seed Data
-- ============================================================================
-- Executed automatically on `supabase db reset`.
-- Must remain strictly idempotent across repeated runs (`ON CONFLICT DO NOTHING`).
-- ============================================================================

INSERT INTO public.service_settings (
  id,
  city_name,
  service_center,
  service_radius_meters,
  initial_matching_radius_meters,
  max_matching_radius_meters,
  offer_batch_size,
  max_offer_waves,
  offer_timeout_seconds,
  location_stale_seconds,
  idle_location_interval_seconds,
  active_ride_location_interval_seconds,
  emergency_phone,
  commission_rate_bps,
  max_unpaid_cash_rides,
  per_km_rate_paise,
  base_fare_paise,
  minimum_fare_paise,
  road_distance_multiplier,
  donation_preset_amounts_paise,
  auto_broadcast_blood_requests
)
VALUES (
  1,
  'Silchar',
  extensions.ST_SetSRID(extensions.ST_MakePoint(92.7789, 24.8333), 4326)::extensions.geography,
  25000,
  5000,
  15000,
  3,
  3,
  45,
  60,
  20,
  10,
  '+910000000000',
  200,
  5,
  1000,
  0,
  0,
  1.0,
  ARRAY[50000, 100000, 250000, 500000],
  true
)
ON CONFLICT (id) DO NOTHING;
