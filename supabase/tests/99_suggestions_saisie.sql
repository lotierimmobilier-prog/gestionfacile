-- Mémoire des saisies : chacun ne voit et n'écrit que les siennes.
select t.connecter(t.id('alice'));
insert into public.suggestions_saisie (genre, nom, adresse) values ('mediateur', 'Médiation Exemple', '2 rue du Test, 54000 Nancy');
select t.vaut('Alice retrouve sa suggestion', $$select count(*) from public.suggestions_saisie$$, '1');
select t.connecter(t.id('bruno'));
select t.vaut('Bruno ne voit pas celle d''Alice', $$select count(*) from public.suggestions_saisie$$, '0');
select t.refuse('Bruno n''écrit pas au nom d''Alice', $$insert into public.suggestions_saisie (user_id, genre, nom, adresse) values (t.id('alice'), 'garant', 'X', 'Y')$$, '42501');
select t.refuse('un genre inconnu est refusé', $$insert into public.suggestions_saisie (genre, nom, adresse) values ('autre', 'X', 'Y')$$, '23514');
select t.role('anon');
select t.refuse('un visiteur n''y accède pas', $$select * from public.suggestions_saisie$$, '42501');
