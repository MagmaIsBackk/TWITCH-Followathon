#!/usr/bin/env bash
# Installe ce qui manque, puis lance Followathon (Linux et macOS).
# Utilisation : bash lancer.sh
set -u

NODE_URL="https://nodejs.org/dist"
TEMPORAIRE=""

echec() {
  printf '\n%s\n' "$*" >&2
  exit 1
}

nettoyer() {
  if [ -n "$TEMPORAIRE" ]; then rm -rf "$TEMPORAIRE"; fi
}
trap nettoyer EXIT
trap 'exit 130' INT TERM

# Pose une question ; seule une réponse O ou o vaut oui.
confirmer() {
  local reponse=""
  printf '%s (O/N) : ' "$1"
  read -r reponse || true
  case "$reponse" in [oO] | [oO][uU][iI]) return 0 ;; *) return 1 ;; esac
}

node_ok() {
  command -v npm >/dev/null 2>&1 &&
    node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' >/dev/null 2>&1
}

telecharger() { # adresse, fichier
  if command -v curl >/dev/null 2>&1; then
    curl -fL --proto '=https' --retry 2 -o "$2" "$1"
  else
    wget -O "$2" "$1"
  fi
}

empreinte() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d ' ' -f 1
  else
    shasum -a 256 "$1" | cut -d ' ' -f 1
  fi
}

installer_node() {
  local systeme architecture archive version attendue obtenue

  case "$(uname -s)" in
    Linux) systeme=linux ;;
    Darwin) systeme=darwin ;;
    *) echec "Système non pris en charge. Installez Node.js 24 ou plus : https://nodejs.org" ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64) architecture=x64 ;;
    aarch64 | arm64) architecture=arm64 ;;
    *) echec "Processeur $(uname -m) non pris en charge : il faut un système 64 bits (x64 ou arm64)." ;;
  esac
  if [ "$systeme" = linux ] && ls /lib/ld-musl-* >/dev/null 2>&1; then
    echec "Alpine et les systèmes musl ne sont pas pris en charge par ce script. Installez Node.js 24 et npm avec votre gestionnaire de paquets."
  fi

  echo "Node.js 24 ou plus est nécessaire, mais il est absent, incomplet ou trop ancien."
  echo "Ce script peut télécharger la version officielle depuis nodejs.org."
  echo "Elle sera placée dans le dossier .node du projet, sans sudo et sans modifier votre système."
  confirmer "Télécharger Node.js 24 maintenant ?" ||
    echec "Installez Node.js 24 ou plus depuis https://nodejs.org, puis relancez : bash lancer.sh"

  command -v curl >/dev/null 2>&1 || command -v wget >/dev/null 2>&1 ||
    echec "Il manque curl ou wget. Sur Ubuntu ou Debian : sudo apt install curl"
  command -v sha256sum >/dev/null 2>&1 || command -v shasum >/dev/null 2>&1 ||
    echec "Il manque sha256sum ou shasum pour vérifier le téléchargement."
  command -v tar >/dev/null 2>&1 || echec "Il manque tar. Installez-le, puis relancez."

  TEMPORAIRE="$(mktemp -d "$PWD/.node-tmp.XXXXXX")" || echec "Impossible d'écrire dans le dossier du projet."
  telecharger "$NODE_URL/latest-v24.x/SHASUMS256.txt" "$TEMPORAIRE/SHASUMS256.txt" ||
    echec "Téléchargement impossible. Vérifiez votre connexion Internet, puis relancez."

  read -r attendue archive < <(grep -E "^[0-9a-f]{64}  node-v24\.[0-9]+\.[0-9]+-$systeme-$architecture\.tar\.gz\$" "$TEMPORAIRE/SHASUMS256.txt") ||
    echec "Version de Node.js introuvable pour $systeme-$architecture."
  version="${archive#node-}"
  version="${version%%-*}"

  echo "Téléchargement de Node.js $version..."
  telecharger "$NODE_URL/$version/$archive" "$TEMPORAIRE/$archive" ||
    echec "Téléchargement impossible. Vérifiez votre connexion Internet, puis relancez."
  obtenue="$(empreinte "$TEMPORAIRE/$archive")"
  [ "$obtenue" = "$attendue" ] ||
    echec "Le fichier téléchargé est abîmé (empreinte SHA256 incorrecte). Rien n'a été installé. Relancez."
  echo "Empreinte SHA256 vérifiée."

  mkdir "$TEMPORAIRE/node" &&
    tar -xzf "$TEMPORAIRE/$archive" -C "$TEMPORAIRE/node" --strip-components=1 ||
    echec "Extraction impossible. Vérifiez l'espace disque, puis relancez."
  "$TEMPORAIRE/node/bin/node" --version >/dev/null ||
    echec "Node.js 24 ne fonctionne pas sur ce système, sans doute trop ancien. Mettez votre système à jour."
  rm -rf .node
  mv "$TEMPORAIRE/node" .node || echec "Impossible de créer le dossier .node."
  nettoyer
  TEMPORAIRE=""
  echo "Node.js $version est prêt dans le dossier .node."
}

client_id_present() {
  grep -Eq '^TWITCH_CLIENT_ID *=[^0-9A-Za-z#]*[0-9A-Za-z]' .env
}

demander_client_id() {
  local identifiant=""
  echo
  echo "ATTENTION : TWITCH_CLIENT_ID est vide dans le fichier .env."
  echo "Sans Client ID, vous ne pourrez pas connecter votre chaîne Twitch."
  echo "Créez votre application sur https://dev.twitch.tv/console/apps"
  while :; do
    printf 'Collez votre Client ID, ou appuyez sur Entrée pour continuer sans : '
    read -r identifiant || true
    # Retire les espaces et retours chariot copiés par erreur.
    identifiant="$(printf '%s' "$identifiant" | tr -d '[:space:]')"
    case "$identifiant" in
      '')
        printf '\nLe serveur démarre sans Client ID. Relancez bash lancer.sh pour le renseigner.\n'
        return
        ;;
      *[!0-9A-Za-z]*) echo "Un Client ID contient seulement des lettres et des chiffres." ;;
      *) break ;;
    esac
  done
  node -e '
    const fs = require("node:fs");
    const ligne = "TWITCH_CLIENT_ID=" + process.argv[1];
    const texte = fs.readFileSync(".env", "utf8");
    const motif = /^TWITCH_CLIENT_ID *=[^\r\n]*/m;
    fs.writeFileSync(".env", motif.test(texte) ? texte.replace(motif, ligne) : ligne + "\n" + texte);
  ' "$identifiant" || echec "Impossible de modifier .env."
  echo "Client ID enregistré dans .env."
}

cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1
[ -f package.json ] || echec "Les fichiers du projet sont introuvables. Extrayez toute l'archive, puis relancez."

# Node.js : celui du système s'il convient, sinon celui du dossier .node.
if ! node_ok; then
  PATH="$PWD/.node/bin:$PATH"
  export PATH
  hash -r
  if ! node_ok; then
    installer_node
    hash -r
    node_ok || echec "Node.js 24 ne fonctionne pas correctement. Supprimez le dossier .node, puis relancez."
  fi
fi

# npm écrit node_modules/.package-lock.json à la fin d'une installation réussie.
if [ ! -f node_modules/.package-lock.json ] || ! npm ls --depth=0 >/dev/null 2>&1; then
  echo "Installation des dépendances. Cela peut prendre quelques minutes..."
  npm ci --include=dev ||
    echec "L'installation des dépendances a échoué. Vérifiez votre connexion Internet, puis relancez : bash lancer.sh"
fi

if [ ! -f .env ]; then
  npm run setup || echec "Impossible de créer le fichier .env."
fi
client_id_present || demander_client_id

printf '\nConstruction de l'\''interface...\n'
npm run build || echec "La construction a échoué. Supprimez le dossier node_modules, puis relancez : bash lancer.sh"

# Port affiché : variable PORT, sinon .env, sinon 3000.
port="${PORT:-$(sed -n 's/^PORT *= *"\{0,1\}\([0-9][0-9]*\).*/\1/p' .env | tail -n 1)}"

echo
echo "Ouvrez http://localhost:${port:-3000} dans votre navigateur."
echo "Pour afficher la clé de première connexion, dans un autre terminal : grep SETUP_KEY .env"
echo "Appuyez sur Ctrl+C pour arrêter le serveur."
echo
trap - INT TERM
exec npm start
