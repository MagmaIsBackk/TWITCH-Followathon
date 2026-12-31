# Installer Followathon sur Windows

Ce guide part de zéro et ne demande aucune connaissance en programmation. Une seule personne, l'organisateur, installe l'application. Ses amis n'ont besoin que d'un navigateur et d'OBS.

Les étapes 1 à 4 suffisent pour essayer seul sur votre PC. Les étapes 5 et 6 permettent à vos amis de se connecter depuis Internet.

## 1. Télécharger le projet

1. Sur la [page du projet](https://github.com/MagmaIsBackk/TWITCH-Followathon), cliquez sur **Code**, puis **Download ZIP**.
2. Faites un clic droit sur le ZIP, puis **Extraire tout**.

Vous n'avez pas besoin d'installer Node.js ni Git : `lancer.bat` s'occupe de ce qui manque.

## 2. Créer l'application Twitch

1. Activez la double authentification sur votre compte Twitch, puis ouvrez la [console développeur](https://dev.twitch.tv/console/apps).
2. Enregistrez une application :

| Champ | Valeur |
| --- | --- |
| Nom | Un nom unique, par exemple `Subathon de VotrePseudo` |
| URL de redirection OAuth | `https://localhost` |
| Catégorie | Au choix, adaptée à un outil de stream |
| Type de client | **Publique** |

3. Copiez le **Client ID**. Vous n'avez pas besoin de Client Secret.

Vos amis n'ont pas d'application à créer.

## 3. Lancer le serveur

1. Double-cliquez sur **`lancer.bat`** dans le dossier extrait. Si Windows affiche un avertissement, vérifiez que le fichier vient bien de la page du projet avant de continuer.
2. Si Node.js 24 manque, la fenêtre propose de l'installer avec winget, l'outil officiel de Windows. Tapez `O`, puis Entrée, et acceptez les demandes de Windows. Si winget est absent, installez **Node.js 24 ou plus** depuis [nodejs.org](https://nodejs.org), puis relancez `lancer.bat`.
3. Au premier lancement, le fichier `.env` s'ouvre dans le Bloc-notes. Collez votre Client ID juste après `TWITCH_CLIENT_ID=`.
4. Copiez aussi la valeur de `SETUP_KEY` : elle sert à l'étape suivante.
5. Enregistrez, puis fermez le Bloc-notes. Le serveur démarre. Si le Client ID est resté vide, la fenêtre vous prévient et propose de rouvrir le fichier.

Laissez la fenêtre noire ouverte : la fermer arrête le serveur.

## 4. Connecter votre chaîne

1. Ouvrez <http://localhost:3000>.
2. Collez la valeur de `SETUP_KEY`, puis cliquez sur **Déverrouiller la connexion**.
3. Cliquez sur **Se connecter avec Twitch**, puis saisissez le code affiché sur [twitch.tv/activate](https://www.twitch.tv/activate).
4. Gardez la page ouverte : le dashboard apparaît après l'autorisation.

Dans OBS, ajoutez une source **Navigateur** avec l'URL `http://localhost:3000/overlay`, en **1000 × 400**. Envoyez **5 Gifts** depuis le studio de test : le timer doit gagner 25 minutes. Réinitialisez-le ensuite avant le vrai live.

## 5. Ouvrir l'accès à vos amis

Cette étape est inutile si vous restez seul sur votre PC. Pour choisir entre IP locale, IP publique et VPS, lisez [Localhost, IP publique ou VPS](RESEAU.md).

> [!WARNING]
> Cette méthode rend votre PC joignable depuis Internet, en HTTP non chiffré, et vos amis verront votre adresse IP publique. Pour un usage durable, préférez un [VPS avec HTTPS](GUIDE.md#installation-sur-vps-linux).

**a. Relevez vos adresses.** Votre IP publique s'affiche sur l'interface de votre box. Pour l'IP locale du PC, tapez `ipconfig` dans un terminal et notez l'**Adresse IPv4** (souvent `192.168.x.x`).

**b. Modifiez `.env`** avec votre IP publique :

```dotenv
APP_URL=http://VOTRE_IP_PUBLIQUE:3000
HOST=0.0.0.0
```

**c. Redirigez le port dans votre box** (rubrique NAT/PAT ou redirection de port) :

| Champ | Valeur |
| --- | --- |
| Port interne et externe | `3000` |
| Protocole | `TCP` |
| Équipement | L'IP locale de votre PC |

Réservez aussi cette IP locale à votre PC dans les réglages DHCP.

**d. Autorisez le port dans Windows.** Ouvrez PowerShell en tant qu'administrateur :

```powershell
New-NetFirewallRule -DisplayName "Followathon TCP 3000" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3000 -Profile Any
```

**e. Relancez `lancer.bat`**, puis testez avec un téléphone en 4G/5G, Wi-Fi désactivé : `http://VOTRE_IP_PUBLIQUE:3000/healthz` doit afficher `{"ok":true}`.

Après l'événement, supprimez la redirection dans la box et la règle du pare-feu :

```powershell
Remove-NetFirewallRule -DisplayName "Followathon TCP 3000"
```

## 6. Inviter vos amis

1. Copiez le **lien d'invitation** du dashboard et envoyez-le en privé.
2. Chaque ami ouvre le lien, clique sur **Rejoindre avec ma chaîne Twitch** et saisit son code sur Twitch.
3. Chacun ajoute `http://VOTRE_IP_PUBLIQUE:3000/overlay` comme source **Navigateur** dans OBS.

Tous les membres peuvent piloter le timer et modifier les règles. Seul l'organisateur peut inviter ou retirer une chaîne.

## En cas de problème

| Problème | Solution |
| --- | --- |
| Node.js n'est pas détecté après son installation | Redémarrez le PC, puis relancez `lancer.bat`. |
| L'installation a été interrompue | Relancez `lancer.bat` : elle reprend toute seule. |
| `EADDRINUSE` | Le port 3000 est déjà pris : fermez l'autre fenêtre du serveur. |
| « Première installation : ajoutez TWITCH_CLIENT_ID… » | Vérifiez `TWITCH_CLIENT_ID` dans `.env`, puis relancez. |
| Une modification de `.env` est sans effet | Fermez la fenêtre du serveur et relancez `lancer.bat`. |
| Le site ne s'ouvre pas depuis la 4G/5G | Vérifiez la redirection de port, le pare-feu et `HOST=0.0.0.0`. |
| Tout semble correct, mais rien ne passe | Votre opérateur partage peut-être votre IP (CGNAT) : utilisez un VPS. |
| Le lien ne marche plus le lendemain | Votre IP publique a changé : corrigez `APP_URL`, relancez et renvoyez le lien. |

Pendant le subathon, votre PC doit rester allumé, sans mise en veille. Twitch ne renvoie pas les événements perdus pendant une coupure.

D'autres cas sont décrits dans le [guide technique](GUIDE.md#dépannage).
