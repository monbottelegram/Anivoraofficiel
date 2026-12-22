# Administration ANIVORA

Le bouton « Espace administration » est affiché uniquement si l’utilisateur est identifié par Telegram et que son identifiant figure dans `TELEGRAM_ADMIN_IDS`.

## Configuration Vercel de la Mini App

Ajouter la variable suivante dans Production, Preview et Development :

```env
TELEGRAM_ADMIN_IDS=123456789,987654321
```

Les valeurs sont les identifiants numériques Telegram des administrateurs, séparés par des virgules. Il ne faut pas utiliser les usernames `@...`.

La Mini App transmet `Telegram.WebApp.initData` à l’API. Le serveur vérifie sa signature avec `TELEGRAM_BOT_TOKEN`, puis compare l’identifiant Telegram à `TELEGRAM_ADMIN_IDS`.

## Fonctions protégées

- Affichage du bouton Administration.
- Accès à la page d’administration.
- Consultation du statut administrateur.
- Remplacement d’une affiche du catalogue.

Une personne peut modifier l’interface dans son navigateur, mais elle ne pourra pas utiliser les routes protégées sans une identité Telegram valide appartenant à la liste des administrateurs.

## Prérequis

Le bot Telegram associé à `TELEGRAM_BOT_TOKEN` doit être le même bot que celui qui ouvre la Mini App. La vérification Telegram ne fonctionne pas correctement avec un autre token.

## Déploiement Railway

Le dépôt contient deux services Railway :

- la Mini App à la racine du dépôt, avec `/Dockerfile` ;
- le Bot Telegram dans `/bot`, avec `/bot/Dockerfile`.

Pour le service Mini App, ajouter un volume monté sur `/app/data` et définir :

```env
CATALOG_STORE_PATH=/app/data/catalog.json
```

Le catalogue synchronisé et la dernière date de synchronisation sont alors conservés après un redémarrage. Sans volume, l’application fonctionne mais revient au catalogue de démonstration après une perte de conteneur.

Pour le service Bot, ajouter un volume monté sur `/app/data` et définir :

```env
DATABASE_PATH=/app/data/anivora.sqlite3
```

L’URL publique de la Mini App doit être utilisée dans `MINI_APP_URL` et `MINI_APP_SYNC_URL` du service Bot.
