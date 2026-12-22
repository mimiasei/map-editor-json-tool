---
title: Dialogues et actions
category: quests
order: 2
---

## Message et conversation {#templates}

**Nouveau à partir d'un modèle** propose deux modèles rapides. **Message** affiche un texte au mois, à la semaine et au jour de votre choix, avec un portrait de locuteur en option. **Conversation** est un échange où le joueur choisit des réponses et où les répliques peuvent s'imbriquer. Chacun crée la quête, le déclencheur, le dialogue et les textes d'un coup.

## L'éditeur de dialogues {#editor}

Ouvrez un dialogue sous **Dialogues** dans la barre latérale. Le plan liste les diapositives ; **Ajouter une diapositive** en ajoute une. Chaque diapositive a son texte, son locuteur, **Mène à** (la suivante ou **Terminer le dialogue**) et un **Aperçu**. Les textes sont stockés comme jetons de localisation (voir [Texte et traductions](guide:dialogs-and-actions#text)).

## Ajouter une action {#actions}

**Ajouter une action** ouvre **Choisir une action**. Cherchez ce que vous voulez faire (« combat », « donner de l'or »), ou choisissez parmi **Les plus utilisées** et les catégories. Le volet de détail explique l'action choisie.

## Modèles de flux {#workflow}

**Modèle de flux…** à côté de **Ajouter une action** insère un ensemble d'actions prêt à l'emploi, comme **Embuscade d'escouade : attaque après le texte**. Choisissez un modèle, remplissez les champs (la ligne rouge indique ceux qui manquent) et cliquez sur **Ajouter les actions**. Un modèle n'ajoute que des actions et ne demande jamais de texte de dialogue.

## Après le texte {#after-line}

Les actions d'une diapositive s'exécutent à son ouverture : une attaque commence donc avant que le joueur ait lu le texte. Pour agir après la fermeture, donnez au texte une diapositive `next` sans texte, cochez `invokeOnlyActions` et placez-y les actions. Les modèles de flux le font pour vous. Essayé en jeu : une attaque, `GiveRes` et `OpenUI` depuis une telle diapositive. `closeMapActions` de la dernière diapositive de texte ne s'est jamais exécuté.

## Open UI {#open-ui}

`OpenUI` accepte l'une des cinq valeurs du guide officiel : `LevelUp`, `HeroUI`, `HeroWithHero`, `MagicBook`, `MagicBookBattle`. `HeroUI` a ouvert l'écran du héros en jeu. Une valeur inconnue ne fait rien, sans erreur dans `Player.log`. Il n'y a pas d'écran de récompense : utilisez un dialogue et `GiveRes`.

## Escouades à effectif exact {#units}

Dans une action de création, **Taille de l'escouade** peut être **Unités** (nombre exact de créatures) ou **Valeur de force**. **Unités** enregistre un petit modèle d'escouade dans le zip de la carte : republiez après un changement. La valeur de force est facultative et reprend par défaut celle de l'escouade choisie.

## Texte et traductions {#text}

Les textes de dialogue se trouvent dans la boîte de localisation, une langue à la fois. Le texte écrit dans la carte reste en anglais ; seule l'interface de l'éditeur est traduite. Faites commencer les noms de dialogues et de jetons par celui de la carte, pour que deux cartes ne s'écrasent jamais.
