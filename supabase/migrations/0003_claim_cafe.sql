-- 0003_claim_cafe.sql — café claiming for the owner dashboard (MVP flow)
--
-- Any signed-in user may claim an *unclaimed* café; claiming promotes them to
-- the owner role. Real ownership verification (documents, phone, admin review)
-- is deferred — cafés start as 'pending' until an admin activates them, which
-- is the manual safety valve for bogus claims.

create function claim_cafe(p_cafe_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_name text;
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  update cafe
  set owner_id = v_user
  where id = p_cafe_id and owner_id is null
  returning name into v_name;

  if not found then
    raise exception 'cafe not found or already claimed';
  end if;

  update profile set role = 'owner' where id = v_user and role = 'explorer';

  return json_build_object('cafeId', p_cafe_id, 'name', v_name);
end; $$;
