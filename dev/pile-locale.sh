#!/usr/bin/env bash
# Pile locale réduite pour le développement et les tests de bout en bout :
# Postgres (image Supabase), authentification (GoTrue), API (PostgREST) et
# passerelle (Kong). Même principe que dans Constatio. À utiliser quand
# « supabase start » n'est pas possible. Secrets de développement uniquement,
# sans valeur en dehors de cette machine.
#   dev/pile-locale.sh start | stop | reset
# Si Docker Hub refuse les téléchargements : REGISTRE=mirror.gcr.io/ dev/pile-locale.sh start
set -euo pipefail
cd "$(dirname "$0")/.."
NET=gestion-dev
PW=postgres
JWT=secret-de-developpement-local-gestion-32-car
DBURL="postgresql://postgres:$PW@127.0.0.1:54322/postgres"
R="${REGISTRE:-}"
SITE=http://127.0.0.1:3000

attendre() {  # attendre <libellé> <commande…> : 90 s au plus
  echo -n "$1"; shift
  for _ in $(seq 90); do if "$@" >/dev/null 2>&1; then echo " prête"; return 0; fi; echo -n .; sleep 1; done
  echo " ÉCHEC : le service ne répond pas (voir docker logs)"; exit 1
}

stop() { docker rm -f gf-db gf-auth gf-rest gf-kong >/dev/null 2>&1 || true; }

start() {
  docker network inspect $NET >/dev/null 2>&1 || docker network create $NET >/dev/null
  docker run -d --name gf-db --network $NET -p 54322:5432 \
    -e POSTGRES_PASSWORD=$PW -e JWT_SECRET=$JWT -e JWT_EXP=3600 \
    "${R}supabase/postgres:17.12.0.000" >/dev/null
  attendre "base de données" psql "$DBURL" -qc "select 1"
  # L'image ne fixe pas de mot de passe aux rôles de service.
  psql "${DBURL/postgres:/supabase_admin:}" -q -c "alter role supabase_auth_admin with password '$PW'" -c "alter role authenticator with password '$PW'"
  docker run -d --name gf-auth --network $NET -p 54325:9999 \
    -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1 \
    -e GOTRUE_DB_DRIVER=postgres -e "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:$PW@gf-db:5432/postgres" \
    -e GOTRUE_SITE_URL=$SITE -e "GOTRUE_URI_ALLOW_LIST=$SITE/**" \
    -e GOTRUE_JWT_SECRET=$JWT -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_AUD=authenticated \
    -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role \
    -e GOTRUE_DISABLE_SIGNUP=false -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true \
    "${R}supabase/gotrue:v2.198.0" >/dev/null
  attendre "authentification" curl -sf --noproxy '*' http://127.0.0.1:54325/health
  for f in supabase/migrations/*.sql; do echo "→ $f"; psql "$DBURL" -q -v ON_ERROR_STOP=1 < "$f"; done
  # Administrateur de la plateforme (facultatif) : ADMIN_EMAIL=vous@exemple.fr dev/pile-locale.sh start
  if [ -n "${ADMIN_EMAIL:-}" ]; then echo "select public.admin_designer(:'e');" | psql "$DBURL" -q -v e="$ADMIN_EMAIL" >/dev/null; echo "Administrateur désigné : $ADMIN_EMAIL"; fi
  docker run -d --name gf-rest --network $NET -p 54326:3000 \
    -e "PGRST_DB_URI=postgres://authenticator:$PW@gf-db:5432/postgres" -e PGRST_DB_SCHEMAS=public \
    -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET=$JWT "${R}postgrest/postgrest:v16.5" >/dev/null
  attendre "API" curl -sf --noproxy '*' http://127.0.0.1:54326/
  docker run -d --name gf-kong --network $NET -p 54321:8000 \
    -e KONG_DATABASE=off -e KONG_DECLARATIVE_CONFIG=/kong.yml -v "$PWD/dev/kong.yml:/kong.yml:ro" "${R}kong:2.8.1" >/dev/null
  attendre "passerelle" curl -sf --noproxy '*' http://127.0.0.1:54321/auth/v1/health
  jeton() {  # jeton <rôle> : JWT signé avec le secret local
    node -e '
      const c=require("crypto"),b=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
      const d=b({alg:"HS256",typ:"JWT"})+"."+b({role:process.argv[2],iss:"gestion-dev",exp:4102444800});
      console.log(d+"."+c.createHmac("sha256",process.argv[1]).update(d).digest("base64url"))' "$JWT" "$1"
  }
  printf 'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nNEXT_PUBLIC_SUPABASE_ANON_KEY=%s\n' "$(jeton anon)" > .env.local
  # Clé de chiffrement des IBAN, propre à cette machine de développement.
  printf 'CLE_CHIFFREMENT=%s\n' "$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')" >> .env.local
  printf 'COURRIELS_DOSSIER=.courriels\n' >> .env.local
  # Synchronisation bancaire : identifiants de PARTIE DE TEST et banque simulée (jamais l'agrégateur réel en développement).
  node -e 'const {generateKeyPairSync}=require("crypto");const k=generateKeyPairSync("rsa",{modulusLength:2048}).privateKey.export({type:"pkcs8",format:"pem"});console.log("ENABLE_BANKING_APP_ID=application-de-test\nENABLE_BANKING_API_URL=http://127.0.0.1:54399\nENABLE_BANKING_CLE_PRIVEE=\""+k.trim().replace(/\n/g,"\\n")+"\"")' >> .env.local
  # Liaison avec Signabail et Constatio : secrets de test, propres à cette machine.
  printf 'SIGNABAIL_WEBHOOK_SECRET=secret-signabail-de-developpement\nCONSTATIO_WEBHOOK_SECRET=secret-constatio-de-developpement\n' >> .env.local
  # Passage quotidien des relances automatiques : clé de service et secret d'appel, propres à cette machine.
  printf 'SUPABASE_SERVICE_ROLE_KEY=%s\nCRON_SECRET=secret-local-de-developpement\n' "$(jeton service_role)" >> .env.local
  echo "Pile locale prête. Variables écrites dans .env.local ; lancez « npm run dev »."
}

case "${1:-start}" in
  start) stop; start ;;
  stop)  stop ;;
  reset) stop; start ;;
  *) echo "usage : $0 start|stop|reset"; exit 1 ;;
esac
