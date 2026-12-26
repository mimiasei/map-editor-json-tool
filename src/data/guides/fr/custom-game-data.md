---
title: Données de jeu personnalisées
category: quests
order: 3
---

## Où les trouver {#where}

La barre latérale contient **Héros personnalisés**, **Objets personnalisés**, **Artefacts personnalisés** et **Effets personnalisés**. Le bouton d'ajout d'un groupe en crée un ; cliquez sur une entrée pour la modifier. Chargez d'abord `Core.zip` (**Base de données du jeu**) : les éditeurs clonent de vraies données.

## Cloner ou créer {#clone}

Chaque éditeur peut cloner une vraie entrée (chaque champ part de ses valeurs) sous un nouvel id. L'id doit être unique et devient aussi le nom du fichier. Un héros, un artefact ou un effet peut aussi être créé de zéro, avec des valeurs vides.

## Héros {#heroes}

Un héros personnalisé a une faction, un type de classe, un niveau de départ, des compétences, des sorts, une escouade et des **Artefacts de départ**. Une quête générée les donne au premier tour. Pour un héros créé par une action, ils sont donnés juste après la création.

## Vue du jeu d’un héros {#hero-game-view}

L'éditeur a deux vues, à basculer en haut à droite. **Formulaire** montre tous les champs dans des cartes. **Vue du jeu** montre la fenêtre de héros du jeu : cliquez sur le portrait, une unité, une compétence, un artefact ou une valeur pour la modifier, et sur le livre de sorts pour les sorts de départ. Les graphismes viennent de la même extraction que **Habillage du jeu** ; s'ils manquent, la Vue du jeu propose de les extraire. Les champs sans place dans la fenêtre (ID, identifiants de texte, coût, vitesse d'attaque, biome) sont dans **Formulaire**.

## Objets {#objects}

Un objet personnalisé reprend l'apparence d'un vrai **Objet de base**, avec sa taille, son pivot et ses cases d'interaction : un héros le déclenche en se tenant sur une case verte. Son **Comportement natif** vient de l'objet cloné.

## Artefacts et effets {#items}

Un artefact personnalisé a une icône, des statistiques et des bonus, et peut emprunter le modèle au sol d'un autre artefact. Un effet personnalisé est **Positif (bonus)** ou **Négatif (malus)** et a une durée et une règle de réapplication. D'autres quêtes peuvent le désigner par son id.

## Noms et publication {#publish}

Les noms et descriptions sont écrits directement dans les données, sans localisation. Les données personnalisées entrent dans le zip de la carte avec **Publier**. Pas encore essayé en jeu : vérifiez chacune après publication et envoyez les lignes de `Player.log` en cas d'échec.
