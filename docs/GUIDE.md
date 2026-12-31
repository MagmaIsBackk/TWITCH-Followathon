# Guide technique de Followathon

**Plusieurs chaînes Twitch, un seul timer.** Chaque follow, sub, gift ou bits sur n’importe quelle chaîne du groupe ajoute du temps pour tout le monde. Tous les streamers mettent la même URL d’overlay dans OBS.

- **L’organisateur** héberge l’application sur son PC (ou un VPS), la réserve avec `SETUP_KEY`, et obtient un **lien d’invitation** dans le dashboard.
- **Chaque ami** ouvre le lien, clique « Rejoindre avec ma chaîne Twitch » et tape le code affiché sur twitch.tv/activate. Chaque chaîne a sa propre connexion EventSub.
- Tous les membres ont accès au dashboard (timer, tests, configuration). Seul l’organisateur invite, renouvelle le lien ou retire une chaîne. Un membre peut quitter le groupe.
- La connexion Twitch utilise le **Device Code Flow** : aucune URL de redirection, donc pas besoin de HTTPS ni de nom de domaine.

## Héberger sur son PC Windows

**Guide détaillé pas à pas : [INSTALLATION-WINDOWS.md](INSTALLATION-WINDOWS.md).**

1. Double-cliquez sur `lancer.bat`. Il propose d’installer Node.js 24 s’il manque, installe les dépendances et crée `.env`. Fermez ensuite la fenêtre pour arrêter le serveur.
2. Dans `.env` : `TWITCH_CLIENT_ID`, `APP_URL=http://VOTRE_IP_PUBLIQUE:3000`, `HOST=0.0.0.0`. Laissez `TWITCH_CLIENT_SECRET` vide pour un client public.
3. Box : redirigez le port **3000 TCP** (interne et externe) vers ce PC. Donnez au PC une IP fixe (bail DHCP statique) dans la box.
4. Pare-feu Windows : au premier lancement, autorisez Node.js sur les réseaux **privés et publics**.
5. Relancez `lancer.bat`. Sur ce PC, ouvrez http://localhost:3000. Les amis utilisent `APP_URL`.

Le trafic passe en HTTP non chiffré, y compris les sessions de l’application. HTTPS est préférable pour un usage durable, même entre amis. Si l’IP publique change, mettez à jour `APP_URL`, redémarrez, puis renvoyez le lien d’invitation et l’URL de l’overlay.

## Héberger sur son PC Linux

Lancez `bash lancer.sh` dans le dossier du projet. Si Node.js 24 manque, le script propose de le télécharger dans le dossier `.node`, sans sudo. **Guide détaillé pas à pas : [INSTALLATION-LINUX.md](INSTALLATION-LINUX.md).**

## Application Twitch Developer

1. Activez la double authentification Twitch, puis ouvrez la [console développeur](https://dev.twitch.tv/console/apps).
2. Vous pouvez conserver votre application de type **Publique**. URL de redirection OAuth : `https://localhost` (le formulaire l’exige, mais elle n’est pas utilisée par la connexion par code).
3. Copiez le **Client ID** dans `.env` et laissez `TWITCH_CLIENT_SECRET=` vide, puis redémarrez. Les applications confidentielles restent compatibles : dans ce cas uniquement, renseignez leur Client Secret.

Le [Device Code Flow officiel Twitch](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/#device-code-grant-flow) accepte les clients publics sans secret, y compris pour le renouvellement. Le nouveau refresh token est enregistré à chaque renouvellement. Après 30 jours d’inactivité du refresh token public, une nouvelle connexion peut être nécessaire.

## Variables d’environnement

| Variable | Rôle / valeur locale |
| --- | --- |
| `TWITCH_CLIENT_ID` | Client ID fourni par Twitch |
| `TWITCH_CLIENT_SECRET` | Vide pour un client public ; secret côté serveur pour un client confidentiel |
| `SESSION_SECRET` | Secret aléatoire généré par `npm run setup` ; signe les sessions et dérive la clé de chiffrement des tokens |
| `SETUP_KEY` | Code aléatoire de première installation généré par `setup` |
| `APP_URL` | Origine publique, sans chemin ; par exemple `http://VOTRE_IP:3000` ou votre domaine HTTPS |
| `HOST` | `127.0.0.1` ; recommandé derrière Nginx |
| `PORT` | `3000` |
| `DATABASE_PATH` | `./data/followathon.sqlite` |
| `TRUST_PROXY` | `0` localement ; `1` avec exactement le proxy local décrit ci-dessous |

Conservez `SESSION_SECRET` avec vos sauvegardes : sa modification rend les anciens tokens chiffrés illisibles et invalide les cookies. Pour une rotation, déconnectez d’abord Twitch, changez le secret, redémarrez et reconnectez-vous.

## Règles et fonctionnement du timer

Valeurs initiales : 48 heures au compteur, plafond à 72 heures, Follow +1 min, Tier 1 +5 min, Tier 2 +10 min, Tier 3 +20 min, Resub +5 min, Gift +5 min par sub, 100 Bits +1 min.

- **Démarrer / Reprendre** lance le temps actuellement affiché.
- **Pause** fige le temps ; les événements peuvent toujours ajouter du temps.
- **Arrêter** arrête le décompte et conserve le temps restant.
- **Réinitialiser** remet la durée initiale et laisse le timer arrêté.
- **Ajouter / Retirer / Définir** modifie immédiatement le temps. Le temps ne descend jamais sous zéro.
- À zéro, l’état devient **Terminé**. Un événement peut ajouter du temps, mais le redémarrage reste une action explicite.
- Le **temps maximum** plafonne le temps restant, y compris les modifications manuelles. Un événement de +30 min à 71 h 50 avec un plafond de 72 h n’ajoute réellement que 10 min. L’historique conserve montant demandé et montant effectif.
- Désactiver le plafond retire la limite métier ; une borne technique de 365 jours reste appliquée.
- Les **Bits** sont proportionnels : 50 Bits ajoutent 30 secondes avec la règle par défaut. Les subs offerts utilisent la quantité totale, pas le total cumulé historique du donateur.
- La règle Resub est indépendante des tiers. Elle s’applique une fois au message de réabonnement, sans multiplier par les mois cumulés.
- Les tests du studio modifient réellement le timer, mais sont marqués **TEST** dans le journal et les animations.

La base conserve une échéance absolue quand le timer tourne. Fermer le navigateur ou redémarrer le serveur ne remet pas le compteur à zéro ; le temps écoulé pendant l’arrêt est déduit au retour. Une horloge système correctement synchronisée est nécessaire. Le navigateur reçoit un état autoritaire chaque seconde et à chaque modification : il ne décide jamais du temps.

## Twitch OAuth et EventSub

L’intégration actuelle utilise le Device Code Grant OAuth, l’API Helix et EventSub WebSocket, avec une connexion et des tokens distincts par chaîne. Aucun usage de Kraken ou de PubSub.

| Événement | Version | Permission |
| --- | --- | --- |
| `channel.follow` | 2 | `moderator:read:followers` |
| `channel.subscribe` | 1 | `channel:read:subscriptions` |
| `channel.subscription.message` | 1 | `channel:read:subscriptions` |
| `channel.subscription.gift` | 1 | `channel:read:subscriptions` |
| `channel.cheer` | 1 | `bits:read` |

Le broadcaster est son propre modérateur pour le Follow. Aucun accès à l’email, au chat en écriture ou à la gestion de chaîne n’est demandé. L’éligibilité réelle aux abonnements et aux Bits dépend des fonctionnalités accordées à votre chaîne par Twitch ; les erreurs correspondantes ne sont pas masquées.

### Validation et absence de double comptage

Le backend ouvre une connexion **sortante TLS** vers `wss://eventsub.wss.twitch.tv/ws`. Les notifications sont reçues exclusivement sur cette connexion, validées par schéma, rapprochées des abonnements créés, de leur version et de votre chaîne. Il n’existe pas d’endpoint public permettant de poster un faux événement Twitch. Le transport WebSocket n’utilise pas la signature HMAC des webhooks.

L’identifiant `metadata.message_id` possède une contrainte UNIQUE en base. L’ajout de temps et l’écriture de l’événement sont atomiques : une rediffusion du même ID est ignorée même après redémarrage. Les IDs sont conservés avec l’historique, sans expiration automatique.

Les notifications `channel.subscribe` avec `is_gift=true` sont ignorées : seul `channel.subscription.gift.total` crédite les cadeaux. Cette exclusion est nécessaire car des notifications liées à un même cadeau peuvent avoir des IDs différents. Un message de premier mois n’est pas crédité comme Resub.

### Connexion et limitations de livraison

- Les tokens sont chiffrés en AES-256-GCM dans SQLite, jamais exposés au frontend ni aux sockets publics.
- Validation au démarrage et toutes les minutes (plus fréquente que le minimum horaire demandé par Twitch), renouvellement avant expiration et après un 401, avec un seul renouvellement simultané.
- La révocation ferme EventSub, efface les tokens et invalide les sessions admin. « Déconnecter ma chaîne » tente également de révoquer les tokens auprès de Twitch ; une indisponibilité distante est signalée.
- Reconnexion avec délai progressif après rupture, contrôle des keepalives et recréation des abonnements.
- Pour une migration demandée par Twitch, la nouvelle connexion utilise l’URL fournie ; l’ancienne est conservée jusqu’au message de bienvenue, sans recréer les abonnements.
- **Twitch ne rejoue pas les événements perdus pendant une coupure complète.** Le timer reste cohérent mais le temps de ces événements ne peut pas être reconstitué automatiquement. L’historique et les ajouts manuels permettent une correction.
- **Resub :** Twitch envoie `channel.subscription.message` lorsque le viewer partage son message de réabonnement dans le chat. Un renouvellement silencieux n’est pas systématiquement signalé par cet événement.

Références : [OAuth](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/), [validation](https://dev.twitch.tv/docs/authentication/validate-tokens/), [renouvellement](https://dev.twitch.tv/docs/authentication/refresh-tokens/), [types EventSub](https://dev.twitch.tv/docs/eventsub/eventsub-subscription-types/), [transport WebSocket](https://dev.twitch.tv/docs/eventsub/handling-websocket-events/).

## OBS

1. Dans OBS, ajoutez une source **Navigateur / Browser Source**.
2. URL locale : `http://localhost:3000/overlay`. Sur VPS : `https://subathon.example.com/overlay`.
3. Taille conseillée : **1000 × 400**, à adapter à la police et à la durée affichée.
4. Le fond est transparent. Aucune connexion Twitch à effectuer dans OBS.
5. Évitez de désactiver la source quand elle n’est pas visible si vous souhaitez conserver sa connexion.
6. Dans le dashboard, envoyez un Follow ou 5 Gifts de test : le compteur et l’animation se mettent à jour immédiatement.

Le compteur public et les alertes ne contiennent ni tokens, ni sessions, ni configuration des règles. Le compteur des overlays compte les pages `/overlay` connectées, y compris un aperçu ouvert dans un navigateur : il ne peut pas distinguer OBS d’un navigateur classique. En cas de coupure du serveur, l’overlay affiche « Reconnexion… » et retrouve le bon état au retour. Les animations sont temporaires et ne sont pas rejouées après une reconnexion ; les alertes rapprochées sont mises en file (50 maximum côté navigateur).

## Installation sur VPS Linux

Exemple pour Ubuntu/Debian, sur un VPS vierge (x64 ou arm64). Connectez-vous avec un utilisateur non-root qui peut utiliser `sudo`.

### Installer Node.js 24

Si `node --version` affiche déjà `v24` ou plus, passez à l’étape suivante. Sinon, ces commandes installent la version officielle de nodejs.org dans `/usr/local` :

```sh
sudo apt update
sudo apt install -y curl ca-certificates git
cd "$(mktemp -d)"
ARCH=$(dpkg --print-architecture | sed 's/amd64/x64/')
curl -fsSO https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt
FICHIER=$(grep -o "node-v24[0-9.]*-linux-$ARCH.tar.gz" SHASUMS256.txt)
curl -fO "https://nodejs.org/dist/latest-v24.x/$FICHIER"
grep " $FICHIER\$" SHASUMS256.txt | sha256sum -c -
```

La dernière ligne doit se terminer par `OK` ou `Réussi`. Sinon, arrêtez-vous et recommencez le téléchargement. Continuez ensuite dans le même terminal :

```sh
sudo tar -xzf "$FICHIER" -C /usr/local --strip-components=1 --no-same-owner
hash -r
node --version
```

### Installer le projet

Le projet est placé dans `/srv/followathon` (adaptez le chemin à votre installation).

```sh
sudo mkdir -p /srv/followathon
sudo chown "$USER": /srv/followathon
git clone https://github.com/MagmaIsBackk/TWITCH-Followathon.git /srv/followathon
cd /srv/followathon
npm ci
npm run setup
nano .env
```

Dans `.env`, renseignez les identifiants Twitch, puis :

```dotenv
APP_URL=https://subathon.example.com
HOST=127.0.0.1
PORT=3000
TRUST_PROXY=1
```

Gardez les deux secrets générés. Faites pointer le DNS du domaine vers le VPS.

```sh
chmod 600 .env
npm test
npm run build
sudo npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

Exécutez ensuite **la commande sudo affichée par `pm2 startup`**, puis `pm2 save` à nouveau. Le fichier fourni utilise un seul processus : ne lancez pas plusieurs instances ni le mode cluster, qui créeraient plusieurs connexions Twitch pour la même chaîne. [Démarrage automatique PM2](https://pm2.keymetrics.io/docs/usage/startup/).

Commandes d’exploitation :

```sh
pm2 status
pm2 logs followathon --lines 100
pm2 restart followathon --update-env
```

### Nginx, HTTPS et ports

```sh
sudo apt update
sudo apt install nginx certbot python3-certbot-nginx
sudo cp deploy/nginx.conf /etc/nginx/sites-available/followathon
sudo nano /etc/nginx/sites-available/followathon
```

Remplacez `subathon.example.com` par votre domaine. Activez le site si le lien n’existe pas déjà :

```sh
sudo ln -s /etc/nginx/sites-available/followathon /etc/nginx/sites-enabled/followathon
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d subathon.example.com
```

Choisissez la redirection vers HTTPS. Le proxy transmet les WebSockets et réécrit les en-têtes de proxy ; `TRUST_PROXY=1` suppose que le port Node n’est pas accessible directement depuis Internet.

Si UFW est utilisé, autorisez d’abord votre port SSH réel pour ne pas perdre l’accès au serveur (la règle ci-dessous suppose OpenSSH sur son port standard), puis HTTP/HTTPS :

```sh
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw status
```

Ouvrez aussi **80 et 443 TCP** dans le pare-feu du fournisseur VPS. Le port **3000 reste local**. Autorisez les connexions sortantes DNS et HTTPS/WSS vers Twitch. EventSub WebSocket ne nécessite aucun port entrant supplémentaire. Activez le pare-feu selon votre politique serveur après avoir vérifié les règles SSH. Vérifiez ensuite `https://votre-domaine/healthz` et connectez Twitch depuis l’accueil.

### Mise à jour et sauvegarde

Pour mettre à jour les fichiers de code : sauvegardez d’abord, installez les dépendances avec `npm ci`, exécutez les tests et le build, puis `pm2 restart followathon`. Ne remplacez pas `.env` ni `data/`.

Sauvegarde simple cohérente (arrêt temporaire de la réception Twitch) :

```sh
pm2 stop followathon
tar -czf followathon-backup.tar.gz .env data
chmod 600 followathon-backup.tar.gz
pm2 start followathon
```

Stockez l’archive hors du répertoire servi par Nginx et de façon protégée. Pour restaurer, arrêtez le processus puis restaurez **ensemble** `.env` et `data/`. Une copie brute du fichier SQLite pendant que le serveur tourne peut oublier le journal WAL : préférez l’arrêt ci-dessus ou l’API de sauvegarde SQLite.

## Tests et validation

```sh
npm test
npm run check
npm run build
npx playwright install chromium
npm run test:browser
```

Les tests serveur couvrent les durées, pause/reprise, zéro, plafond, quantité de Gifts, Bits proportionnels, persistance après réouverture SQLite, rollback transactionnel, déduplication, chiffrement, refresh concurrent, révocation, OAuth, CSRF, routes privées et propagation Socket.IO. Des sockets Twitch simulés vérifient abonnements, arrivée précoce d’une notification, migration et reconnexion complète.

Le test Chromium démarre un serveur isolé sur `127.0.0.1:3198`, avec une base en mémoire et Twitch simulé **uniquement dans le test**. Il parcourt l’installation et OAuth, envoie 5 Gifts depuis le dashboard et vérifie +25 min dans une deuxième page overlay, contrôle pause/reprise, persistance de la configuration, historique, transparence et largeur mobile. Les captures sont dans `test-results/` (ignoré par Git).

Ces tests n’utilisent pas votre compte réel. Après configuration de vos identifiants, validez OAuth et la réception d’un véritable événement sur votre chaîne via **Tester la connexion**, puis observez le journal et OBS.

## Architecture et fichiers

```text
followathon/
├── server/
│   ├── index.ts           # démarrage, Vite local / assets compilés
│   ├── app.ts             # sessions, OAuth, routes admin, Socket.IO
│   ├── env.ts             # validation de l’environnement
│   ├── schema.ts          # validation de la configuration
│   ├── store.ts           # SQLite, sessions, transactions, historique
│   ├── timer.ts           # source de vérité du timer et règles
│   ├── twitch.ts          # tokens, chiffrement, Helix, refresh, révocation
│   └── eventsub.ts        # abonnements, événements, reconnexions
├── src/
│   ├── App.tsx            # accueil, dashboard, configuration, historique
│   ├── Overlay.tsx        # overlay indépendant chargé à la demande
│   ├── live.ts            # synchronisation et file d’animations
│   ├── api.ts             # client HTTP avec CSRF
│   ├── main.tsx
│   └── style.css          # thème responsive, polices auto-hébergées
├── shared/model.ts       # types communs, règles initiales, format HH:MM:SS
├── tests/                # tests serveur et navigateur
├── scripts/setup.mjs     # création locale des secrets
├── deploy/nginx.conf
├── ecosystem.config.cjs
├── .env.example
├── lancer.bat            # installation et lancement Windows
├── lancer.sh             # installation et lancement Linux et macOS
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── docs/                 # guides et images
└── README.md
```

La couche SQL est regroupée dans `store.ts`. Un passage à PostgreSQL/MySQL demandera un adaptateur de dépôt et de sessions, puis des services asynchrones avec les mêmes garanties transactionnelles et une contrainte UNIQUE sur l’ID d’événement. Cette version ne prétend pas supporter plusieurs processus distribués.

## Dépannage

- **« Première installation : ajoutez TWITCH_CLIENT_ID… »** : renseignez `TWITCH_CLIENT_ID` dans `.env`, puis redémarrez.
- **Le code Twitch ne marche pas** : il expire après 30 minutes. Cliquez à nouveau sur « Se connecter avec Twitch ». Un ami qui n’est pas encore dans le groupe doit passer par le lien d’invitation.
- **Erreur 403 à chaque action** : ouvrez l’origine exacte de `APP_URL`, vérifiez HTTPS et les en-têtes du proxy puis reconnectez-vous.
- **EventSub partiel** : consultez l’erreur de chaque type, les scopes et les fonctionnalités de la chaîne. Cliquez à nouveau sur « Se connecter avec Twitch » après correction.
- **OBS en attente** : ouvrez `/overlay` dans OBS et vérifiez que le proxy laisse passer Socket.IO. Une page fermée n’est pas comptée.
- **401 / session expirée** : reconnectez-vous avec le compte propriétaire ; une révocation Twitch invalide volontairement les sessions.
- **Timer terminé** : ajoutez ou définissez du temps, puis démarrez-le explicitement.
- **Node ne reconnaît pas `node:sqlite`** : utilisez Node 24+.
- **Changer de chaîne propriétaire** : utilisez une autre installation/base vierge. La déconnexion ne libère volontairement pas le propriétaire existant.

Le dashboard et les mutations sont protégés, mais l’overlay et ses alertes sont publics par conception. Aucune permission d’écriture n’est accordée à ses sockets.
