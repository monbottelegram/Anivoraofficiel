# Bot ANIVORA — Railway

Cette version est volontairement limitée au catalogue Telegram : recherche intelligente, indexation des publications et synchronisation sécurisée avec la Mini App. Les paiements, abonnements et génération d’images ont été retirés.

## Variables Railway

Créer ces variables dans le service Railway :

- `BOT_TOKEN` : token du bot, uniquement dans Railway.
- `BOT_USERNAME` : nom public Telegram du bot, sans `@`, utilisé pour créer les liens d’ouverture des épisodes.
- `PRIVATE_CHANNEL_ID` : identifiant du canal privé où le bot peut lire les médias.
- `SOURCE_CHANNEL_IDS` : identifiants séparés par des virgules si d’autres canaux doivent être indexés.
- `MINI_APP_URL` : URL publique de la Mini App ANIVORA.
- `MINI_APP_SYNC_URL` : URL publique suivie de `/api/catalog/sync`.
- `MINI_APP_SYNC_SECRET` : même secret que `TELEGRAM_SYNC_SECRET` dans la Mini App.
- `DEEP_LINK_SECRET` : chaîne aléatoire longue, conservée uniquement dans Railway. Les liens signés sont stables et ne expirent pas à l’heure.
- `DATABASE_PATH` : `./data/anivora.sqlite3` (ajouter un volume Railway sur `/app/data` pour garder l’index après redéploiement).

Ne committez jamais `.env`, le token Telegram, les secrets ou la base SQLite.

## Déploiement Railway depuis GitHub

1. Créer un service Railway depuis le dépôt `monbottelegram/anivora`.
2. Définir le **Root Directory** sur `/bot`.
3. Choisir le déploiement Dockerfile, ou la commande `python bot.py` avec Python 3.12.
4. Ajouter les variables ci-dessus.
5. Ajouter un volume Railway monté sur `/app/data`.
6. Ajouter le bot comme administrateur du canal privé avec droit de lire les messages.
7. Déployer puis vérifier les logs : `ANIVORA Bot démarré` et `Catalogue Mini App synchronisé`.

## Analyse des publications

Les légendes libres sont acceptées. Exemples :

- `[ @AnimesVFVOSTFR ] Re : Zero E01 S01 VF`
- `Jujutsu Kaisen saison 1 épisode 4 VOSTFR 720p`
- `Re Zero S1 E17 VF — NON CONVERTIE`

Le parseur ignore les liens, les mentions entre crochets, les emojis, `convertie/non convertie`, et reconnaît `S`, `saison`, `E`, `Ep`, `épisode`, `VF`, `VOSTFR`, `480p`, `720p` et `1080p`. `CONVERTIE` est interprétée comme `480p` et `NON CONVERTIE` comme `720p` lorsqu’aucune qualité explicite n’est fournie.

Les modifications de légende sont réindexées automatiquement. La Mini App reçoit seulement un identifiant de média et un deep link signé ; les identifiants de messages Telegram restent dans SQLite et ne sont pas exposés au frontend.

## Test local

```bash
cd bot
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# remplir .env localement, sans le committer
python bot.py
```
