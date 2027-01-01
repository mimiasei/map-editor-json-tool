---
title: Carte à partir d’une image
category: generate
order: 3
---

## Démarrer {#start}

Clique sur **AI Map Setup** (application de bureau, vue carte) puis sur **Importer une image** et **Choisir une image…**. Toute image d’un monde convient : une carte peinte, une capture, un atlas. Elle n’est lue que sur cet ordinateur, sauf si vous choisissez de l’envoyer avec une description (voir Décrire la carte).

## Choisir la mer {#sea}

Clique sur la mer dans l’image. La carte **Résultat en cases** à droite montre les terres et l’eau de la future carte.

- **La mer** : le clic suivant remplace la couleur de la mer.
- **Plus de mer** : ajoute une couleur, pour une mer dont les hauts-fonds sont très différents.
- **Terre** : marque une couleur comme terre, pour une image à terres bleutées.

Déplace le curseur de tolérance jusqu’à ce que la côte soit juste.

## Créer la carte {#create}

Choisis le nom, la taille et le sol des terres, puis clique sur **Créer**. La nouvelle carte n’a que des terres et de l’eau. L’image reste derrière ; son opacité se règle dans les paramètres de la Grille de carte. Peins biomes, lacs et villes avec les outils de la Grille de carte. Non testé dans le jeu.

## Peindre et terminer {#finish}

Peins biomes, lacs, rivières, routes, villes (une ville de joueur par joueur, des objets **Ville aléatoire** pour les neutres) et zones de forêt et de montagne avec **Régions**. Ouvre ensuite **Générer sur la carte** choisis **Configurer depuis ma carte** sous **Point de départ** et clique sur **Terminer la carte**. Cela déduit les zones des villes et des masses de terre, relie par des portails les masses de terre coupées par la mer, donne un héros à chaque ville de joueur et remplit les zones marquées. Non testé dans le jeu.

## Remplir des formes {#fills}

**Remplir une forme** donne à une forme le sens choisi sous **Peindre comme** : un type de sol, **Mer ou lac**, **Forêt**, **Montagnes** ou une ville. Le contour blanc montre ce qu’un clic remplira. Les couleurs dans la tolérance comptent, et les trous d’un contour jusqu’au réglage de trou sont fermés, si bien qu’une côte interrompue ne laisse pas déborder le remplissage.

- **Peindre depuis zéro** donne une mer vide à peindre, donc aucune image n’est nécessaire : faites de la terre avec **Pinceau**, **Rectangle**, **Ellipse** et **Remplir une forme**, puis placez des villes.
- **Pinceau** peint là où une forme n’a pas de contour ; **Ville** place la ville d’un joueur ou une ville neutre.
- **Annuler** revient en arrière (20 étapes) ; **Effacer tous les remplissages** vide le calque.
- **Remplir automatiquement** devine types de sol, forêts, montagnes et villes d’après les couleurs de l’image (exactement, si elle utilise les couleurs de la légende) ; corrigez le résultat ou **Annuler**. La molette zoome l’image.
- **Créer** lit ensuite les remplissages : types de sol, lacs et villes, avec zones et portails entre masses de terre. Les remplissages de forêt et de montagne deviennent des indications Régions. Non testé dans le jeu.

## Décrire d’abord, façonner ensuite {#plan-here}

**Décrire** est la première étape : écrivez de quoi parle la carte (royaumes, lacs, dangers) et cochez ce qu’il faut inclure, ou **Passer**. **Continuer vers la forme** mène à la peinture. La ligne **Description** sous les paramètres de la carte montre l’état ; **En écrire une** / **Modifier** / **Vérifier le plan** la rouvrent. **Créer la carte** planifie une description sans plan et demande avant de créer une carte depuis l’image seule (**Écrire une description** ou **Créer sans plan**).

Si le plan nomme des royaumes et que la peinture n’a pas de villes de joueur pour eux, Créer les ajoute, sur la terre près de la position de chaque zone. Votre peinture n’est pas modifiée. Une carte terminée ouvre le panneau « Carte prête » avec ce qui a été ajouté : **Ouvrir dans la Grille de carte** pour modifier, ou **Ajuster les couches** pour les réglages de Générer sur la carte. Non testé dans le jeu.

## D'abord le plan, puis la carte {#create-plan}

Tant que la description n'a pas de plan, le bouton indique **Créer le plan** : il planifie d'abord et ouvre le plan pour relecture, puis **Créer la carte** construit la carte.

## Décrire la carte {#describe}

Dans **Générer sur cette carte**, la zone **Décrire la carte (facultatif)** fonctionne comme pour une carte aléatoire, et avec une image derrière la carte, **Envoyer aussi l’image derrière la carte, pour que le plan la suive** laisse Gemini la lire aussi. Le plan donne alors à chaque zone une position sur l’image, associée aux régions de la carte. **Utiliser ce plan sur la carte** le garde jusqu’au clic sur **Terminer la carte** : les gardes suivent le danger de chaque zone, les villes et les héros reçoivent leurs noms, et l’objectif, la forteresse ennemie, les héros supplémentaires, les objets et l’histoire sont ajoutés ; les quantités (trésors, sites, gardes) suivent aussi le plan. Terre, eau et biomes viennent toujours de l’image elle-même. Seul Gemini lit les images ; l’image est réduite à 1024 px et non conservée. Non testé dans le jeu.

## Peindre sur une carte ouverte {#open-map}

Avec une carte ouverte, **Peindre sur la carte ouverte** (à côté du bouton de création) peint cette image dessus. Réglez d'abord la taille sur celle de la carte ouverte. Les biomes viennent des remplissages. Les remplissages ville ajoutent des villes (celles des joueurs prennent les prochains emplacements libres, pas les numéros peints ; les neutres deviennent aléatoires). Forêt reçoit des arbres, montagne des montagnes, selon le sol, avec jusqu'à 10 % d'autres biomes. L'eau et les cases occupées sont laissées telles quelles. Une seule étape d'annulation. Non testé dans le jeu.

## Limites {#limits}

Seuls les terres et l’eau sont lues dans l’image. Une image de plus de 16 mégapixels est refusée. Application de bureau uniquement.
