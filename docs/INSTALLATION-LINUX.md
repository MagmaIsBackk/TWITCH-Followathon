# Installer Followathon sur Linux

Ce guide part de zéro et ne demande aucune connaissance en programmation. Une seule personne, l'organisateur, installe l'application. Ses amis n'ont besoin que d'un navigateur et d'OBS.

Il concerne un **PC Linux de bureau**. Pour un serveur loué, allumé en permanence, suivez plutôt la [section VPS du guide technique](GUIDE.md#installation-sur-vps-linux).

**Il vous faut :**

- un système 64 bits (x64 ou arm64) assez récent : Ubuntu 20.04, Debian 10 ou équivalent, au minimum ;
- une connexion Internet.

Vous n'avez pas besoin d'installer Node.js ni Git : le script s'occupe de ce qui manque. Alpine Linux n'est pas pris en charge par le script.

## 1. Télécharger le projet

1. Sur la [page du projet](https://github.com/MagmaIsBackk/TWITCH-Followathon), cliquez sur **Code**, puis **Download ZIP**.
2. Faites un clic droit sur le ZIP, puis **Extraire ici**.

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

1. Ouvrez le dossier extrait. Faites un clic droit dans une zone vide, puis **Ouvrir dans un terminal**.
2. Tapez cette commande, puis appuyez sur Entrée :

```sh
bash lancer.sh
```

3. Si Node.js 24 manque, le script propose de le télécharger. Tapez `O`, puis Entrée.
4. Collez votre Client ID quand le script le demande (souvent **Ctrl+Maj+V** dans un terminal), puis appuyez sur Entrée.

Le serveur est prêt quand « Followathon disponible » s'affiche. Laissez le terminal ouvert. Pour arrêter le serveur, appuyez sur **Ctrl+C**. Pour le relancer, utilisez la même commande.

> [!NOTE]
> Node.js est téléchargé depuis nodejs.org, puis vérifié avec son empreinte SHA256. Il est placé dans le dossier `.node` du projet. Votre système n'est pas modifié. N'utilisez pas `sudo` pour lancer le script.

## 4. Connecter votre chaîne

1. Affichez votre clé de première connexion. Ouvrez un deuxième terminal dans le même dossier, puis tapez :

```sh
grep SETUP_KEY .env
```

2. Copiez la valeur affichée après `SETUP_KEY=`.
3. Ouvrez <http://localhost:3000>, collez la clé, puis cliquez sur **Déverrouiller la connexion**.
4. Cliquez sur **Se connecter avec Twitch**, puis saisissez le code affiché sur [twitch.tv/activate](https://www.twitch.tv/activate).
5. Gardez la page ouverte : le dashboard apparaît après l'autorisation.

Dans OBS, ajoutez une source **Navigateur** avec l'URL `http://localhost:3000/overlay`, en **1000 × 400**. Envoyez **5 Gifts** depuis le studio de test : le timer doit gagner 25 minutes. Réinitialisez-le ensuite avant le vrai live.

## 5. Ouvrir l'accès à vos amis

Cette étape est inutile si vous restez seul sur votre PC. Pour choisir entre IP locale, IP publique et VPS, lisez [Localhost, IP publique ou VPS](RESEAU.md).

> [!WARNING]
> Avec votre IP publique, votre PC devient joignable depuis Internet, en HTTP non chiffré, et vos amis verront cette adresse.

**a. Relevez vos adresses.** Votre IP publique s'affiche sur l'interface de votre box. Pour l'IP locale du PC, tapez `hostname -I` : c'est souvent la première adresse, du type `192.168.x.x`.

**b. Modifiez `.env`.** Ce fichier est caché. Ouvrez-le avec `nano .env`, puis changez ces deux lignes :

```dotenv
APP_URL=http://VOTRE_IP_PUBLIQUE:3000
HOST=0.0.0.0
```

Dans nano, enregistrez avec **Ctrl+O** puis Entrée, et quittez avec **Ctrl+X**.

**c. Redirigez le port dans votre box** (rubrique NAT/PAT ou redirection de port) : port interne et externe `3000`, protocole `TCP`, vers l'IP locale de votre PC. Réservez aussi cette IP locale dans les réglages DHCP.

**d. Autorisez le port dans le pare-feu**, s'il est actif.

Ubuntu, Debian ou Mint, avec UFW :

```sh
sudo ufw allow 3000/tcp
```

Fedora, avec firewalld (réglage effacé au redémarrage du PC) :

```sh
sudo firewall-cmd --add-port=3000/tcp
```

**e. Relancez `bash lancer.sh`**, puis testez avec un téléphone en 4G/5G, Wi-Fi désactivé : `http://VOTRE_IP_PUBLIQUE:3000/healthz` doit afficher `{"ok":true}`.

Envoyez ensuite le **lien d'invitation** du dashboard à vos amis, en privé.

Après l'événement, supprimez la redirection dans la box et fermez le port :

```sh
sudo ufw delete allow 3000/tcp
```

Avec firewalld :

```sh
sudo firewall-cmd --remove-port=3000/tcp
```

## En cas de problème

| Problème | Solution |
| --- | --- |
| « Il manque curl ou wget » | Sur Ubuntu, Debian ou Mint : `sudo apt install curl`. Sur Fedora : `sudo dnf install curl`. |
| « Node.js 24 ne fonctionne pas sur ce système » | Votre Linux est sans doute trop ancien : mettez-le à jour. |
| L'installation a été interrompue | Relancez `bash lancer.sh` : elle reprend toute seule. |
| `EACCES` ou « Permission denied » | Placez le dossier du projet dans votre dossier personnel, sans utiliser `sudo`. |
| `EADDRINUSE` | Le port 3000 est déjà pris : arrêtez l'autre serveur avec Ctrl+C. |
| « Première installation : ajoutez TWITCH_CLIENT_ID… » | Arrêtez le serveur, puis relancez `bash lancer.sh` et collez votre Client ID. |
| Une modification de `.env` est sans effet | Arrêtez le serveur, puis relancez `bash lancer.sh`. |

Pendant le subathon, votre PC doit rester allumé, sans mise en veille. Twitch ne renvoie pas les événements perdus pendant une coupure.

D'autres cas sont décrits dans le [guide technique](GUIDE.md#dépannage).
