# Variables Railway ANIVORA

Les valeurs suivantes sont déjà connues et peuvent être configurées :

## Service Bot Telegram

Déployé depuis le dépôt séparé `monbottelegram/AnivoraBot`.

```env
BOT_USERNAME=anivoraplusbot
TELEGRAM_MINI_APP_SHORT_NAME=Anivora
PRIVATE_CHANNEL_ID=-1004243638991
ADMIN_IDS=6885161109
DATABASE_PATH=/app/data/anivora.sqlite3
SYNC_INTERVAL_SECONDS=60
EPISODES_PER_PAGE=10
```

Il reste à renseigner manuellement les secrets et URL :
- `BOT_TOKEN` : token fourni par BotFather.
- `MINI_APP_URL` : domaine public du service Mini App Railway.
- `MINI_APP_SYNC_URL` : même domaine suivi de `/api/catalog/sync`.
- `MINI_APP_SYNC_SECRET` : secret aléatoire long partagé avec `TELEGRAM_SYNC_SECRET` du service Mini App.
- `DEEP_LINK_SECRET` : autre secret aléatoire long, réservé à la signature des liens d'épisodes.

## Service Mini App + API

```env
NODE_ENV=production
TELEGRAM_BOT_TOKEN=<même token que BOT_TOKEN>
TELEGRAM_BOT_USERNAME=anivoraplusbot
TELEGRAM_MINI_APP_SHORT_NAME=Anivora
TELEGRAM_ADMIN_IDS=6885161109
TELEGRAM_SYNC_SECRET=<même valeur que MINI_APP_SYNC_SECRET>
CATALOG_STORE_PATH=/app/data/catalog.json
PUBLISH_CHANNELS_PATH=/app/data/publish_channels.json
```

Monter `/app/data` sur un volume persistant dans les deux services : la Mini App y conserve les canaux, parrainages et demandes de publication, tandis que le Bot y conserve SQLite.

Ne publie jamais les valeurs secrètes dans GitHub, dans un ticket ou dans une capture d'écran.
