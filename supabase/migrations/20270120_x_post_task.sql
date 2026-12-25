-- Tâche X : s'abonner à @omdotfun puis coller le lien d'un post de @omdotfun.
-- La preuve (le lien collé) est gardée ; la vérification se fait dans l'edge function complete-task.

alter table if exists public.user_task_completions add column if not exists proof_link text;

insert into public.tasks (title, description, external_link, reward_octo, task_type, icon, is_active, sort_order)
select 'Subscribe to @omdotfun on X',
       'Subscribe to @omdotfun, then paste the link of an @omdotfun post to verify.',
       'https://x.com/omdotfun',
       200,
       'x_post',
       '/x-logo.png',
       true,
       1
where not exists (select 1 from public.tasks where task_type = 'x_post');
