-- Options Pro : lecture publique, réglage réservé à l'administrateur.
select t.role('postgres');
select public.admin_designer('bruno@exemple.test');
select t.role('anon');
select t.vaut('les options sont publiques', $$select count(*) from public.options_pro$$, '7');
select t.vaut('incluses au départ', $$select sum(supplement_mensuel_cents) from public.options_pro$$, '0');
select t.vaut('l''offre Pro a ses paliers', $$select count(*) > 5 from public.paliers_tarifs where plan_code = 'pro'$$, 'true');
select t.refuse('un visiteur ne modifie pas', $$update public.options_pro set supplement_mensuel_cents = 1$$, '42501');
select t.connecter(t.id('alice'));
select t.refuse('un utilisateur ordinaire ne règle pas', $$select public.admin_regler_option_pro('banque', 1000, true)$$, '42501');
select t.connecter(t.id('bruno'));
select public.admin_regler_option_pro('banque', 1500, true);
select t.vaut('l''administrateur règle un supplément', $$select supplement_mensuel_cents from public.options_pro where code = 'banque'$$, '1500');
select t.refuse('un supplément hors bornes', $$select public.admin_regler_option_pro('banque', 200000, true)$$, 'GF320');
select t.refuse('une option inconnue', $$select public.admin_regler_option_pro('autre', 100, true)$$, 'GF320');
select public.admin_regler_option_pro('banque', 1500, false);
select t.vaut('une option se désactive', $$select actif from public.options_pro where code = 'banque'$$, 'false');
