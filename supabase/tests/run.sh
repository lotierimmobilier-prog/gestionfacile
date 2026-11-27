#!/usr/bin/env bash
# Applique les migrations sur une base Postgres locale jetable et lance les tests SQL.
# Usage : supabase/tests/run.sh   (Postgres local démarré, utilisateur « postgres »)
# Chaque fichier de test tourne dans une transaction annulée à la fin.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=gestion_test
PSQL=(psql -U postgres -h "${PGHOST:-/var/run/postgresql}" -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" -d postgres -c "drop database if exists $DB" -c "create database $DB"
"${PSQL[@]}" -d postgres -c "drop role if exists anon" -c "drop role if exists authenticated" -c "drop role if exists service_role"
"${PSQL[@]}" -d "$DB" < tests/00_stub_supabase.sql
for f in migrations/*.sql; do echo "→ $f"; "${PSQL[@]}" -d "$DB" < "$f"; done

echec=0
for f in tests/[1-9]*.sql; do
  echo "── $f"
  if ! { echo 'begin;'; cat tests/01_outils.sql "$f"; echo 'rollback;'; } \
       | "${PSQL[@]}" -o /dev/null -d "$DB" 2>&1 | sed -E 's/^psql:<stdin>:[0-9]+: //; /^NOTICE:  ok/!b; s/^NOTICE:  //' | tee /tmp/gestion_test.log | grep -v '^$'; then :; fi
  if grep -qE 'ERROR|ÉCHEC' /tmp/gestion_test.log; then echec=1; fi
  echo "   $(grep -c '^ok' /tmp/gestion_test.log) vérification(s) réussie(s)"
done
[ $echec -eq 0 ] && echo "TOUS LES TESTS SQL PASSENT" || { echo "DES TESTS SQL ÉCHOUENT"; exit 1; }
