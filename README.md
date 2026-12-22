# ANIVORA — déploiement Railway

ANIVORA est composé de deux services Railway indépendants, hébergés dans deux dépôts GitHub distincts :

1. **Mini App + API** (ce dépôt `monbottelegram/Anivoraofficiel`) : application React/Vite servie par Express.
2. **Bot Telegram** (dépôt séparé `monbottelegram/AnivoraBot`) : service Python qui indexe les publications du canal privé et synchronise le catalogue avec l'API. Le bot définit automatiquement son bouton de menu Telegram sur l'URL de la Mini App au démarrage.

Manus OAuth et les fonctions serverless Vercel ne font pas partie de l'architecture de déploiement Railway.

## 1. Service Mini App + API

Créer un service Railway depuis ce dépôt, à la racine (`/`), avec le builder Dockerfile. La commande de démarrage du Dockerfile est `node dist/index.js`.

Ajouter un volume monté sur `/app/data` pour conserver le catalogue synchronisé. Générer un domaine Railway et le renseigner dans `MINI_APP_URL` du service Bot.

Variables :
- `NODE_ENV=production`
- `PORT` : fourni automatiquement par Railway.
- `TELEGRAM_BOT_TOKEN` : token du bot, utilisé pour valider Telegram WebApp initData et récupérer les affiches.
- `TELEGRAM_ADMIN_IDS` : identifiants Telegram des administrateurs, séparés par des virgules.
- `TELEGRAM_SYNC_SECRET` : secret partagé avec le service Bot.
- `CATALOG_STORE_PATH=/app/data/catalog.json`

L'API de santé est disponible sur `/api/health`.

## 2. Service Bot Telegram

Créer un deuxième service Railway depuis le dépôt séparé `monbottelegram/AnivoraBot` (le code du bot n'est plus dans ce dépôt). Railway y détecte le Dockerfile, qui démarre `python bot.py`. Ajouter un volume monté sur `/app/data`.

Variables :
- `BOT_TOKEN` (à récupérer auprès de BotFather)
- `BOT_USERNAME=anivoraplusbot`
- `PRIVATE_CHANNEL_ID=-1004243638991`
- `ADMIN_IDS=6885161109`
- `SOURCE_CHANNEL_IDS` (facultatif, IDs séparés par des virgules)
- `MINI_APP_URL` (domaine public du service Mini App)
- `MINI_APP_SYNC_URL` (domaine Mini App suivi de `/api/catalog/sync`)
- `MINI_APP_SYNC_SECRET` (identique à `TELEGRAM_SYNC_SECRET`)
- `DEEP_LINK_SECRET` (secret aléatoire long ; les liens signés restent valides sans expiration horaire)
- `ADMIN_IDS` (facultatif)
- `DATABASE_PATH=/app/data/anivora.sqlite3`
- `SYNC_INTERVAL_SECONDS=60`
- `EPISODES_PER_PAGE=10`

Ajouter le bot comme administrateur du canal source avec les droits nécessaires pour recevoir les publications et copier les médias vers les utilisateurs.

## 3. Vérification

- Mini App : ouvrir `/api/health` et vérifier `{"status":"ok","service":"anivora"}`.
- Bot : vérifier les logs `ANIVORA Bot démarré`.
- Publier une publication de test reconnue par le parseur dans le canal privé.
- Vérifier l'indexation, la synchronisation du catalogue, puis l'envoi du média via le lien d'épisode.

Les deux services utilisent des volumes distincts : `catalog.json` côté Mini App et SQLite côté Bot. Ne jamais committer les tokens Telegram, secrets ou fichiers `.env`.
