-- Le tableau des offres ne doit annoncer que ce qui existe. Trois fonctions y figuraient sans avoir d'écran ni de code :
-- « Plusieurs bailleurs, SCI et indivision » (multi_bailleurs), « Répartition des charges d'immeuble » (repartition_immeuble)
-- et « Suivi du contentieux » (contentieux). Elles sont retirées des offres et du tableau ; elles reviendront avec leur construction.
-- Aucun code, aucune politique ni aucune fonction de la base ne s'appuie sur elles.
delete from public.plan_fonctionnalites where fonctionnalite_code in ('multi_bailleurs', 'repartition_immeuble', 'contentieux');
delete from public.fonctionnalites where code in ('multi_bailleurs', 'repartition_immeuble', 'contentieux');
