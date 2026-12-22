---
title: Intégration des dialogues
category: recipes
order: 1
---

## Vue d'ensemble

Dans HoMM:OE, les dialogues sont définis dans des fichiers JSON distincts, dans `DB/dialogs/dialogs/`. Chaque dialogue a un ID unique et contient une ou plusieurs diapositives (texte + informations sur l'orateur).

L'action `Dialog` joue un dialogue à partir de son ID. L'action `RandomDialog` en joue un au hasard parmi plusieurs.

## Créer un dialogue

Ouvrez un dialogue sous **Dialogues** dans la barre latérale, ou utilisez **Modifier le dialogue** dans une action Dialog. Pour un message rapide ou une conversation avec réponses, utilisez **Nouveau à partir d'un modèle**. Voir [Dialogues et actions](guide:dialogs-and-actions).

Les textes des diapositives sont des jetons de localisation ; modifiez-les dans la boîte de localisation.

## Utiliser l'action Dialog

Ajoutez une action `Dialog` à un déclencheur et réglez la **clé du dialogue** sur le SID du dialogue. Il se déclenche quand les conditions du déclencheur sont remplies.

> **Remarque :** Le dialogue et ses jetons arrivent dans le jeu avec **Publier**.

## Dialogues d'interaction avec un objet

Un schéma courant consiste à afficher un dialogue quand le joueur interagit avec un objet de la carte :

1. Ajoutez un déclencheur dans une sous-quête
2. Ajoutez une condition `ObjectInteractionBefore` et réglez le SID d'entité sur votre objet de carte
3. Ajoutez une action `Dialog`

Le dialogue se déclenche avant l'interaction par défaut avec l'objet (ramassage du trésor, combat, etc.).

## Inclure les dialogues dans le ZIP de la carte

Le jeu lit les dialogues dans le ZIP de la carte, sous `DB/dialogs/`. **Publier** les écrit pour vous ; ne placez pas de fichiers de dialogue à la main.

> **Avertissement :** Si vous citez un id de dialogue absent du ZIP, le jeu l'ignore sans erreur. Testez les déclencheurs de dialogue en jeu.
