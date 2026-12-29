---
title: Tester votre carte
category: troubleshooting
order: 1
---

## Les quêtes ne sont pas visibles dans l'éditeur de cartes de HoMM:OE

La logique de quête, les compteurs et les déclencheurs sont stockés dans le .map, mais l'éditeur de cartes du jeu ne montre que la couche visuelle (terrain, objets, héros). Le jeu lit les quêtes à l'exécution.

> **Avertissement :** Pour voir vos quêtes fonctionner, jouez la carte dans le jeu. Elles n'apparaissent pas dans l'éditeur de cartes du jeu.

## Le déroulement du test

1. Faites vos changements dans cet éditeur
2. Sauvegardez (Ctrl+S), puis cliquez sur **Publier**
3. Lancez le jeu et chargez la carte
4. Testez le scénario, puis recommencez
5. Si quelque chose ne s'exécute pas, envoyez les lignes de `Player.log`

## Où sont stockées les quêtes

Sauvegarder et **Publier** écrivent les quêtes dans le .map lui-même. Le .json à côté est la copie propre de l'éditeur ; le jeu ne le lit pas. Ne décompressez pas et ne modifiez pas la carte à la main. La première sauvegarde garde une copie .bak de l'original.

## Validez d'abord

Avant de tester dans le jeu, cliquez sur **Vérifier la carte** dans la barre d'outils. Le validateur détecte :

- les jetons de localisation manquants
- les références à des compteurs qui ne correspondent à aucun compteur déclaré
- les références à des SID de quêtes ou de sous-quêtes inexistants
- les paramètres obligatoires vides

Corrigez toutes les erreurs avant de tester dans le jeu. Les avertissements sont informatifs : le jeu peut tout de même fonctionner correctement.

## Astuces pour itérer vite

- Utilisez `CounterSet` pour avancer rapidement l'état d'une quête dans un déclencheur de test (par ex. mettre `quest_stage` à 5 au tour 1 pour tester la logique de fin de partie)
- Utilisez `SpawnHero` pour placer un héros précis, afin de tester des conditions qui exigent qu'un héros existe
- Utilisez `RevealFogOfWar` au début de la carte avec un grand rayon pour tout voir pendant les tests
