-- ============================================================================
-- Family HQ v5 — Pass 1: dinner ingredients
-- A meal can carry a plain list of ingredients; one action puts them on the
-- shopping list, tagged with the meal. ADDITIVE and idempotent.
-- ============================================================================

alter table dinner_slots  add column if not exists ingredients text[] not null default '{}';
alter table shopping_items add column if not exists for_meal text;

-- The cook (who may be a kid) or any parent can set a meal's ingredients.
-- Editing the meal itself and the cook stays parent-only (unchanged policy),
-- so this function only ever touches the ingredients column.
create or replace function set_ingredients(p_weekday int, p_ingredients text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s dinner_slots%rowtype;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  select * into s from dinner_slots where household_id = my_household() and weekday = p_weekday;
  if not found then
    raise exception 'No dinner for that day.';
  end if;

  if not (is_parent() or s.cook_id = auth.uid()) then
    raise exception 'Only a parent or the cook can set the ingredients.';
  end if;

  update dinner_slots
    set ingredients = coalesce(p_ingredients, '{}')
    where household_id = my_household() and weekday = p_weekday;
end;
$$;

grant execute on function set_ingredients(int, text[]) to authenticated;
