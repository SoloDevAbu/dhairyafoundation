-- ============================================================================
-- Phase 19, Migration 2 (Task 19.2): V2 Reliability & Funnel Metrics,
-- Compatible Dashboard Extension, and Bounded Query Composite Indexes
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.admin_get_v2_funnel_metrics(p_from_date, p_to_date, p_city_id)
--    Measures V2 ambulance funnel reliability bucketed in `Asia/Kolkata`:
--    - Uses distinct requests as conversion denominator
--    - Counts acceptance events once per response even after transitioning
--      to `selected`, `not_selected`, `withdrawn`, or `expired`
--    - Reports city-level recipient reach, response counts, time to first
--      response, confirmations, cancellation reasons, complaints, fare disputes,
--      and live operational health alerts (delivery backlog, stale reminders,
--      late completion overlaps, anomalous payment captures).
--    - Never exposes raw addresses or private verification media.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_v2_funnel_metrics(
  p_from_date date DEFAULT NULL,
  p_to_date date DEFAULT NULL,
  p_city_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_now timestamptz := now();
  v_today_ist date;
  v_from_date date;
  v_to_date date;
  v_range_start timestamptz;
  v_range_end timestamptz;

  v_summary jsonb;
  v_response_counts jsonb;
  v_bookings_by_status jsonb;
  v_cancellation_reasons jsonb;
  v_complaints jsonb;
  v_fare_disputes jsonb;
  v_by_city jsonb;
  v_daily_series jsonb;
  v_by_city_date jsonb;
  v_health_alerts jsonb;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_actor_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_admin() THEN
      RAISE EXCEPTION '[FORBIDDEN] Admin access is required.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  v_today_ist := (v_now AT TIME ZONE 'Asia/Kolkata')::date;
  v_to_date := COALESCE(p_to_date, v_today_ist);
  v_from_date := COALESCE(p_from_date, v_to_date - 29);

  IF v_from_date > v_to_date THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_from_date must be less than or equal to p_to_date.'
      USING ERRCODE = 'P0001';
  END IF;

  IF (v_to_date - v_from_date) > 366 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Date range cannot exceed 366 days.'
      USING ERRCODE = 'P0001';
  END IF;

  v_range_start := (v_from_date::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_range_end := ((v_to_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');

  -- Core request funnel summary using distinct requests and once-per-response
  -- acceptance events in booking_events.
  WITH reqs AS (
    SELECT
      ar.id,
      ar.city_id,
      ar.created_at,
      ar.expires_at,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status,
      (ar.created_at AT TIME ZONE 'Asia/Kolkata')::date AS ist_date
    FROM public.ambulance_requests ar
    WHERE ar.created_at >= v_range_start
      AND ar.created_at < v_range_end
      AND (p_city_id IS NULL OR ar.city_id = p_city_id)
  ),
  req_stats AS (
    SELECT
      r.id,
      r.effective_status,
      COALESCE((
        SELECT count(*)::integer
        FROM public.request_recipients rr
        WHERE rr.request_id = r.id
      ), 0) AS recipient_count,
      COALESCE((
        SELECT count(DISTINCT dr.id)::integer
        FROM public.driver_responses dr
        WHERE dr.request_id = r.id
          AND (
            dr.status IN ('accepted', 'selected', 'not_selected')
            OR EXISTS (
              SELECT 1
              FROM public.booking_events be
              WHERE be.response_id = dr.id
                AND be.event_type = 'response_accepted'
            )
          )
      ), 0) AS accepted_events_count,
      CASE
        WHEN EXISTS (SELECT 1 FROM public.bookings b WHERE b.request_id = r.id) THEN 1
        ELSE 0
      END AS confirmed_booking_flag,
      (
        SELECT GREATEST(0, extract(epoch FROM (min(ev_ts) - r.created_at)))::numeric
        FROM (
          SELECT be.created_at AS ev_ts
          FROM public.booking_events be
          WHERE be.request_id = r.id
            AND be.event_type IN ('response_accepted', 'response_rejected')
          UNION ALL
          SELECT dr.responded_at AS ev_ts
          FROM public.driver_responses dr
          WHERE dr.request_id = r.id
            AND dr.responded_at IS NOT NULL
        ) t
      ) AS first_response_seconds,
      (
        SELECT GREATEST(0, extract(epoch FROM (min(ev_ts) - r.created_at)))::numeric
        FROM (
          SELECT be.created_at AS ev_ts
          FROM public.booking_events be
          WHERE be.request_id = r.id
            AND be.event_type = 'response_accepted'
          UNION ALL
          SELECT dr.responded_at AS ev_ts
          FROM public.driver_responses dr
          WHERE dr.request_id = r.id
            AND dr.responded_at IS NOT NULL
            AND dr.status IN ('accepted', 'selected', 'not_selected')
        ) t
      ) AS first_accept_seconds
    FROM reqs r
  )
  SELECT jsonb_build_object(
    'total_requests', count(*)::integer,
    'collecting_requests', count(*) FILTER (WHERE effective_status = 'collecting')::integer,
    'confirmed_requests', count(*) FILTER (WHERE effective_status = 'confirmed')::integer,
    'expired_requests', count(*) FILTER (WHERE effective_status = 'expired')::integer,
    'cancelled_requests', count(*) FILTER (WHERE effective_status = 'cancelled')::integer,
    'no_drivers_available_requests', count(*) FILTER (WHERE effective_status = 'no_drivers_available')::integer,
    'total_recipients', COALESCE(sum(recipient_count), 0)::integer,
    'avg_recipients_per_request', CASE
      WHEN count(*) = 0 THEN 0
      ELSE round(avg(recipient_count)::numeric, 2)
    END,
    'zero_recipient_requests', count(*) FILTER (WHERE recipient_count = 0)::integer,
    'accepted_responses_count', COALESCE(sum(accepted_events_count), 0)::integer,
    'confirmed_bookings', COALESCE(sum(confirmed_booking_flag), 0)::integer,
    'conversion_rate', CASE
      WHEN count(*) = 0 THEN 0
      ELSE round(sum(confirmed_booking_flag)::numeric / count(*)::numeric, 4)
    END,
    'avg_time_to_first_response_seconds', CASE
      WHEN count(first_response_seconds) = 0 THEN NULL
      ELSE round(avg(first_response_seconds)::numeric, 2)
    END,
    'median_time_to_first_response_seconds', CASE
      WHEN count(first_response_seconds) = 0 THEN NULL
      ELSE round(percentile_cont(0.5) WITHIN GROUP (ORDER BY first_response_seconds)::numeric, 2)
    END,
    'avg_time_to_first_accept_seconds', CASE
      WHEN count(first_accept_seconds) = 0 THEN NULL
      ELSE round(avg(first_accept_seconds)::numeric, 2)
    END
  )
  INTO v_summary
  FROM req_stats;

  -- Current/effective response state counts across requests in range
  WITH reqs AS (
    SELECT
      ar.id,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status
    FROM public.ambulance_requests ar
    WHERE ar.created_at >= v_range_start
      AND ar.created_at < v_range_end
      AND (p_city_id IS NULL OR ar.city_id = p_city_id)
  ),
  resps AS (
    SELECT
      CASE
        WHEN r.effective_status = 'expired' AND dr.status IN ('pending', 'accepted')
          THEN 'expired'::public.v2_response_status
        ELSE dr.status
      END AS effective_response_status
    FROM reqs r
    JOIN public.driver_responses dr ON dr.request_id = r.id
  )
  SELECT jsonb_build_object(
    'pending', count(*) FILTER (WHERE effective_response_status = 'pending')::integer,
    'accepted', count(*) FILTER (WHERE effective_response_status = 'accepted')::integer,
    'rejected', count(*) FILTER (WHERE effective_response_status = 'rejected')::integer,
    'withdrawn', count(*) FILTER (WHERE effective_response_status = 'withdrawn')::integer,
    'selected', count(*) FILTER (WHERE effective_response_status = 'selected')::integer,
    'not_selected', count(*) FILTER (WHERE effective_response_status = 'not_selected')::integer,
    'expired', count(*) FILTER (WHERE effective_response_status = 'expired')::integer
  )
  INTO v_response_counts
  FROM resps;

  -- V2 booking status breakdown (for V2 bookings created in IST range)
  SELECT jsonb_build_object(
    'total', count(*)::integer,
    'confirmed', count(*) FILTER (WHERE b.status = 'confirmed')::integer,
    'driver_en_route', count(*) FILTER (WHERE b.status = 'driver_en_route')::integer,
    'arrived_at_pickup', count(*) FILTER (WHERE b.status = 'arrived_at_pickup')::integer,
    'in_progress', count(*) FILTER (WHERE b.status = 'in_progress')::integer,
    'completed', count(*) FILTER (WHERE b.status = 'completed')::integer,
    'cancelled', count(*) FILTER (WHERE b.status = 'cancelled')::integer,
    'no_show', count(*) FILTER (WHERE b.status = 'no_show')::integer
  )
  INTO v_bookings_by_status
  FROM public.bookings b
  WHERE b.dispatch_mode = 'user_selected'
    AND b.created_at >= v_range_start
    AND b.created_at < v_range_end
    AND (p_city_id IS NULL OR b.city_id = p_city_id);

  -- Cancellation reasons grouped across V2 cancelled bookings & requests in range
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'entity', cr.entity,
        'cancelled_by_role', cr.cancelled_by_role,
        'reason', cr.reason,
        'count', cr.cnt
      )
      ORDER BY cr.cnt DESC, cr.entity ASC, cr.reason ASC
    ),
    '[]'::jsonb
  )
  INTO v_cancellation_reasons
  FROM (
    SELECT
      'booking'::text AS entity,
      COALESCE(b.cancelled_by_role, 'unknown') AS cancelled_by_role,
      COALESCE(NULLIF(trim(b.cancellation_reason), ''), 'unspecified') AS reason,
      count(*)::integer AS cnt
    FROM public.bookings b
    WHERE b.dispatch_mode = 'user_selected'
      AND b.status = 'cancelled'
      AND b.created_at >= v_range_start
      AND b.created_at < v_range_end
      AND (p_city_id IS NULL OR b.city_id = p_city_id)
    GROUP BY 1, 2, 3
    UNION ALL
    SELECT
      'request'::text AS entity,
      'user'::text AS cancelled_by_role,
      COALESCE(NULLIF(trim(ar.cancellation_reason), ''), 'unspecified') AS reason,
      count(*)::integer AS cnt
    FROM public.ambulance_requests ar
    WHERE ar.status = 'cancelled'
      AND ar.created_at >= v_range_start
      AND ar.created_at < v_range_end
      AND (p_city_id IS NULL OR ar.city_id = p_city_id)
    GROUP BY 1, 2, 3
  ) cr;

  -- Complaints & fare disputes in range (optionally city-scoped)
  SELECT jsonb_build_object(
    'total', count(*)::integer,
    'open', count(*) FILTER (WHERE c.status = 'open')::integer,
    'in_review', count(*) FILTER (WHERE c.status = 'in_review')::integer,
    'resolved', count(*) FILTER (WHERE c.status = 'resolved')::integer,
    'dismissed', count(*) FILTER (WHERE c.status = 'dismissed')::integer
  )
  INTO v_complaints
  FROM public.complaints c
  LEFT JOIN public.bookings b ON b.id = c.booking_id
  WHERE c.created_at >= v_range_start
    AND c.created_at < v_range_end
    AND (p_city_id IS NULL OR b.city_id = p_city_id);

  SELECT jsonb_build_object(
    'total_disputed', count(*) FILTER (WHERE b.fare_mismatch = true OR b.fare_dispute_status <> 'none')::integer,
    'flagged', count(*) FILTER (WHERE b.fare_dispute_status = 'flagged')::integer,
    'under_review', count(*) FILTER (WHERE b.fare_dispute_status = 'under_review')::integer,
    'resolved', count(*) FILTER (WHERE b.fare_dispute_status = 'resolved')::integer
  )
  INTO v_fare_disputes
  FROM public.bookings b
  WHERE b.created_at >= v_range_start
    AND b.created_at < v_range_end
    AND (p_city_id IS NULL OR b.city_id = p_city_id)
    AND (p_city_id IS NULL OR b.dispatch_mode = 'user_selected');

  -- City-level breakdown (redacted: city code/label only)
  WITH reqs AS (
    SELECT
      ar.id,
      ar.city_id,
      sc.code AS city_code,
      sc.label AS city_label,
      ar.created_at,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status
    FROM public.ambulance_requests ar
    JOIN public.service_cities sc ON sc.id = ar.city_id
    WHERE ar.created_at >= v_range_start
      AND ar.created_at < v_range_end
      AND (p_city_id IS NULL OR ar.city_id = p_city_id)
  ),
  req_enriched AS (
    SELECT
      r.*,
      COALESCE((
        SELECT count(*)::integer
        FROM public.request_recipients rr
        WHERE rr.request_id = r.id
      ), 0) AS recipient_count,
      COALESCE((
        SELECT count(DISTINCT dr.id)::integer
        FROM public.driver_responses dr
        WHERE dr.request_id = r.id
          AND (
            dr.status IN ('accepted', 'selected', 'not_selected')
            OR EXISTS (
              SELECT 1
              FROM public.booking_events be
              WHERE be.response_id = dr.id
                AND be.event_type = 'response_accepted'
            )
          )
      ), 0) AS accepted_events_count,
      CASE
        WHEN EXISTS (SELECT 1 FROM public.bookings b WHERE b.request_id = r.id) THEN 1
        ELSE 0
      END AS confirmed_booking_flag,
      (
        SELECT GREATEST(0, extract(epoch FROM (min(ev_ts) - r.created_at)))::numeric
        FROM (
          SELECT be.created_at AS ev_ts
          FROM public.booking_events be
          WHERE be.request_id = r.id
            AND be.event_type IN ('response_accepted', 'response_rejected')
          UNION ALL
          SELECT dr.responded_at AS ev_ts
          FROM public.driver_responses dr
          WHERE dr.request_id = r.id
            AND dr.responded_at IS NOT NULL
        ) t
      ) AS first_response_seconds
    FROM reqs r
  ),
  city_agg AS (
    SELECT
      re.city_id,
      re.city_code,
      re.city_label,
      count(*)::integer AS total_requests,
      count(*) FILTER (WHERE re.effective_status = 'confirmed')::integer AS confirmed_requests,
      count(*) FILTER (WHERE re.effective_status = 'expired')::integer AS expired_requests,
      count(*) FILTER (WHERE re.effective_status = 'cancelled')::integer AS cancelled_requests,
      count(*) FILTER (WHERE re.effective_status = 'no_drivers_available')::integer AS no_drivers_available_requests,
      COALESCE(sum(re.recipient_count), 0)::integer AS total_recipients,
      COALESCE(sum(re.accepted_events_count), 0)::integer AS accepted_responses_count,
      COALESCE(sum(re.confirmed_booking_flag), 0)::integer AS confirmed_bookings,
      CASE
        WHEN count(*) = 0 THEN 0
        ELSE round(sum(re.confirmed_booking_flag)::numeric / count(*)::numeric, 4)
      END AS conversion_rate,
      CASE
        WHEN count(re.first_response_seconds) = 0 THEN NULL
        ELSE round(avg(re.first_response_seconds)::numeric, 2)
      END AS avg_time_to_first_response_seconds
    FROM req_enriched re
    GROUP BY re.city_id, re.city_code, re.city_label
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'city_id', ca.city_id,
        'city_code', ca.city_code,
        'city_label', ca.city_label,
        'total_requests', ca.total_requests,
        'confirmed_requests', ca.confirmed_requests,
        'expired_requests', ca.expired_requests,
        'cancelled_requests', ca.cancelled_requests,
        'no_drivers_available_requests', ca.no_drivers_available_requests,
        'total_recipients', ca.total_recipients,
        'accepted_responses_count', ca.accepted_responses_count,
        'confirmed_bookings', ca.confirmed_bookings,
        'conversion_rate', ca.conversion_rate,
        'avg_time_to_first_response_seconds', ca.avg_time_to_first_response_seconds
      )
      ORDER BY ca.city_code ASC, ca.city_id ASC
    ),
    '[]'::jsonb
  )
  INTO v_by_city
  FROM city_agg ca;

  -- Daily series bucketed in Asia/Kolkata
  WITH reqs AS (
    SELECT
      ar.id,
      (ar.created_at AT TIME ZONE 'Asia/Kolkata')::date AS ist_date,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status
    FROM public.ambulance_requests ar
    WHERE ar.created_at >= v_range_start
      AND ar.created_at < v_range_end
      AND (p_city_id IS NULL OR ar.city_id = p_city_id)
  ),
  req_enriched AS (
    SELECT
      r.*,
      COALESCE((
        SELECT count(*)::integer
        FROM public.request_recipients rr
        WHERE rr.request_id = r.id
      ), 0) AS recipient_count,
      COALESCE((
        SELECT count(DISTINCT dr.id)::integer
        FROM public.driver_responses dr
        WHERE dr.request_id = r.id
          AND (
            dr.status IN ('accepted', 'selected', 'not_selected')
            OR EXISTS (
              SELECT 1
              FROM public.booking_events be
              WHERE be.response_id = dr.id
                AND be.event_type = 'response_accepted'
            )
          )
      ), 0) AS accepted_events_count,
      CASE
        WHEN EXISTS (SELECT 1 FROM public.bookings b WHERE b.request_id = r.id) THEN 1
        ELSE 0
      END AS confirmed_booking_flag
    FROM reqs r
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(d.ist_date, 'YYYY-MM-DD'),
        'total_requests', d.total_requests,
        'total_recipients', d.total_recipients,
        'accepted_responses_count', d.accepted_responses_count,
        'confirmed_bookings', d.confirmed_bookings,
        'expired_requests', d.expired_requests,
        'cancelled_requests', d.cancelled_requests,
        'no_drivers_available_requests', d.no_drivers_available_requests,
        'conversion_rate', d.conversion_rate
      )
      ORDER BY d.ist_date ASC
    ),
    '[]'::jsonb
  )
  INTO v_daily_series
  FROM (
    SELECT
      re.ist_date,
      count(*)::integer AS total_requests,
      COALESCE(sum(re.recipient_count), 0)::integer AS total_recipients,
      COALESCE(sum(re.accepted_events_count), 0)::integer AS accepted_responses_count,
      COALESCE(sum(re.confirmed_booking_flag), 0)::integer AS confirmed_bookings,
      count(*) FILTER (WHERE re.effective_status = 'expired')::integer AS expired_requests,
      count(*) FILTER (WHERE re.effective_status = 'cancelled')::integer AS cancelled_requests,
      count(*) FILTER (WHERE re.effective_status = 'no_drivers_available')::integer AS no_drivers_available_requests,
      CASE
        WHEN count(*) = 0 THEN 0
        ELSE round(sum(re.confirmed_booking_flag)::numeric / count(*)::numeric, 4)
      END AS conversion_rate
    FROM req_enriched re
    GROUP BY re.ist_date
  ) d;

  -- City + IST date breakdown
  WITH reqs AS (
    SELECT
      ar.id,
      ar.city_id,
      sc.code AS city_code,
      sc.label AS city_label,
      (ar.created_at AT TIME ZONE 'Asia/Kolkata')::date AS ist_date,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status
    FROM public.ambulance_requests ar
    JOIN public.service_cities sc ON sc.id = ar.city_id
    WHERE ar.created_at >= v_range_start
      AND ar.created_at < v_range_end
      AND (p_city_id IS NULL OR ar.city_id = p_city_id)
  ),
  req_enriched AS (
    SELECT
      r.*,
      COALESCE((
        SELECT count(*)::integer
        FROM public.request_recipients rr
        WHERE rr.request_id = r.id
      ), 0) AS recipient_count,
      COALESCE((
        SELECT count(DISTINCT dr.id)::integer
        FROM public.driver_responses dr
        WHERE dr.request_id = r.id
          AND (
            dr.status IN ('accepted', 'selected', 'not_selected')
            OR EXISTS (
              SELECT 1
              FROM public.booking_events be
              WHERE be.response_id = dr.id
                AND be.event_type = 'response_accepted'
            )
          )
      ), 0) AS accepted_events_count,
      CASE
        WHEN EXISTS (SELECT 1 FROM public.bookings b WHERE b.request_id = r.id) THEN 1
        ELSE 0
      END AS confirmed_booking_flag
    FROM reqs r
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'city_id', cd.city_id,
        'city_code', cd.city_code,
        'city_label', cd.city_label,
        'date', to_char(cd.ist_date, 'YYYY-MM-DD'),
        'total_requests', cd.total_requests,
        'total_recipients', cd.total_recipients,
        'accepted_responses_count', cd.accepted_responses_count,
        'confirmed_bookings', cd.confirmed_bookings,
        'expired_requests', cd.expired_requests,
        'conversion_rate', cd.conversion_rate
      )
      ORDER BY cd.ist_date ASC, cd.city_code ASC
    ),
    '[]'::jsonb
  )
  INTO v_by_city_date
  FROM (
    SELECT
      re.city_id,
      re.city_code,
      re.city_label,
      re.ist_date,
      count(*)::integer AS total_requests,
      COALESCE(sum(re.recipient_count), 0)::integer AS total_recipients,
      COALESCE(sum(re.accepted_events_count), 0)::integer AS accepted_responses_count,
      COALESCE(sum(re.confirmed_booking_flag), 0)::integer AS confirmed_bookings,
      count(*) FILTER (WHERE re.effective_status = 'expired')::integer AS expired_requests,
      CASE
        WHEN count(*) = 0 THEN 0
        ELSE round(sum(re.confirmed_booking_flag)::numeric / count(*)::numeric, 4)
      END AS conversion_rate
    FROM req_enriched re
    GROUP BY re.city_id, re.city_code, re.city_label, re.ist_date
  ) cd;

  -- Operational Health Alerts (delivery backlog, stale reminders, overlaps, anomalous captures)
  SELECT jsonb_build_object(
    'delivery_backlog', (
      SELECT jsonb_build_object(
        'pending_due_now', count(*) FILTER (WHERE n.delivery_state = 'pending' AND n.due_at <= v_now)::integer,
        'pending_future_scheduled', count(*) FILTER (WHERE n.delivery_state = 'pending' AND n.due_at > v_now)::integer,
        'retry_scheduled', count(*) FILTER (WHERE n.delivery_state = 'retry_scheduled')::integer,
        'processing_stale', count(*) FILTER (
          WHERE n.delivery_state = 'processing'
            AND n.last_attempted_at IS NOT NULL
            AND n.last_attempted_at <= v_now - interval '2 minutes'
        )::integer,
        'failed_intents', count(*) FILTER (
          WHERE n.delivery_state = 'failed' OR n.fcm_status = 'failed'
        )::integer
      )
      FROM public.notifications n
      LEFT JOIN public.ambulance_requests ar ON ar.id = n.request_id
      LEFT JOIN public.bookings b ON b.id = n.booking_id
      WHERE (n.request_id IS NOT NULL OR n.booking_id IS NOT NULL)
        AND (p_city_id IS NULL OR COALESCE(ar.city_id, b.city_id) = p_city_id)
    ),
    'stale_reminders', (
      SELECT count(*)::integer
      FROM public.notifications n
      LEFT JOIN public.bookings b ON b.id = n.booking_id
      WHERE n.type = 'v2_booking_reminder'
        AND n.delivery_state IN ('pending', 'retry_scheduled')
        AND (p_city_id IS NULL OR b.city_id = p_city_id)
        AND (
          n.due_at <= v_now - interval '5 minutes'
          OR b.id IS NULL
          OR b.status <> 'confirmed'
          OR (b.scheduled_start_at IS NOT NULL AND b.scheduled_start_at <= v_now)
        )
    ),
    'late_completion_overlaps', (
      SELECT count(*)::integer
      FROM public.booking_events be
      LEFT JOIN public.bookings b ON b.id = be.booking_id
      WHERE be.event_type = 'late_completion_overlap'
        AND be.created_at >= v_range_start
        AND be.created_at < v_range_end
        AND (p_city_id IS NULL OR b.city_id = p_city_id)
    ),
    'anomalous_payment_captures', (
      SELECT count(*)::integer
      FROM public.booking_events be
      LEFT JOIN public.bookings b ON b.id = be.booking_id
      WHERE be.event_type = 'anomalous_payment_capture'
        AND be.created_at >= v_range_start
        AND be.created_at < v_range_end
        AND (p_city_id IS NULL OR b.city_id = p_city_id)
    ),
    'unresolved_fare_disputes', (
      SELECT count(*)::integer
      FROM public.bookings b
      WHERE b.fare_dispute_status IN ('flagged', 'under_review')
        AND (p_city_id IS NULL OR b.city_id = p_city_id)
    ),
    'overdue_collecting_requests', (
      SELECT count(*)::integer
      FROM public.ambulance_requests ar
      WHERE ar.status = 'collecting'
        AND ar.expires_at <= v_now
        AND (p_city_id IS NULL OR ar.city_id = p_city_id)
    )
  )
  INTO v_health_alerts;

  RETURN jsonb_build_object(
    'range', jsonb_build_object(
      'from_date', to_char(v_from_date, 'YYYY-MM-DD'),
      'to_date', to_char(v_to_date, 'YYYY-MM-DD'),
      'timezone', 'Asia/Kolkata',
      'city_id', p_city_id
    ),
    'summary', v_summary || jsonb_build_object(
      'response_counts', v_response_counts,
      'bookings_by_status', v_bookings_by_status,
      'cancellation_reasons', v_cancellation_reasons,
      'complaints', v_complaints,
      'fare_disputes', v_fare_disputes
    ),
    'by_city', v_by_city,
    'daily_series', v_daily_series,
    'by_city_date', v_by_city_date,
    'health_alerts', v_health_alerts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_v2_funnel_metrics(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_v2_funnel_metrics(date, date, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Extend `public.admin_get_dashboard_stats(p_from_date, p_to_date)`
--    Compatibly adds a `v2` summary object without altering existing Phase 10
--    keys (`range`, `bookings`, `riders`, `finance`, `blood`, `support`).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_dashboard_stats(
  p_from_date timestamptz DEFAULT NULL,
  p_to_date timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_now timestamptz := now();
  v_from timestamptz;
  v_to timestamptz;
  v_stale_seconds integer := 60;

  -- Bookings (Phase 10 baseline)
  v_b_total integer := 0;
  v_b_active_now integer := 0;
  v_b_completed integer := 0;
  v_b_cancelled_user integer := 0;
  v_b_cancelled_rider integer := 0;
  v_b_cancelled_admin integer := 0;
  v_b_no_rider integer := 0;
  v_b_expired integer := 0;
  v_b_cash_completed integer := 0;
  v_b_online_completed integer := 0;
  v_b_flagged_mismatch integer := 0;
  v_b_unresolved_disputes integer := 0;
  v_b_daily_series jsonb := '[]'::jsonb;

  -- V2 summary
  v_v2_total_requests integer := 0;
  v_v2_confirmed_requests integer := 0;
  v_v2_collecting_requests integer := 0;
  v_v2_expired_requests integer := 0;
  v_v2_total_bookings integer := 0;
  v_v2_confirmed_bookings integer := 0;
  v_v2_active_journeys integer := 0;
  v_v2_completed_bookings integer := 0;
  v_v2_no_show_bookings integer := 0;
  v_v2_cancelled_bookings integer := 0;
  v_v2_failed_intents integer := 0;

  -- Riders
  v_r_total integer := 0;
  v_r_approved integer := 0;
  v_r_pending_apps integer := 0;
  v_r_suspended integer := 0;
  v_r_online_now integer := 0;
  v_r_online_fresh integer := 0;
  v_r_dues_blocked integer := 0;
  v_r_total_due bigint := 0;
  v_r_total_payable bigint := 0;

  -- Finance
  v_f_online_count integer := 0;
  v_f_online_gross bigint := 0;
  v_f_online_comm bigint := 0;
  v_f_cash_comm bigint := 0;
  v_f_sett_count integer := 0;
  v_f_sett_paise bigint := 0;
  v_f_don_count integer := 0;
  v_f_don_80g_count integer := 0;
  v_f_don_non80g_count integer := 0;
  v_f_don_total_paise bigint := 0;

  -- Blood
  v_bl_total_donors integer := 0;
  v_bl_available_donors integer := 0;
  v_bl_verified_donors integer := 0;
  v_bl_by_group jsonb := '{}'::jsonb;
  v_bl_req_total integer := 0;
  v_bl_req_open integer := 0;
  v_bl_req_in_progress integer := 0;
  v_bl_req_fulfilled integer := 0;
  v_bl_req_broadcasted integer := 0;

  -- Support
  v_s_complaints_open integer := 0;
  v_s_complaints_in_review integer := 0;
  v_s_complaints_resolved integer := 0;
  v_s_enquiries_open integer := 0;
  v_s_feedback_count integer := 0;
  v_s_avg_rating numeric := NULL;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_actor_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_admin() THEN
      RAISE EXCEPTION '[FORBIDDEN] Admin access is required.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  v_to := COALESCE(p_to_date, v_now);
  v_from := COALESCE(p_from_date, v_to - interval '30 days');

  IF v_from > v_to THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_from_date must be less than or equal to p_to_date.'
      USING ERRCODE = 'P0001';
  END IF;

  IF (v_to - v_from) > interval '366 days' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Date range cannot exceed 366 days.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(location_stale_seconds, 60)
  INTO v_stale_seconds
  FROM public.service_settings
  WHERE id = 1;

  v_stale_seconds := COALESCE(v_stale_seconds, 60);

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE status = 'completed')::integer,
    count(*) FILTER (WHERE status = 'cancelled_by_user')::integer,
    count(*) FILTER (WHERE status = 'cancelled_by_rider')::integer,
    count(*) FILTER (WHERE status = 'cancelled_by_admin')::integer,
    count(*) FILTER (WHERE status = 'no_rider_available')::integer,
    count(*) FILTER (WHERE status = 'expired')::integer,
    count(*) FILTER (WHERE status = 'completed' AND payment_method = 'cash')::integer,
    count(*) FILTER (WHERE status = 'completed' AND payment_method = 'online')::integer,
    count(*) FILTER (WHERE fare_mismatch = true)::integer
  INTO
    v_b_total,
    v_b_completed,
    v_b_cancelled_user,
    v_b_cancelled_rider,
    v_b_cancelled_admin,
    v_b_no_rider,
    v_b_expired,
    v_b_cash_completed,
    v_b_online_completed,
    v_b_flagged_mismatch
  FROM public.bookings
  WHERE created_at >= v_from
    AND created_at <= v_to;

  SELECT
    count(*) FILTER (
      WHERE status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress')
    )::integer,
    count(*) FILTER (
      WHERE fare_dispute_status IN ('flagged', 'under_review')
    )::integer
  INTO v_b_active_now, v_b_unresolved_disputes
  FROM public.bookings;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(d.ist_date, 'YYYY-MM-DD'),
        'total', d.total,
        'completed', d.completed,
        'cancelled', d.cancelled
      )
      ORDER BY d.ist_date ASC
    ),
    '[]'::jsonb
  )
  INTO v_b_daily_series
  FROM (
    SELECT
      (b.created_at AT TIME ZONE 'Asia/Kolkata')::date AS ist_date,
      count(*)::integer AS total,
      count(*) FILTER (WHERE b.status = 'completed')::integer AS completed,
      count(*) FILTER (
        WHERE b.status IN ('cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin', 'cancelled')
      )::integer AS cancelled
    FROM public.bookings b
    WHERE b.created_at >= v_from
      AND b.created_at <= v_to
    GROUP BY (b.created_at AT TIME ZONE 'Asia/Kolkata')::date
  ) d;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE status = 'confirmed')::integer,
    count(*) FILTER (WHERE status = 'collecting' AND expires_at > v_now)::integer,
    count(*) FILTER (WHERE status = 'expired' OR (status = 'collecting' AND expires_at <= v_now))::integer
  INTO
    v_v2_total_requests,
    v_v2_confirmed_requests,
    v_v2_collecting_requests,
    v_v2_expired_requests
  FROM public.ambulance_requests
  WHERE created_at >= v_from
    AND created_at <= v_to;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE status = 'confirmed')::integer,
    count(*) FILTER (WHERE status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress'))::integer,
    count(*) FILTER (WHERE status = 'completed')::integer,
    count(*) FILTER (WHERE status = 'no_show')::integer,
    count(*) FILTER (WHERE status = 'cancelled')::integer
  INTO
    v_v2_total_bookings,
    v_v2_confirmed_bookings,
    v_v2_active_journeys,
    v_v2_completed_bookings,
    v_v2_no_show_bookings,
    v_v2_cancelled_bookings
  FROM public.bookings
  WHERE dispatch_mode = 'user_selected'
    AND created_at >= v_from
    AND created_at <= v_to;

  SELECT count(*)::integer
  INTO v_v2_failed_intents
  FROM public.notifications
  WHERE (request_id IS NOT NULL OR booking_id IS NOT NULL)
    AND (delivery_state = 'failed' OR fcm_status = 'failed');

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE approval_status = 'approved')::integer,
    count(*) FILTER (WHERE approval_status = 'suspended')::integer,
    count(*) FILTER (WHERE is_online = true)::integer,
    count(*) FILTER (WHERE is_dues_blocked = true)::integer,
    COALESCE(sum(commission_due_paise), 0)::bigint,
    COALESCE(sum(online_earnings_payable_paise), 0)::bigint
  INTO
    v_r_total,
    v_r_approved,
    v_r_suspended,
    v_r_online_now,
    v_r_dues_blocked,
    v_r_total_due,
    v_r_total_payable
  FROM public.riders;

  SELECT count(*)::integer
  INTO v_r_pending_apps
  FROM public.rider_applications
  WHERE status = 'pending';

  SELECT count(*)::integer
  INTO v_r_online_fresh
  FROM public.riders r
  JOIN public.rider_locations rl ON rl.rider_id = r.id
  WHERE r.is_online = true
    AND rl.updated_at >= v_now - make_interval(secs => v_stale_seconds);

  SELECT
    count(*)::integer,
    COALESCE(sum(gross_amount_paise), 0)::bigint,
    COALESCE(sum(commission_amount_paise), 0)::bigint
  INTO
    v_f_online_count,
    v_f_online_gross,
    v_f_online_comm
  FROM public.ride_payments
  WHERE status = 'captured'
    AND COALESCE(paid_at, created_at) >= v_from
    AND COALESCE(paid_at, created_at) <= v_to;

  SELECT COALESCE(sum(commission_amount_paise), 0)::bigint
  INTO v_f_cash_comm
  FROM public.bookings
  WHERE payment_method = 'cash'
    AND status = 'completed'
    AND COALESCE(completed_at, created_at) >= v_from
    AND COALESCE(completed_at, created_at) <= v_to;

  SELECT
    count(*)::integer,
    COALESCE(sum(amount_paise), 0)::bigint
  INTO v_f_sett_count, v_f_sett_paise
  FROM public.rider_commission_settlements
  WHERE status = 'captured'
    AND COALESCE(paid_at, created_at) >= v_from
    AND COALESCE(paid_at, created_at) <= v_to;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE requires_80g = true)::integer,
    count(*) FILTER (WHERE requires_80g = false)::integer,
    COALESCE(sum(amount_paise), 0)::bigint
  INTO
    v_f_don_count,
    v_f_don_80g_count,
    v_f_don_non80g_count,
    v_f_don_total_paise
  FROM public.donations
  WHERE status = 'captured'
    AND COALESCE(captured_at, created_at) >= v_from
    AND COALESCE(captured_at, created_at) <= v_to;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE is_available = true)::integer,
    count(*) FILTER (WHERE is_verified = true)::integer
  INTO v_bl_total_donors, v_bl_available_donors, v_bl_verified_donors
  FROM public.blood_donors;

  SELECT COALESCE(jsonb_object_agg(g.bg, g.cnt), '{}'::jsonb)
  INTO v_bl_by_group
  FROM (
    SELECT blood_group::text AS bg, count(*)::integer AS cnt
    FROM public.blood_donors
    GROUP BY blood_group
  ) g;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE status = 'open')::integer,
    count(*) FILTER (WHERE status = 'in_progress')::integer,
    count(*) FILTER (WHERE status = 'fulfilled')::integer,
    count(*) FILTER (WHERE broadcast_sent_at IS NOT NULL)::integer
  INTO
    v_bl_req_total,
    v_bl_req_open,
    v_bl_req_in_progress,
    v_bl_req_fulfilled,
    v_bl_req_broadcasted
  FROM public.blood_requests
  WHERE created_at >= v_from
    AND created_at <= v_to;

  SELECT
    count(*) FILTER (WHERE status = 'open')::integer,
    count(*) FILTER (WHERE status = 'in_review')::integer,
    count(*) FILTER (WHERE status = 'resolved')::integer
  INTO
    v_s_complaints_open,
    v_s_complaints_in_review,
    v_s_complaints_resolved
  FROM public.complaints;

  SELECT count(*) FILTER (WHERE status = 'open')::integer
  INTO v_s_enquiries_open
  FROM public.contact_enquiries;

  SELECT
    count(*)::integer,
    CASE WHEN count(*) = 0 THEN NULL ELSE round(avg(rating)::numeric, 2) END
  INTO v_s_feedback_count, v_s_avg_rating
  FROM public.ride_feedback
  WHERE created_at >= v_from
    AND created_at <= v_to;

  RETURN jsonb_build_object(
    'range', jsonb_build_object(
      'from_date', v_from,
      'to_date', v_to
    ),
    'bookings', jsonb_build_object(
      'total', v_b_total,
      'active_now', v_b_active_now,
      'completed', v_b_completed,
      'cancelled_by_user', v_b_cancelled_user,
      'cancelled_by_rider', v_b_cancelled_rider,
      'cancelled_by_admin', v_b_cancelled_admin,
      'no_rider_available', v_b_no_rider,
      'expired', v_b_expired,
      'cash_completed', v_b_cash_completed,
      'online_completed', v_b_online_completed,
      'flagged_fare_mismatches', v_b_flagged_mismatch,
      'unresolved_fare_disputes', v_b_unresolved_disputes,
      'daily_series', v_b_daily_series
    ),
    'v2', jsonb_build_object(
      'requests_total', v_v2_total_requests,
      'requests_confirmed', v_v2_confirmed_requests,
      'requests_collecting', v_v2_collecting_requests,
      'requests_expired', v_v2_expired_requests,
      'bookings_total', v_v2_total_bookings,
      'bookings_confirmed', v_v2_confirmed_bookings,
      'active_journeys', v_v2_active_journeys,
      'bookings_completed', v_v2_completed_bookings,
      'bookings_no_show', v_v2_no_show_bookings,
      'bookings_cancelled', v_v2_cancelled_bookings,
      'failed_notification_intents', v_v2_failed_intents
    ),
    'riders', jsonb_build_object(
      'total', v_r_total,
      'approved', v_r_approved,
      'pending_applications', v_r_pending_apps,
      'suspended', v_r_suspended,
      'online_now', v_r_online_now,
      'online_with_fresh_location', v_r_online_fresh,
      'dues_blocked', v_r_dues_blocked,
      'total_commission_due_paise', v_r_total_due,
      'total_online_earnings_payable_paise', v_r_total_payable
    ),
    'finance', jsonb_build_object(
      'online_rides_captured_count', v_f_online_count,
      'online_rides_gross_paise', v_f_online_gross,
      'online_rides_commission_paise', v_f_online_comm,
      'cash_rides_commission_accrued_paise', v_f_cash_comm,
      'commission_settlements_captured_count', v_f_sett_count,
      'commission_settlements_captured_paise', v_f_sett_paise,
      'donations_captured_count', v_f_don_count,
      'donations_80g_count', v_f_don_80g_count,
      'donations_non_80g_count', v_f_don_non80g_count,
      'donations_total_paise', v_f_don_total_paise
    ),
    'blood', jsonb_build_object(
      'total_donors', v_bl_total_donors,
      'available_donors', v_bl_available_donors,
      'verified_donors', v_bl_verified_donors,
      'donors_by_blood_group', v_bl_by_group,
      'requests_total', v_bl_req_total,
      'requests_open', v_bl_req_open,
      'requests_in_progress', v_bl_req_in_progress,
      'requests_fulfilled', v_bl_req_fulfilled,
      'requests_emergency_broadcasted', v_bl_req_broadcasted
    ),
    'support', jsonb_build_object(
      'complaints_open', v_s_complaints_open,
      'complaints_in_review', v_s_complaints_in_review,
      'complaints_resolved', v_s_complaints_resolved,
      'contact_enquiries_open', v_s_enquiries_open,
      'total_feedback_count', v_s_feedback_count,
      'average_ride_rating', v_s_avg_rating
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_dashboard_stats(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_dashboard_stats(timestamptz, timestamptz) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Composite & Partial Indexes for Bounded Broadcast, Calendar & Admin
--    Monitoring Queries
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_ambulance_requests_created_id
  ON public.ambulance_requests (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_ambulance_requests_status_created
  ON public.ambulance_requests (status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_booking_id
  ON public.notifications (booking_id)
  WHERE booking_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_v2_health_state
  ON public.notifications (delivery_state, fcm_status, due_at)
  WHERE request_id IS NOT NULL OR booking_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_booking_events_event_type_created
  ON public.booking_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bookings_v2_city_status_scheduled
  ON public.bookings (city_id, status, scheduled_start_at DESC)
  WHERE dispatch_mode = 'user_selected';

CREATE INDEX IF NOT EXISTS idx_bookings_v2_dispatch_created
  ON public.bookings (dispatch_mode, created_at DESC)
  WHERE dispatch_mode = 'user_selected';

CREATE INDEX IF NOT EXISTS idx_riders_v2_broadcast_eligible
  ON public.riders (id)
  WHERE approval_status = 'approved' AND requests_enabled = true AND is_dues_blocked = false;

CREATE INDEX IF NOT EXISTS idx_rider_documents_rider_type_latest
  ON public.rider_documents (rider_id, document_type, created_at DESC, id DESC);

-- ----------------------------------------------------------------------------
-- 4. End-of-Migration 100% RLS Completeness Assertion
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_unprotected text[];
  v_table_count integer;
BEGIN
  SELECT
    count(*),
    array_agg(c.relname::text ORDER BY c.relname) FILTER (WHERE c.relrowsecurity = false)
  INTO v_table_count, v_unprotected
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p');

  IF v_table_count = 0 THEN
    RAISE EXCEPTION 'Expected tables in public schema, found 0.';
  END IF;

  IF v_unprotected IS NOT NULL AND array_length(v_unprotected, 1) > 0 THEN
    RAISE EXCEPTION 'RLS NOT ENABLED on public table(s): %', array_to_string(v_unprotected, ', ');
  END IF;

  RAISE NOTICE 'Phase 19 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
