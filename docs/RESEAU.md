# Localhost, IP publique ou VPS : que choisir ?

Pour un followathon entre amis, utilisez de préférence une **adresse IP publique, idéalement fixe**. Vos amis pourront ainsi ouvrir le dashboard et afficher l'overlay dans leur OBS.

Sinon, restez en **localhost**, seul sur votre PC. Vous pourrez ouvrir l'accès à vos amis plus tard, sans tout recommencer.

| Votre situation | Choix | À configurer |
| --- | --- | --- |
| Seul sur votre PC, ou pour essayer | **localhost** | Rien |
| Amis sur le même réseau (même box, LAN) | **IP locale** | `.env` et pare-feu |
| Amis chez eux, par Internet | **IP publique**, fixe de préférence | `.env`, pare-feu et box |
| Usage régulier ou durable (recommandé) | **VPS avec domaine et HTTPS** | Un serveur et un nom de domaine |

Seul l'organisateur fait ces réglages. Ses amis n'ont besoin que d'un navigateur et d'OBS.

## Les réglages de chaque choix

Modifiez les lignes `APP_URL` et `HOST` déjà présentes dans `.env`, puis redémarrez le serveur. `APP_URL` est l'adresse donnée à vos amis. `HOST` indique si le serveur accepte les autres appareils.

| Choix | `APP_URL` | `HOST` | Overlay de l'hôte | Overlay des amis |
| --- | --- | --- | --- | --- |
| localhost | `http://localhost:3000` | `127.0.0.1` | `http://localhost:3000/overlay` | Inaccessible |
| IP locale | `http://VOTRE_IP_LOCALE:3000` | `0.0.0.0` | `http://localhost:3000/overlay` | `http://VOTRE_IP_LOCALE:3000/overlay` |
| IP publique | `http://VOTRE_IP_PUBLIQUE:3000` | `0.0.0.0` | `http://localhost:3000/overlay` | `http://VOTRE_IP_PUBLIQUE:3000/overlay` |
| VPS | `https://votre-domaine` | `127.0.0.1` | `https://votre-domaine/overlay` | `https://votre-domaine/overlay` |

Sur un VPS, il faut aussi `TRUST_PROXY=1`, derrière le proxy décrit dans le guide. Dans les autres cas du tableau, laissez `0`.

Pour ouvrir le pare-feu et configurer la box, suivez le guide de votre système :

- [Installation sur Windows](INSTALLATION-WINDOWS.md)
- [Installation sur Linux](INSTALLATION-LINUX.md)
- [Installation sur un VPS](GUIDE.md#installation-sur-vps-linux)

### localhost : seul sur votre PC

Votre chaîne Twitch fonctionne normalement : c'est votre PC qui se connecte à Twitch, jamais l'inverse. Il n'y a aucun port à ouvrir.

Vos amis ne peuvent pas ouvrir une adresse `localhost` : elle désigne toujours l'appareil sur lequel on la tape.

### IP locale : sur le même réseau

La box n'a pas besoin de redirection de port, mais le pare-feu du PC doit autoriser le port 3000. Réservez l'IP locale du PC dans la box pour qu'elle ne change pas.

Certains réseaux Wi-Fi publics ou « invités » empêchent les appareils de communiquer entre eux.

### IP publique : par Internet

Sur votre PC, continuez à utiliser `http://localhost:3000`. Certaines box ne permettent pas d'ouvrir leur propre IP publique depuis la maison : testez donc l'adresse avec un téléphone en 4G/5G, Wi-Fi désactivé.

Tout le monde, sauf l'hôte sur son PC, doit utiliser l'adresse exacte de `APP_URL`. Avec une autre adresse, l'overlay peut s'afficher, mais la connexion et les boutons sont refusés avec une erreur 403.

> [!WARNING]
> - Vos amis verront votre adresse IP publique.
> - HTTP n'est pas chiffré : les échanges avec le dashboard peuvent être interceptés.
> - Ne montrez jamais en stream l'adresse, le dashboard, la fenêtre du serveur ou le lien d'invitation. Toute personne qui a ce lien peut rejoindre le groupe.
> - L'overlay s'ouvre sans mot de passe pour toute personne qui connaît l'adresse.

## Passer de localhost à une IP plus tard

1. Mettez le timer en pause si vous ne voulez pas perdre de temps pendant l'arrêt.
2. Arrêtez le serveur.
3. Dans `.env`, changez uniquement `APP_URL` et `HOST`. Ne touchez pas à `SESSION_SECRET`.
4. Ouvrez le pare-feu et, pour un accès par Internet, redirigez le port dans la box.
5. Redémarrez le serveur, puis testez l'adresse depuis un autre appareil : `/healthz` doit afficher `{"ok":true}`.
6. Copiez le lien d'invitation dans le dashboard et envoyez-le en privé.

| Élément | Après le changement |
| --- | --- |
| Chaînes connectées | Conservées |
| Timer, règles et historique | Conservés |
| Votre session sur `http://localhost:3000` | Conservée (7 jours maximum) |
| Votre overlay `localhost` dans OBS | Fonctionne toujours |
| Lien d'invitation | Même code, mais nouvelle adresse : renvoyez-le |
| Session sur la nouvelle adresse | Reconnexion avec Twitch nécessaire |

Un timer en marche continue de décompter quand le serveur est arrêté. Twitch ne renvoie pas les événements manqués pendant l'arrêt.

Pour passer de votre PC à un VPS, arrêtez le serveur, puis copiez **ensemble** `.env` et le dossier `data/`. Adaptez ensuite `.env` au VPS. N'utilisez pas les deux serveurs en même temps.

## IP fixe ou dynamique ?

Une IP fixe ne change pas. Une IP dynamique peut changer, par exemple après un redémarrage de la box. Pour le savoir, consultez votre espace client ou demandez à votre opérateur. Certains proposent une IP fixe en option.

**Si votre IP change pendant le followathon :**

1. Mettez la nouvelle IP dans `APP_URL`.
2. Redémarrez le serveur.
3. Renvoyez l'adresse à vos amis. Ils doivent se reconnecter au dashboard et corriger l'URL de l'overlay dans OBS.

Leurs chaînes restent dans le groupe. Votre overlay `localhost` ne change pas.

### Si votre opérateur partage votre IP (CGNAT)

Plusieurs clients peuvent partager la même IP publique. La redirection de port ne suffit alors pas.

Comparez l'IP publique affichée par votre box avec celle affichée par un site de type « quelle est mon IP ». Si elles sont différentes, ou si celle de la box est comprise entre `100.64.0.0` et `100.127.255.255`, vous êtes probablement en CGNAT. Désactivez votre VPN avant ce test.

Demandez à votre opérateur une IP publique dédiée, ou choisissez un tunnel ou un VPS. Si votre box n'autorise que certains ports externes, redirigez l'un d'eux vers le port 3000 du PC et mettez ce port externe dans `APP_URL`. Gardez `PORT=3000`.

### Les alternatives

| Solution | Avantage | Limite |
| --- | --- | --- |
| **Nom de domaine dynamique** | L'adresse reste la même quand l'IP change | Le port doit rester ouvert ; ne contourne pas le CGNAT ; pas de HTTPS à lui seul |
| **Tunnel HTTPS** | Aucun port à ouvrir ; les échanges passent en HTTPS | Dépend d'un service tiers |
| **VPS** | Adresse stable, HTTPS, PC éteint possible | Demande un peu d'administration |

**Nom de domaine dynamique :** mettez `APP_URL=http://votre-nom:3000` et `HOST=0.0.0.0`.

**Tunnel HTTPS :** faites-le pointer vers `http://localhost:3000`, puis réglez :

```dotenv
APP_URL=https://votre-adresse-de-tunnel
HOST=127.0.0.1
TRUST_PROXY=1
```

Choisissez une adresse de tunnel stable. Le tunnel doit accepter les WebSockets et transmettre l'en-tête `X-Forwarded-Proto: https`, sans quoi la connexion au dashboard échoue. Aucun service de tunnel précis n'a été testé avec Followathon.

Avec une adresse HTTPS, utilisez-la aussi sur votre PC, pour le dashboard comme pour l'overlay : une nouvelle connexion par `http://localhost:3000` ne fonctionne pas.
