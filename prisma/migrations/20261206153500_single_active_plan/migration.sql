-- Un solo piano attivo per utente, sia per le schede sia per le diete.
--
-- 1. Bonifica dei dati esistenti: se un utente ha più piani attivi si tiene
--    il più recente (lo stesso che l'app mostrava: la lista è ordinata per
--    created_at desc e il client prende il primo con is_active).
-- 2. Indice unico parziale: l'invariante resta garantita anche se in futuro
--    un percorso di creazione dimenticasse di disattivare i precedenti.
--    Il predicato `where is_active` fa sì che i piani inattivi siano liberi.

update public.workout_plans p
set is_active = false
where p.is_active
  and exists (
    select 1
    from public.workout_plans q
    where q.user_id = p.user_id
      and q.is_active
      and (q.created_at, q.id) > (p.created_at, p.id)
  );

create unique index if not exists workout_plans_one_active_per_user
  on public.workout_plans (user_id)
  where is_active;

update public.diet_plans p
set is_active = false
where p.is_active
  and exists (
    select 1
    from public.diet_plans q
    where q.user_id = p.user_id
      and q.is_active
      and (q.created_at, q.id) > (p.created_at, p.id)
  );

create unique index if not exists diet_plans_one_active_per_user
  on public.diet_plans (user_id)
  where is_active;
