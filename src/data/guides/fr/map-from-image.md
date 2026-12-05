---
title: Carte à partir d’une image
category: generate
order: 3
---

## Démarrer {#start}

Clique sur **Carte à partir d’une image…** (application de bureau, vue carte) puis sur **Choisir une image…**. Toute image d’un monde convient : une carte peinte, une capture, un atlas. Elle n’est lue que sur cet ordinateur, sauf si vous choisissez de l’envoyer avec une description (voir Décrire la carte).

## Choisir la mer {#sea}

Clique sur la mer dans l’image. L’aperçu à droite montre les terres et l’eau de la future carte.

- **La mer** : le clic suivant remplace la couleur de la mer.
- **Plus de mer** : ajoute une couleur, pour une mer dont les hauts-fonds sont très différents.
- **Terre** : marque une couleur comme terre, pour une image à terres bleutées.

Déplace le curseur de tolérance jusqu’à ce que la côte soit juste.

## Créer la carte {#create}

Choisis le nom, la taille et le sol des terres, puis clique sur **Créer**. La nouvelle carte n’a que des terres et de l’eau. L’image reste derrière ; son opacité se règle dans les paramètres de la Grille de carte. Peins biomes, lacs et villes avec les outils de la Grille de carte. Non testé dans le jeu.

## Peindre et terminer {#finish}

Peins biomes, lacs, rivières, routes, villes (une ville de joueur par joueur, des objets **Ville aléatoire** pour les neutres) et zones de forêt et de montagne avec **Régions**. Ouvre ensuite **Générer sur la carte** et clique sur **Terminer la carte** avec **Carte peinte** cochée. Cela déduit les zones des villes et des masses de terre, relie par des portails les masses de terre coupées par la mer, donne un héros à chaque ville de joueur et remplit les zones marquées. Non testé dans le jeu.

## Remplir des formes {#fills}

Sous l’onglet **Image**, **Remplir une forme** donne à une forme le sens choisi sous **Peindre comme** : un type de sol, **Mer ou lac**, **Forêt**, **Montagnes** ou une ville. Le contour blanc montre ce qu’un clic remplira. Les couleurs dans la tolérance comptent, et les trous d’un contour jusqu’au réglage de trou sont fermés, si bien qu’une côte interrompue ne laisse pas déborder le remplissage.

- **Partir d’une carte vide** donne une mer vide à peindre, donc aucune image n’est nécessaire : faites de la terre avec **Pinceau**, **Rectangle**, **Ellipse** et **Remplir une forme**, puis placez des villes. Demande une taille de carte carrée.
- **Pinceau** peint là où une forme n’a pas de contour ; **Ville** place la ville d’un joueur ou une ville neutre.
- **Annuler** revient en arrière (20 étapes) ; **Effacer tous les remplissages** vide le calque.
- **Remplir automatiquement** devine types de sol, forêts, montagnes et villes d’après les couleurs de l’image (exactement, si elle utilise les couleurs de la légende) ; corrigez le résultat ou **Annuler**. Ctrl + molette zoome l’image.
- **Créer** lit ensuite les remplissages : types de sol, lacs et villes, avec zones et portails entre masses de terre. Les remplissages de forêt et de montagne deviennent des indications Régions. Demande une taille de carte carrée. Non testé dans le jeu.

## Le plan dans la même fenêtre {#plan-here}

La zone de description à gauche et l’onglet **Plan** fonctionnent comme pour une carte aléatoire. Avec un plan, **Créer** fait la carte depuis l’image puis la termine avec Générer sur la carte et le plan ; sans plan, vous peignez et terminez vous-même.

## Décrire la carte {#describe}

Dans **Générer sur cette carte**, la zone **Décrire la carte (facultatif)** fonctionne comme pour une carte aléatoire, et avec une image derrière la carte, **Envoyer aussi l’image derrière la carte, pour que le plan la suive** laisse Gemini la lire aussi. Le plan donne alors à chaque zone une position sur l’image, associée aux régions de la carte. **Utiliser ce plan sur la carte** le garde jusqu’au clic sur **Terminer la carte** : les gardes suivent le danger de chaque zone, les villes et les héros reçoivent leurs noms, et l’objectif, la forteresse ennemie, les héros supplémentaires, les objets et l’histoire sont ajoutés ; les quantités (trésors, sites, gardes) suivent aussi le plan. Terre, eau et biomes viennent toujours de l’image elle-même. Seul Gemini lit les images ; l’image est réduite à 1024 px et non conservée. Non testé dans le jeu.

## Limites {#limits}

Seuls les terres et l’eau sont lues dans l’image. Une image de plus de 16 mégapixels est refusée. Application de bureau uniquement.
