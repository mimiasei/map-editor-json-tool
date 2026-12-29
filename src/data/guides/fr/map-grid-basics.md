---
title: Grille de carte : les bases
category: map
order: 1
---

## Parcourir et Peindre {#modes}

- **Parcourir** : cliquez sur une case pour voir ce qu'elle contient. Le champ de recherche trouve des objets par SID ou par nom.
- **Peindre** : choisissez un outil pour modifier la carte (voir [Outils de peinture](guide:paint-tools)).

Échap termine l'outil actif.

## Se déplacer {#navigate}

- Molette : zoom. Glisser avec le bouton droit : déplacer. Flèches : déplacer.
- Boutons de la barre : zoom avant, zoom arrière, **Zoom à 100 %**, **Ajuster à la fenêtre**.

## Mini-carte {#minimap}

La petite carte montre où vous êtes. Cliquez ou glissez dessus pour y aller. Glissez sa barre de titre pour la déplacer, double-cliquez sur le titre pour la remettre en place. L'engrenage règle l'opacité et affiche routes et rivières. Masquez-la avec son X ; l'icône de carte dans la barre d'outils la ramène.

Des numéros marquent le départ de chaque joueur.

## Superpositions {#overlays}

- **Activer/désactiver la superposition des cases bloquées** : les cases rouges sont infranchissables, les vertes sont des entrées d'objets. Le rouge l'emporte là où elles se recouvrent.
- **Remplissage des zones de joueur** : colore les zones de joueur (voir [Zones et zones de joueur](guide:zones-player-areas)).

## Sélectionner et copier {#select}

Avec **Sélection**, la barre est en groupes : **Forme** (**Rectangle**, **Lasso**), **Sélection** (**Inverser**, **Effacer**), **Presse-papiers** (**Copier**, **Coller**, **Pivoter**), **Bibliothèque** et **Sur la zone**. Cliquez sur un objet, Maj+clic pour ajouter, ou tracez. Ctrl+C copie ; la barre montre alors ce que vous collez : X retourne, R tourne, un clic pose, **Annuler** ou Échap arrête. Suppr efface la sélection.

## Que copier {#layers}

Le bandeau sous la barre, **Que copier**, a une pastille par couche : **Objets**, **Eau et altitude**, **Terrain**, **Routes**, **Rivières**, **Peinture de zone**. **Tout** les active toutes. Toutes sauf **Objets** exigent une zone de sélection et sont estompées sans elle. Coller n’écrit que les couches copiées, listées sous **Sera écrit**. Non testé dans le jeu. La flèche à gauche le replie en une ligne qui indique toujours ce qui est copié.

## Zone de sélection {#area}

Un rectangle ou un lasso tracé avec **Sélection** définit aussi la zone de sélection (fourmis marchantes). Tous les outils de peinture, seaux compris, ne modifient alors que les cases à l’intérieur. Maintenez Maj pour ajouter à la zone (le curseur montre une icône d’ajout), Alt pour retirer (une icône de retrait). Ctrl+D désélectionne, Ctrl+Maj+I inverse, Échap efface. **Bord flou** : le long de la limite (1 à 5 cases), les outils d’objets ne placent que des objets franchissables. Non testé dans le jeu.

## Portée du héros {#reach}

Le bouton **Portée du héros** montre jusqu’où un héros de niveau 1 sans compétence de déplacement marche depuis chaque départ. Le curseur règle les jours. Les cases sont teintées par joueur, des lignes marquent chaque jour, et des itinéraires animés à flèches mènent à chaque lieu, tracés seulement pour le joueur qui y arrive en premier (une option montre tous les joueurs) ; des pastilles donnent le type et le jour (des points en dézoomant). **Valeurs de déplacement** (175 points par jour, +40 % hors terrain natal, +80 % sur le sable) : sources de la communauté, non testées dans le jeu, modifiables.

## Favoris {#favorites}

Le bouton **Favoris** ouvre un panneau d'objets et de catégories (Mines, Collines, ...) sur trois colonnes. Faites un clic droit sur un objet de la carte, du navigateur d'objets ou de la base de données du jeu et choisissez **Ajouter aux favoris** ; **Ajouter une catégorie** ajoute une catégorie entière. Cliquez sur une entrée pour la placer : une catégorie place des objets au hasard adaptés au terrain de chaque case. **Enregistrer** et **Charger** gardent les listes dans des fichiers. La base de données du jeu et le navigateur d'objets marquent les favoris et peuvent n'afficher qu'eux. Gardez plusieurs listes et passez de l'une à l'autre avec le menu déroulant. Non testé dans le jeu.

## Réglages de la grille {#settings}

L'engrenage à côté des boutons de zoom règle les textures, la qualité, les lignes et les numéros de la grille, les ombrages et plus. Survolez un réglage pour une courte description. Le premier onglet, **Préréglages**, règle d'un coup les réglages de dessin les plus coûteux (**Faible**, **Moyenne**, **Élevée**, **Ultra**) ; choisissez **Faible** pour les très grandes cartes.

## Remplir la zone {#fill}

Avec une zone de sélection, **Remplir la zone** la remplit comme « Terminer la carte » : elle s'adapte à la densité alentour et prolonge forêts, montagnes, routes et rivières depuis le bord. Une seule étape d'annulation. T répète la dernière action de **Sélection** (remplir, copier ou tourner) sur la sélection courante.

## Embellir {#beautify}

Avec une sélection, **Embellir** (à côté de **Remplir la zone**) améliore la zone selon les règles du générateur de cartes aléatoires. Il n'ajoute ni trésors, ni gardes, ni lacs, ni nouvelles routes. Une seule étape d'annulation ; T la répète. L'outil **Embellir** de la barre d'outils fait de même sur ce que vous peignez au pinceau, au rectangle ou au pot de peinture.

- Les routes peintes deux fois (bandes, échelles, grilles) deviennent une seule ligne.
- Décors, animaux, berges, roseaux, ponts et arbres près des mines, rochers et arbres au pied des montagnes.
- Les pointes d'une case, les taches sèches dans les lacs et les objets enterrés sont corrigés.
- **Adoucir le sol** repeint aussi le sol nu : transitions de biomes douces, petites taches, plages.

Non testé dans le jeu. Sur de grandes cartes, cela peut prendre une minute.

## Ajuster les rencontres {#scale}

**Ajuster les rencontres** augmente ou réduit la force de nombreux gardes d'un pourcentage. Cela agit sur les rencontres sélectionnées ou sur toutes. **Difficulté** restreint le choix ; un aperçu montre la valeur totale avant et après.

## Bibliothèque {#library}

La **Bibliothèque** garde des copies sous un nom : copiez avec **Sélection**, saisissez un nom sous **Enregistrer la copie actuelle**, enregistrez. Cherchez dans la liste et collez-en une, aussi dans une autre carte. **Ouvrir** les montre en images à 100 % de zoom, avec filtres (**Objets seulement**...), tri, renommage et **Coller sur la carte**. **Tout exporter** et **Importer** partagent un fichier. Les objets inconnus des données de jeu chargées sont omis.

## Paramètres de la carte {#map-settings}

**Paramètres de la carte**, dans la barre d'outils, ouvre une boîte avec le titre, la description et des options de la carte, comme **Règles de tournoi**, **Interdiction d'embauche de héros**, **Désactiver l'effet de semaine** et **IA personnalisée**. Survolez une option pour voir ce qu'elle fait.

## Liens de portails {#portal-links}

**Liens de portails**, dans les paramètres de la grille, trace une ligne entre les deux portails de chaque paire : pleine pour un sens double, pointillée avec des flèches (du portail actif vers l'inactif) pour un sens unique. Les lignes gardent leur épaisseur à tout zoom.
