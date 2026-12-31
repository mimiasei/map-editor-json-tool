---
title: Aperçu de l'éditeur de quêtes
category: quests
order: 1
---

## La vue Quêtes {#view}

Cliquez sur **Quêtes** (ou appuyez sur Q). La barre latérale liste vos quêtes, sous-quêtes, déclencheurs, compteurs et interruptions. L'éditeur montre l'élément sélectionné. **Afficher/masquer la barre latérale**, **Afficher/masquer l'éditeur** et **Afficher/masquer l'aperçu JSON** montrent ou cachent les panneaux.

## Partir de quelque chose {#start}

**Ajouter depuis un modèle** ouvre une petite galerie :

- **Modèle** : un schéma de quête tout prêt.
- **Modèles de script** : des scripts pour des objets H3 classiques qui manquent à Olden Era.
- **Histoire** : une histoire toute faite ou personnalisée avec quêtes, dialogues et choix.
- **Nouveau à partir d'un modèle** : un **Message** ou une **Conversation**, créé d'un coup (voir [Dialogues et actions](guide:dialogs-and-actions)).

## Win conditions {#win}

Une carte à un seul joueur ne peut pas être gagnée avec les conditions de victoire intégrées (testé dans le jeu). Seule une quête qui se termine par **Player Victory** fonctionne. Les **Modèles de script** ont une section **Win conditions** qui en crée une pour vous :

- **Win: hold a city** : tenir une ville choisie pendant N jours ; la perdre remet le compte à zéro.
- **Win: capture objects**, **Win: visit an object**, **Win: defeat squads**, **Win: defeat all squads on map**, **Win: survive a number of days**, **Win: gather resources**.

Seul « hold a city » est testé dans le jeu. Enregistrer une carte sans moyen de gagner ouvre **Vérifier la carte**.

## Vérifier et publier {#check}

**Vérifier la carte** vérifie vos quêtes. **Aperçu des quêtes** montre comment elles s'enchaînent, sur deux onglets : **Chronologie des événements** et **Diagramme de flux des quêtes**. **Publier** met tout dans le jeu (voir [Enregistrer et publier](guide:save-and-publish)).

## Guides sur les quêtes {#guides}

1. [Comment fonctionnent les quêtes](guide:how-quests-work)
2. [Créer votre première quête](guide:first-quest)
3. [Déclencheurs et conditions](guide:triggers-and-conditions)
4. [Compteurs et suivi](guide:counters-and-tracking)
5. [Interruptions](guide:interruptions)
6. [Déclencheurs d'interaction et zones de déclenchement](guide:interaction-triggers-and-zones)
7. [Intégration des dialogues](guide:dialog-integration)
8. [Événements chronométrés](guide:timed-event)
9. [Créateur d'histoires](guide:story-builder)
10. [Tester votre carte](guide:testing-your-map)
11. [Pièges et contournements](guide:gotchas-and-workarounds)

## Dialogues et données personnalisées {#more}

- [Dialogues et actions](guide:dialogs-and-actions)
- [Données de jeu personnalisées](guide:custom-game-data)

## Statistiques {#stats}

**Vérifier la carte** → **Statistiques** ouvre **Statistiques de la carte** : nombres de quêtes, déclencheurs, actions, conditions, compteurs et interruptions, un score de complexité par quête (sous-quêtes ×0,5 + déclencheurs + actions + conditions ×0,5) et des faits sur la carte. Cliquez une quête pour y aller.
