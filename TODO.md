# TODO — ANIVORA Telegram Mini App

## Identité ANIVORA et interface
- [x] L’interface utilise le logo officiel ANIVORA fourni par l’utilisateur, sans redessiner ni remplacer le symbole.
- [x] L’identité visuelle utilise le bleu électrique `#0879F5`, le cyan `#38CFFF`, le bleu très clair `#EAF6FF`, le blanc et le bleu nuit `#172B46`.
- [x] Les cartes du catalogue et des rails sont plus grandes; les titres et les informations placés sous les affiches sont lisibles sur smartphone.
- [x] L’accueil présente plusieurs rails de plusieurs animés avec défilement horizontal et conserve une navigation mobile claire.
- [x] Les affiches originales des animés sont utilisées sans filtre qui dénature leurs couleurs.

## Catalogue réel et navigation animé
- [x] Lorsqu’un utilisateur ouvre un animé, la Mini App affiche uniquement les saisons réellement disponibles.
- [x] La première saison réellement disponible est sélectionnée automatiquement; la saison 1 est sélectionnée automatiquement lorsqu’elle existe.
- [x] Les qualités 480p, 720p et 1080p sont affichées uniquement si elles existent pour la saison choisie.
- [x] Les versions VF et VOSTFR sont affichées uniquement si elles existent pour la saison et les filtres choisis.
- [x] Les épisodes affichés correspondent uniquement aux lignes réelles synchronisées depuis `media_items`; aucun nombre fictif ni épisode artificiel n’est utilisé.
- [x] Les épisodes sont paginés par groupes de 10 maximum et affichent les détails disponibles : numéro, titre, durée, taille, version et qualité.

## Lecture via Telegram
- [x] La Mini App n’intègre aucun lecteur vidéo HTML5 ou HLS.
- [x] La page d’épisode affiche une fausse zone de lecture et le bouton « Télécharger et regarder ».
- [x] Ce bouton ouvre le Bot avec un lien unique correspondant à l’épisode choisi.
- [x] Le Bot valide la demande, retrouve la référence privée côté serveur et envoie exactement le média sélectionné dans la conversation Telegram de l’utilisateur.
- [x] Le frontend ne reçoit ni token Telegram ni identifiant privé arbitraire de message.

## Synchronisation Bot → Mini App
- [x] Le Bot synchronise le résumé du catalogue et les épisodes détaillés par animé, saison, épisode, version et qualité.
- [x] Les médias déjà indexés restent disponibles après redémarrage du Bot.
- [x] Les erreurs de synchronisation sont visibles dans les logs et le catalogue ne revient pas à des données fictives lorsqu’un catalogue réel existe.

## Fonctionnalités conservées
- [ ] La recherche, les filtres, les favoris, les suivis, le profil Telegram, les demandes, les signalements et l’administration restent accessibles.
- [ ] Le système d’affiches Telegram et le remplacement manuel administrateur sont conservés.
- [ ] Les secrets restent côté serveur ou dans la configuration Termux protégée.
- [ ] Aucune connexion Google ou OAuth n’est ajoutée.

## Qualité et livraison
- [x] Le manifeste `public/manus-routes.json` reste synchronisé avec les routes de la Mini App.
- [x] Les diagnostics TypeScript et le build passent.
- [x] L’API `/api/health` répond correctement.
- [ ] La Mini App publiée utilise l’identité ANIVORA et le nouveau parcours réel.
