<div align="center">

# ⏱️ Twitch Followathon

**Le timer de subathon Twitch partagé entre plusieurs chaînes, avec overlay OBS.**

Chaque follow, sub, gift ou bits sur n'importe quelle chaîne du groupe<br>
ajoute du temps pour tout le monde, en direct dans OBS.

[![Tests](https://github.com/MagmaIsBackk/TWITCH-Followathon/actions/workflows/tests.yml/badge.svg)](https://github.com/MagmaIsBackk/TWITCH-Followathon/actions/workflows/tests.yml)
[![Licence MIT](https://img.shields.io/badge/licence-MIT-B8F56A)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-24+-5FA04E?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-087EA4?logo=react&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-intégré-003B57?logo=sqlite&logoColor=white)
![Twitch EventSub](https://img.shields.io/badge/Twitch-EventSub-9146FF?logo=twitch&logoColor=white)

**Français** · [English](README.en.md)

[Démarrage](#-démarrage-rapide) · [Règles](#-règles-par-défaut) · [OBS](#-ajouter-le-timer-dans-obs) · [Tuto Windows](docs/INSTALLATION-WINDOWS.md) · [Tuto Linux](docs/INSTALLATION-LINUX.md) · [Guide technique](docs/GUIDE.md)

<img src="docs/images/accueil.png" alt="Page d'accueil de Followathon" width="850">

</div>

## ✨ Fonctionnalités

- 👥 **Subathon groupé** : jusqu'à 20 chaînes alimentent le même compteur.
- 🔗 **Invitation par lien** : chaque ami connecte sa chaîne avec un simple code Twitch.
- 🎛️ **Dashboard en direct** : démarrer, mettre en pause, ajouter ou retirer du temps, consulter l'historique.
- 🎥 **Overlay OBS transparent** : une seule URL pour tous, avec une animation à chaque événement.
- ⚙️ **Règles configurables** : durée par type d'événement, durée initiale et plafond.
- 🧪 **Studio de test** : simulez un follow, des gifts ou des bits avant le live.
- 💾 **Timer persistant** : il survit à la fermeture du navigateur et au redémarrage du serveur.
- 🔒 **Tokens chiffrés** : les accès Twitch sont stockés en AES-256-GCM et jamais envoyés au navigateur.

<div align="center">
<img src="docs/images/dashboard.png" alt="Dashboard : timer, commandes et règles Twitch" width="850">
</div>

## 🚀 Démarrage rapide

Une seule personne installe l'application ; ses amis n'ont besoin que d'un navigateur et d'OBS.

### 1. Préparer

Créez une application dans la [console Twitch](https://dev.twitch.tv/console/apps) : type **Publique**, URL de redirection `https://localhost`. Copiez son **Client ID**.

Vous n'avez rien d'autre à installer : les scripts de lancement proposent d'installer [Node.js 24](https://nodejs.org) s'il manque.

### 2. Lancer

Cliquez sur **Code → Download ZIP**, puis extrayez le dossier.

**Windows :** double-cliquez sur `lancer.bat`. Collez votre Client ID après `TWITCH_CLIENT_ID=` quand le Bloc-notes s'ouvre, enregistrez et fermez-le. [Guide Windows](docs/INSTALLATION-WINDOWS.md)

**Linux (et macOS) :** ouvrez un terminal dans le dossier, puis tapez la commande ci-dessous. Collez votre Client ID quand le script le demande. [Guide Linux](docs/INSTALLATION-LINUX.md)

```sh
bash lancer.sh
```

<details>
<summary><b>Installation manuelle</b>, avec Git et Node.js 24 ou plus déjà installés</summary>

```sh
git clone https://github.com/MagmaIsBackk/TWITCH-Followathon.git
cd TWITCH-Followathon
npm ci
npm run setup      # crée .env et ses clés secrètes
```

Renseignez `TWITCH_CLIENT_ID` dans `.env`, puis :

```sh
npm run build
npm start
```

</details>

### 3. Se connecter

1. Ouvrez <http://localhost:3000>.
2. Saisissez la valeur de `SETUP_KEY`, qui se trouve dans `.env`.
3. Connectez votre chaîne avec le code affiché.
4. Ajoutez l'[overlay dans OBS](#-ajouter-le-timer-dans-obs) et essayez le studio de test.

### 4. Inviter ses amis

Au départ, l'application tourne en **localhost** : elle n'est accessible que sur votre PC. C'est suffisant pour un followathon seul, car votre chaîne Twitch se connecte normalement.

Pour un followathon entre amis, il vous faut de préférence une **adresse IP publique, idéalement fixe**, afin qu'ils puissent se connecter. Vous pouvez commencer en localhost et leur ouvrir l'accès plus tard, en gardant votre chaîne, votre timer et vos règles.

👉 **[Localhost, IP publique ou VPS : que choisir ?](docs/RESEAU.md)**

Ensuite, suivez le guide qui vous correspond :

- 🏠 **[Votre PC Windows](docs/INSTALLATION-WINDOWS.md)** : guide pas à pas pour débutants, avec la box et le pare-feu.
- 🐧 **[Votre PC Linux](docs/INSTALLATION-LINUX.md)** : la même chose sous Linux.
- ☁️ **[Un VPS Linux](docs/GUIDE.md#installation-sur-vps-linux)** : avec Nginx et HTTPS, recommandé pour un usage durable.

Envoyez-leur ensuite le lien d'invitation du dashboard.

## ⏳ Règles par défaut

| Événement | Temps ajouté |
| --- | ---: |
| 💜 Follow | **+1 min** |
| ⭐ Sub Tier 1 | **+5 min** |
| ⭐ Sub Tier 2 | **+10 min** |
| ⭐ Sub Tier 3 | **+20 min** |
| 🔁 Resub | **+5 min** |
| 🎁 Gift, par sub offert | **+5 min** |
| 💎 100 Bits (proportionnel) | **+1 min** |

Le timer démarre à **48 h**, avec un plafond de **72 h**. Tout se modifie dans le dashboard.

## 🎥 Ajouter le timer dans OBS

1. Ajoutez une source **Navigateur**.
2. URL : `http://localhost:3000/overlay` sur le PC qui héberge, ou `<APP_URL>/overlay` chez vos amis.
3. Taille conseillée : **1000 × 400**.

Le fond est transparent et aucune connexion Twitch n'est nécessaire dans OBS.

<div align="center">
<img src="docs/images/overlay.png" alt="Overlay OBS : timer et alerte de gift subs" width="600">
</div>

## 🧩 Fonctionnement

```mermaid
flowchart LR
    A[Chaîne 1] --> E[Twitch EventSub]
    B[Chaîne 2] --> E
    C[Chaîne N] --> E
    E -->|WebSocket| S[Serveur Followathon]
    S <--> D[(SQLite)]
    S <-->|Temps réel| P[Dashboard]
    S -->|Temps réel| O[Overlays OBS]
```

Le serveur est la seule source de vérité du timer. Un même événement reçu deux fois n'est compté qu'une seule fois.

> [!WARNING]
> Le serveur doit rester allumé pendant tout le subathon : Twitch ne renvoie pas les événements perdus pendant une coupure.

## 🛠️ Développement

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Lancer en mode développement |
| `npm run check` | Vérifier les types |
| `npm test` | Lancer les tests serveur |
| `npm run test:browser` | Lancer le test Chromium (après `npx playwright install chromium`) |
| `npm run build` | Compiler l'interface |

```text
server/    API, timer, SQLite, connexion Twitch
src/       Dashboard et overlay (React)
shared/    Types et règles communes
tests/     Tests serveur et navigateur
deploy/    Configuration Nginx
docs/      Guide technique et images
```

## 🔐 Sécurité

- Ne partagez jamais `.env` ni le dossier `data/`. Les deux sont exclus de Git.
- Envoyez le lien d'invitation en privé : toute personne qui l'a peut rejoindre le groupe.
- Préférez HTTPS pour un usage durable : en HTTP, les sessions ne sont pas chiffrées.

## 📚 Documentation

- [Installation Windows](docs/INSTALLATION-WINDOWS.md) : héberger sur son PC, étape par étape.
- [Installation Linux](docs/INSTALLATION-LINUX.md) : la même chose sur un PC Linux.
- [Localhost, IP publique ou VPS](docs/RESEAU.md) : choisir comment ouvrir l'accès à ses amis.
- [Guide technique](docs/GUIDE.md) : variables d'environnement, VPS, sauvegardes, EventSub et dépannage.

## 💬 Aide et contributions

Un bug ou une idée ? [Ouvrez une issue](https://github.com/MagmaIsBackk/TWITCH-Followathon/issues). Ne publiez jamais le contenu de votre `.env`.

## 📄 Licence

[MIT](LICENSE) : vous pouvez utiliser, modifier et partager ce projet librement, en conservant la mention de licence.

---

<div align="center">

Si le projet vous sert, une ⭐ aide d'autres streamers à le trouver.

<sub>Projet indépendant, non affilié à Twitch ni à OBS.</sub>

</div>
