-- Outils communs aux fichiers de tests (chargés dans la transaction de test).
create schema t;
grant usage on schema t to anon, authenticated, service_role;

create function t.connecter(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function t.role(p_role text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', p_role, true);
end $$;
-- La requête doit lever une erreur (dont le message contient p_motif s'il est donné).
create function t.refuse(p_nom text, p_sql text, p_motif text default null) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if p_motif is not null and position(p_motif in sqlerrm) = 0 and sqlstate <> p_motif then
      raise exception 'ÉCHEC : « % » refusé pour une autre raison : % (%)', p_nom, sqlerrm, sqlstate;
    end if;
    raise notice 'ok   refusé  : %', p_nom;
    return;
  end;
  raise exception 'ÉCHEC : « % » aurait dû être refusé', p_nom;
end $$;
-- La requête doit toucher exactement p_attendu lignes.
create function t.lignes(p_nom text, p_sql text, p_attendu bigint) returns void language plpgsql as $$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  if n <> p_attendu then
    raise exception 'ÉCHEC : « % » a touché % ligne(s), attendu %', p_nom, n, p_attendu;
  end if;
  raise notice 'ok   % ligne(s) : %', n, p_nom;
end $$;
-- La requête doit renvoyer la valeur attendue (comparée en texte).
create function t.vaut(p_nom text, p_sql text, p_attendu text) returns void language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  if v is distinct from p_attendu then
    raise exception 'ÉCHEC : « % » vaut %, attendu %', p_nom, coalesce(v, 'NULL'), p_attendu;
  end if;
  raise notice 'ok   = %  : %', p_attendu, p_nom;
end $$;
grant execute on all functions in schema t to anon, authenticated, service_role;

-- Personnages : Alice (particulier), Bruno (particulier, autre compte), Chloé (agence),
-- Denis (lecteur chez Alice), Emma (locataire chez Alice : espace en ligne seulement).
create table t.ids (nom text primary key, id uuid not null);
grant all on t.ids to anon, authenticated, service_role;
create function t.id(p_nom text) returns uuid language sql stable as $$ select id from t.ids where nom = p_nom $$;

do $$
declare n text; u uuid;
begin
  foreach n in array array['alice', 'bruno', 'chloe', 'denis', 'emma'] loop
    insert into auth.users (email, raw_user_meta_data)
    values (n || '@exemple.test', jsonb_build_object('prenom', initcap(n), 'nom', 'Test'))
    returning id into u;
    insert into t.ids values (n, u);
  end loop;
end $$;
