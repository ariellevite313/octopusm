-- Hackathon : 50 projets au maximum. La règle est tenue par la base, même si deux inscriptions arrivent au même instant.
-- Un projet retiré par un admin (status = excluded) libère sa place.
create or replace function hackathon_cap() returns trigger language plpgsql as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    perform pg_advisory_xact_lock(hashtext('hackathon_cap'));
    if (select count(*) from hackathon_projects where status = 'approved' and id <> new.id) >= 50 then
      raise exception 'HACKATHON_FULL';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists hackathon_cap_trg on hackathon_projects;
create trigger hackathon_cap_trg before insert or update of status on hackathon_projects
  for each row execute function hackathon_cap();

-- Annonces de l'ancien calendrier (fin au 24 décembre) : elles ne sont plus vraies.
delete from announcements where series = 'hackathon-milestone' and key in ('week_left', 'last_day', 'ended', 'paid');
