-- Direct row reads would expose identifiers. Use only the projected RPC below.
CREATE TABLE public.blood_donor_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blood_request_id uuid NOT NULL REFERENCES public.blood_requests(id) ON DELETE CASCADE,
  donor_id uuid NOT NULL REFERENCES public.blood_donors(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted','withdrawn')),
  responded_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL)),
  UNIQUE (blood_request_id, user_id),
  UNIQUE (blood_request_id, donor_id)
);
ALTER TABLE public.blood_donor_responses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blood_donor_responses FROM PUBLIC, anon, authenticated;
CREATE INDEX blood_responses_user ON public.blood_donor_responses(user_id);
CREATE INDEX blood_responses_donor ON public.blood_donor_responses(donor_id);
CREATE TRIGGER blood_responses_modified BEFORE UPDATE ON public.blood_donor_responses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE FUNCTION public.respond_to_blood_request(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  req public.blood_requests%ROWTYPE;
  donor uuid;
  response public.blood_donor_responses%ROWTYPE;
  actor uuid := auth.uid();
BEGIN
  IF NOT public.auth_is_active_user() THEN RAISE EXCEPTION '[FORBIDDEN] Active account required.'; END IF;
  SELECT * INTO req FROM public.blood_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR req.status NOT IN ('open','in_progress') OR req.needed_by <= clock_timestamp()
     OR req.user_id = actor THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Request unavailable.';
  END IF;
  SELECT id INTO donor FROM public.blood_donors
  WHERE user_id = actor AND blood_group = req.blood_group AND is_available AND is_verified
    AND (last_donated_on IS NULL OR last_donated_on <= current_date - 90)
  ORDER BY updated_at DESC, id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '[FORBIDDEN] Eligible verified donor required.'; END IF;

  SELECT * INTO response FROM public.blood_donor_responses
    WHERE blood_request_id = p_request_id AND user_id = actor FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.blood_donor_responses(blood_request_id,donor_id,user_id)
      VALUES (p_request_id,donor,actor) RETURNING * INTO response;
    -- In-app only. A replay or reactivation cannot spam the requester.
    IF req.user_id IS NOT NULL THEN
      INSERT INTO public.notifications(user_id,type,title,body,data,fcm_status)
      VALUES (req.user_id,'blood_donor_response','Blood request update',
        'A donor responded. Open your request for current availability.',
        jsonb_build_object('blood_request_id',p_request_id),'skipped');
    END IF;
  ELSIF response.status = 'withdrawn' THEN
    UPDATE public.blood_donor_responses SET status = 'accepted', withdrawn_at = NULL,
      donor_id = donor, responded_at = now() WHERE id = response.id RETURNING * INTO response;
  END IF;
  RETURN jsonb_build_object('id',response.id,'status',response.status,'responded_at',response.responded_at);
END;
$$;

CREATE FUNCTION public.withdraw_blood_donor_response(p_request_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.auth_is_active_user() THEN RAISE EXCEPTION '[FORBIDDEN] Active account required.'; END IF;
  UPDATE public.blood_donor_responses SET status = 'withdrawn', withdrawn_at = now()
    WHERE blood_request_id = p_request_id AND user_id = auth.uid() AND status = 'accepted';
END;
$$;

CREATE FUNCTION public.get_blood_request_responses(p_request_id uuid)
RETURNS TABLE(response_id uuid, donor_name text, responded_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.auth_is_admin() AND NOT EXISTS (
    SELECT 1 FROM public.blood_requests
    WHERE id = p_request_id AND user_id = auth.uid() AND public.auth_is_active_user()
  ) THEN RAISE EXCEPTION '[FORBIDDEN] Request inaccessible.'; END IF;
  RETURN QUERY
    SELECT r.id, d.full_name, r.responded_at
    FROM public.blood_donor_responses r
    JOIN public.blood_donors d ON d.id = r.donor_id AND d.user_id = r.user_id
    JOIN public.profiles p ON p.id = r.user_id
    WHERE r.blood_request_id = p_request_id AND r.status = 'accepted'
      AND p.account_status = 'active' AND d.is_verified AND d.is_available
    ORDER BY r.responded_at, r.id;
END;
$$;
REVOKE ALL ON FUNCTION public.respond_to_blood_request(uuid),
  public.withdraw_blood_donor_response(uuid), public.get_blood_request_responses(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_blood_request(uuid),
  public.withdraw_blood_donor_response(uuid), public.get_blood_request_responses(uuid)
  TO authenticated;
