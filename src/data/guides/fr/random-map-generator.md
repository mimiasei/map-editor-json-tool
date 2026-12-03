---
title: Générateur de carte aléatoire
category: generate
order: 1
---

## L'ouvrir {#open}

Cliquez sur **Générer une carte aléatoire** (Ctrl+Alt+R). Choisissez un **Nom de la carte**, une **Taille** et les **Joueurs**, puis **Générer**.

## Classique ou Avancé {#modes}

- **Classique** : seulement les choix principaux, comme **Richesse**, **Complexité**, **Difficulté** et **Eau**.
- **Avancé** : des groupes de réglages détaillés pour le terrain, les routes et rivières, les trésors, les gardes et plus.

## Décrire la carte {#describe}

Décrivez la carte avec vos mots, aussi longuement que vous voulez : lieux, qui commence où, objectif, et ce que la carte doit avoir plus ou moins (arbres, montagnes, banques de créatures). Cliquez ensuite sur **Planifier les zones**. Le service de texte (la clé du Créateur d’histoires, Gemini ou Groq) répond par un plan : zones, biomes, danger et liaisons. Renommez des zones ou changez leur danger, puis **Utiliser ce plan** : il devient le modèle de jeu et règle la taille de la carte. La description quitte l’application ; les offres gratuites ont des limites. Non testé dans le jeu.

## Noms et quête d’objectif {#plan-story}

La première ville de chaque zone reçoit le nom de la zone. Avec **Ajouter aussi une introduction et une quête pour prendre la ville objectif** cochée, la carte reçoit aussi un dialogue d’introduction et une quête qui termine la carte quand vous prenez la ville objectif. Les textes sont en anglais ; le service de texte les écrit s’il est configuré. Le héros d’une zone de départ prend le nom de sa case **Nom du héros** (une copie du héros du jeu sous un nouveau nom). Non testé dans le jeu.

## Comment la carte est gagnée {#goal-kinds}

Le type d’objectif du plan découle de votre formulation et se change sous la liste des zones : prendre la ville objectif, battre les gardes de la zone objectif (monstre ou boss) ou battre le héros ennemi (la zone objectif est alors la zone de départ de l’ennemi). Chacun devient une quête qui termine la carte ; l’objectif de héros surveille ce héros et se déclenche quand il est retiré, même par retraite ou reddition. Non testé dans le jeu.

## Quêtes et actes {#story-acts}

Si votre description dit ce que doivent être les quêtes, ou divise le jeu en actes, le plan contient une histoire : des étapes ordonnées (visiter des sites, prendre une ville, battre des gardes, une récompense, un choix) liées aux zones citées. Chaque étape commence quand la précédente est finie. Sans ces précisions, vous obtenez la quête d’objectif simple. Non testé dans le jeu.

## Modèle de jeu {#template}

**Utiliser un modèle de jeu…** construit la carte à partir d'un des modèles du jeu. Le modèle fixe alors les joueurs, les héros, la richesse, les objets et l'eau, et ces réglages deviennent grisés.

## Graine {#seed}

La même **Graine** donne la même carte. **Retirer la graine** en choisit une nouvelle. Vous pouvez saisir une graine exacte sous **Avancé**.

## Aperçu {#preview}

**Aperçu en direct** montre le terrain, puis les routes et rivières, avant les objets. Réglez, puis **Confirmer le terrain** et **Confirmer les routes**. **Terrain uniquement** s'arrête après le terrain.

## Résultat {#result}

**Ouvrir la carte** charge la carte dans la grille de carte. **Régénérer** relance avec les mêmes réglages. **Enregistrer le modèle…** et **Charger un modèle…** conservent vos réglages.

Vérifiez le résultat avec **Valider** et **Équité**.

## Ajouter à une carte existante {#generate-on-map}

**Générer sur la carte** ajoute décors et objets interactifs générés à la carte ouverte.
