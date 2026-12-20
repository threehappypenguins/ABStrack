-- Copy patient sign-up first/last name from auth metadata onto profiles.display_name.
-- Invitees still set names in the app after they open the invite link.

CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_role text;
  v_first_name text;
  v_last_name text;
  v_display_name text;
BEGIN
  v_role := COALESCE(new.raw_user_meta_data ->> 'app_role', 'patient');
  IF v_role NOT IN ('patient', 'caretaker', 'practitioner') THEN
    v_role := 'patient';
  END IF;

  -- Require invite stamps for non-patient roles (blocks self-signup metadata spoofing).
  IF v_role = 'practitioner'
    AND nullif(trim(new.raw_user_meta_data ->> 'abstrack_practitioner_invite_id'), '') IS NULL THEN
    v_role := 'patient';
  ELSIF v_role = 'caretaker'
    AND nullif(trim(new.raw_user_meta_data ->> 'abstrack_caretaker_invite_id'), '') IS NULL THEN
    v_role := 'patient';
  END IF;

  IF v_role = 'practitioner' THEN
    PERFORM set_config('abstrack.provisioning_profile_from_auth', 'true', TRUE);
  END IF;

  v_first_name := nullif(trim(COALESCE(new.raw_user_meta_data ->> 'first_name', '')), '');
  v_last_name := nullif(trim(COALESCE(new.raw_user_meta_data ->> 'last_name', '')), '');
  v_display_name := nullif(trim(concat_ws(' ', v_first_name, v_last_name)), '');

  INSERT INTO public.profiles (id, app_role, display_name)
    VALUES (new.id, v_role, v_display_name)
  ON CONFLICT (id)
    DO NOTHING;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."handle_new_user"() IS 'After insert on auth.users: creates profiles from invite-stamped app_role metadata (Edge Functions) or patient for self-signup, and copies first_name/last_name metadata into display_name when present.';

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;
