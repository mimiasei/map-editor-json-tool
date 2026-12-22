---
title: Enregistrer et publier
category: check
order: 2
---

## Enregistrer {#save}

Ctrl+S enregistre le .map. Les quêtes sont écrites dans le .map ; le JSON du scénario à côté est la copie propre à l'éditeur. **Sauvegarder sous** (Ctrl+Maj+S) crée un nouveau fichier.

## Publier {#publish}

Le jeu ne reçoit vos dialogues, textes et contenus personnalisés que par **Publier**. Cela intègre les quêtes dans le .map, écrit le JSON du scénario et place le ZIP dans le dossier StreamingAssets du jeu.

- Les erreurs bloquent la publication. Les avertissements non.
- Le bouton Publier affiche un point tant que des modifications ne sont pas publiées.
- Après l'enregistrement, un rappel vous invite à publier.

## Les noms doivent être uniques {#names}

Le jeu charge chaque ZIP à côté de son Core.zip, et un id de dialogue ou un jeton de texte répété dans un ZIP remplace l'autre. Commencez vos propres ids par le nom de la carte.

## Après une mise à jour du jeu {#updates}

Une mise à jour Steam peut supprimer des ZIP. Publiez à nouveau pour les rétablir.

## Identité de la carte {#identity}

Le jeu distingue les cartes par un hash dans le .map. Deux fichiers au même hash le troublent : choisir l'un peut charger l'autre, donc une copie doit avoir le sien. **Sauvegarder sous** avec un nouveau nom donne maintenant un nouveau hash à la copie (pas encore testé en jeu). Une carte au même titre qu'une autre carte listée est masquée de la liste.
