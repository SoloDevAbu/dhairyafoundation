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

-- Synthetic V2 test service city boundaries (Phase 12)
INSERT INTO public.service_cities (code, label, is_active, boundary)
VALUES
  (
    'pune',
    'Pune',
    true,
    extensions.ST_SetSRID(
      extensions.ST_GeomFromText(
        'POLYGON((73.70 18.40, 74.02 18.40, 74.02 18.68, 73.70 18.68, 73.70 18.40))'
      ),
      4326
    )::extensions.geography
  ),
  (
    'mumbai',
    'Mumbai',
    true,
    extensions.ST_SetSRID(
      extensions.ST_GeomFromText(
        'POLYGON((72.75 18.88, 73.05 18.88, 73.05 19.30, 72.75 19.30, 72.75 18.88))'
      ),
      4326
    )::extensions.geography
  ),
  (
    'silchar',
    'Silchar',
    true,
    extensions.ST_SetSRID(
      extensions.ST_GeomFromText(
        'POLYGON((92.65 24.70, 92.95 24.70, 92.95 24.95, 92.65 24.95, 92.65 24.70))'
      ),
      4326
    )::extensions.geography
  )
ON CONFLICT (code) DO NOTHING;

-- Synthetic V2 ambulance facilities catalogue (Phase 12)
INSERT INTO public.ambulance_facilities (code, label, is_active)
VALUES
  ('oxygen', 'Oxygen Cylinder', true),
  ('stretcher', 'Patient Stretcher', true),
  ('first_aid', 'First Aid Kit', true),
  ('suction', 'Suction Unit', true),
  ('ecg_monitor', 'ECG Monitor', true),
  ('defibrillator', 'Defibrillator (AED)', true),
  ('ventilator', 'Portable Ventilator', true),
  ('paramedic', 'Trained Paramedic', true),
  ('ac', 'Air Conditioned Cabin', true),
  ('wheelchair_ramp', 'Wheelchair Ramp', true)
ON CONFLICT (code) DO NOTHING;
