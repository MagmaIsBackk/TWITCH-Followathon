#!/usr/bin/env bash
# Essai de lancer.sh sans Node.js installé. Prévu pour l'intégration continue :
# ne pas lancer dans un dossier déjà configuré.
set -eu
cd "$(dirname "$0")/.."
if command -v node >/dev/null 2>&1; then echo "Node.js est déjà présent : essai sans valeur."; exit 1; fi
if [ -f .env ]; then echo ".env existe déjà : essai annulé."; exit 1; fi
if ! command -v curl >/dev/null 2>&1; then
  apt-get update -qq && apt-get install -y -qq curl ca-certificates >/dev/null
fi

# Réponses : accepter Node.js, puis donner un Client ID factice.
printf 'O\nclientidfactice\n' | bash lancer.sh > lancement.log 2>&1 &
serveur=$!
for _ in $(seq 180); do
  if curl -fs http://localhost:3000/healthz; then
    echo
    curl -fsS -o /dev/null http://localhost:3000/
    curl -fsS -o /dev/null http://localhost:3000/overlay
    grep -q '^TWITCH_CLIENT_ID=clientidfactice' .env
    test -x .node/bin/node
    echo "Installation complète réussie avec Node.js $(.node/bin/node --version)."
    kill "$serveur" 2>/dev/null || true
    exit 0
  fi
  kill -0 "$serveur" 2>/dev/null || break
  sleep 1
done
cat lancement.log
exit 1
