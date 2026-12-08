#!/usr/bin/env bash
# Creates realm "thingsvu" and confidential client "thingsvu" in a dev/CI Keycloak.
# Idempotent: existing realm or client is left as is. Dev/CI only.
set -euo pipefail

KC_URL="${KEYCLOAK_ADMIN_BASE_URL:-http://localhost:8081}"
KC_USER="${KEYCLOAK_ADMIN_USERNAME:-admin}"
KC_PASS="${KEYCLOAK_ADMIN_PASSWORD:-adminpassword}"
REALM="${KEYCLOAK_REALM:-thingsvu}"
CLIENT_ID="${KEYCLOAK_CLIENT_ID:-thingsvu}"
CLIENT_SECRET="${KEYCLOAK_CLIENT_SECRET:?set KEYCLOAK_CLIENT_SECRET}"
APP_URL="${APP_BASE_URL:-http://demo.localhost:3000}"
WEB_URL="${WEB_BASE_URL:-http://demo.localhost:4200}"

for _ in $(seq 1 60); do
  curl -sf -o /dev/null "$KC_URL/realms/master" && break
  sleep 2
done

TOKEN=$(curl -sf "$KC_URL/realms/master/protocol/openid-connect/token" \
  --data-urlencode grant_type=password --data-urlencode client_id=admin-cli \
  --data-urlencode "username=$KC_USER" --data-urlencode "password=$KC_PASS" \
  | sed -E 's/.*"access_token":"([^"]+)".*/\1/')

post() {
  local code
  code=$(curl -s -o /tmp/kc-resp -w '%{http_code}' -X POST "$KC_URL/admin/realms$1" \
    -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d "$2")
  case "$code" in
    201) echo "created $3" ;;
    409) echo "$3 exists" ;;
    *) echo "failed to create $3: $code $(cat /tmp/kc-resp)" >&2; exit 1 ;;
  esac
}

post "" "{\"realm\":\"$REALM\",\"enabled\":true}" "realm $REALM"
post "/$REALM/clients" "{
  \"clientId\":\"$CLIENT_ID\",\"enabled\":true,\"publicClient\":false,
  \"secret\":\"$CLIENT_SECRET\",\"standardFlowEnabled\":true,
  \"directAccessGrantsEnabled\":false,
  \"redirectUris\":[\"$APP_URL/api/v1/auth/callback\"],
  \"webOrigins\":[\"$WEB_URL\"],
  \"attributes\":{\"post.logout.redirect.uris\":\"$WEB_URL/*\"}
}" "client $CLIENT_ID"
