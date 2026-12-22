# ANIVORA Telegram Mini App — Plan de mise à jour

## Objectif
Faire évoluer la Mini App existante AnimeStream vers ANIVORA sans reconstruire le projet. L’application reste une Mini App Telegram mobile-first : elle affiche le catalogue réel synchronisé depuis le Bot Termux, conserve les médias dans Telegram et ouvre le Bot pour envoyer l’épisode exact choisi par l’utilisateur.

## Design approuvé

### Styles envisagés
- 0,06 — Streaming éditorial sombre : grandes affiches, rail horizontal et contraste cinématographique.
- 0,04 — Catalogue bleu électrique premium : surfaces claires, logo ANIVORA, cartes larges et accents cyan.
- 0,08 — Dashboard néon compact : surfaces translucides, accents cyan et navigation dense.

### Direction choisie : Catalogue bleu électrique premium
- **Mouvement** : plateforme de streaming mobile lumineuse, éditoriale et technologique, alignée sur le logo fourni par l’utilisateur.
- **Principes** : affiches dominantes et lisibles, hiérarchie typographique forte, actions accessibles au pouce, données réelles uniquement.
- **Couleurs** : fond blanc ou bleu très clair `#EAF6FF`, cartes blanches, bleu électrique `#0879F5`, cyan `#38CFFF`, textes bleu nuit `#172B46`.
- **Mise en page** : hero compact, rails horizontaux présentant plusieurs animés, grille de catalogue avec cartes plus grandes, fiche organisée en saisons puis qualité/version puis épisodes.
- **Signatures** : logo ANIVORA dans la barre supérieure, capsules de qualité, sélecteurs saison/version, panneau de fausse lecture Telegram.
- **Interaction** : sélectionner un animé ouvre d’abord sa première saison disponible; les saisons, versions, qualités et épisodes sont calculés à partir des données réelles; le retour réutilise l’écran courant sans navigation inutile.
- **Animation** : transitions courtes de fondu et de translation, retours tactiles discrets, aucun mouvement décoratif continu.
- **Typographie** : sans-serif système lisible, titres 20–34 px, titres de cartes 14–16 px, métadonnées 12–13 px minimum sur mobile.
- **Essence** : ANIVORA transforme un catalogue Telegram privé en bibliothèque d’animés claire, premium et immédiatement exploitable.
- **Voix** : directe, claire et rassurante. Exemples : « Choisis ta saison et regarde exactement l’épisode disponible. » / « La vidéo sera envoyée par Telegram. »
- **Logo** : utilisation exacte de l’image officielle fournie, avec symbole A fusionné au triangle de lecture; aucune redéfinition du symbole.
- **Couleur signature** : bleu électrique `#0879F5`, renforcé par le cyan `#38CFFF`.

## Architecture et contrat de données

- `client/src/pages/Home.tsx` : shell ANIVORA, rails, catalogue, fiches, filtres, épisodes réels et panneau de demande Telegram.
- `client/src/index.css` : design system clair ANIVORA et cartes plus grandes.
- `server/catalog.ts` : types `CatalogItem`, `Season`, `Episode`, validation et résolution des affiches.
- `server/_core/index.ts` : API catalogue, synchronisation, proxy d’affiches et demande de lecture.
- `AnimeStreamBot_PROD/bot.py` : synchronisation détaillée par animé/saison/épisode/version/qualité et réception du lien profond Bot.
- `public/manus-routes.json` : manifeste des routes `/` et `/404`.

Le Bot synchronise désormais un résumé d’animé et ses épisodes détaillés. Les références privées Telegram restent côté serveur du Bot et ne sont pas exposées au navigateur. La Mini App reçoit un identifiant d’épisode sûr et demande au Bot de retrouver le message correspondant.

## Parcours de lecture

1. L’utilisateur ouvre une fiche animé.
2. La première saison réellement disponible est sélectionnée automatiquement.
3. La Mini App affiche seulement les saisons disponibles.
4. Les qualités disponibles pour la saison sont affichées; les absentes sont cachées.
5. Les versions VF/VOSTFR disponibles pour la saison sont affichées; les absentes sont cachées.
6. La Mini App affiche seulement les épisodes réels correspondant aux filtres.
7. L’utilisateur ouvre la fiche d’un épisode, sans lecteur vidéo HTML5.
8. Le bouton « Télécharger et regarder » ouvre un lien profond Telegram avec un identifiant d’épisode signé côté serveur.
9. Le Bot valide le jeton, retrouve le média privé et copie le message dans la conversation de l’utilisateur.

## Contraintes

- Aucun faux épisode, aucune fausse saison, aucune qualité ou version inexistante.
- Aucun lecteur HTML5/HLS et aucun téléchargement vidéo par le navigateur.
- Aucun token Telegram, secret de synchronisation ou identifiant privé de message dans le frontend.
- Conservation de React, TypeScript, Vite, Tailwind, Node/Express, Python et SQLite.
- Conservation des fonctions existantes du Bot et de la Mini App.
