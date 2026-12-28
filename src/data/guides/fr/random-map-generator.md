---
title: Générateur de carte aléatoire
category: generate
order: 1
---

## L'ouvrir {#open}

Ouvrez la flèche à côté de **Nouvelle carte** et cliquez sur **Générer une carte aléatoire** (Ctrl+Alt+R). Choisissez un **Nom de la carte**, une **Taille** et les **Joueurs**, puis **Générer**.

## Classique ou Avancé {#modes}

- **Classique** : seulement les choix principaux, comme **Richesse**, **Complexité**, **Difficulté** et **Eau**.
- **Avancé** : trois pages de réglages détaillés : **Préparation**, **Terrain et biomes** et **Monde et routes**.

## Décrire la carte {#describe}

Cliquez sur **Décrire la carte avec l’IA…** pour ouvrir une fenêtre en deux écrans. **Description** contient votre texte ; les cartes sous **À inclure** y ajoutent une phrase d’exemple. Décrivez la carte avec vos mots, aussi longuement que vous voulez : lieux, qui commence où, objectif, et ce que la carte doit avoir plus ou moins (arbres, montagnes, banques de créatures). Cliquez ensuite sur **Planifier les zones**. Le service de texte (la clé du Créateur d’histoires, Gemini ou Groq) répond par un plan : zones, biomes, danger et liaisons. Sur **Vérification**, le plan est un schéma à côté de la liste des zones ; dépliez une zone pour la renommer ou changer ses réglages, puis **Utiliser ce plan** : il devient le modèle de jeu et règle la taille de la carte. La description quitte l’application ; les offres gratuites ont des limites. Non testé dans le jeu.

## Noms et quête d’objectif {#plan-story}

La première ville de chaque zone reçoit le nom de la zone. Avec **Ajouter aussi une introduction et une quête pour prendre la ville objectif** cochée, la carte reçoit aussi un dialogue d’introduction et une quête qui termine la carte quand vous prenez la ville objectif. Les textes sont en anglais ; le service de texte les écrit s’il est configuré. Le héros d’une zone de départ prend le nom de sa case **Nom du héros** (une copie du héros du jeu sous un nouveau nom). Non testé dans le jeu.

## Comment la carte est gagnée {#goal-kinds}

Le type d’objectif du plan découle de votre formulation et se change sous la liste des zones : prendre la ville objectif, battre les gardes de la zone objectif (monstre ou boss) ou battre le héros ennemi (la zone objectif est alors la zone de départ de l’ennemi). Chacun devient une quête qui termine la carte ; l’objectif de héros surveille ce héros et se déclenche quand il est retiré, même par retraite ou reddition. Non testé dans le jeu.

## Un boss seul dans une zone murée {#lone-boss}

Nommez un personnage à vaincre et un lieu pour lui qui n’est pas une ville (friche, repaire, ruine), et dites qu’il n’a pas de ville. La carte mure alors cette zone et y mène un portail à sens unique ; le boss ne peut pas en sortir.

- Dites-le clairement : « elle n’a pas de ville », « son repaire est scellé ». Nommez sa faction ; avec une image, dites où elle se tient.
- Si le boss dirige une ville (« Vespira dirige Suncinder »), elle est plutôt le héros de cette ville : ni mur ni portail.
- Si le plan a pris la voie de la ville, utilisez **Modifier le plan** : « faire de Vespira un boss isolé sans ville ».
- Le boss appartient au joueur de sa faction. Non testé dans le jeu.

## Quêtes et actes {#story-acts}

Si votre description dit ce que doivent être les quêtes, ou divise le jeu en actes, le plan contient une histoire : des étapes ordonnées (visiter des sites, prendre une ville, battre des gardes, une récompense, un choix) liées aux zones citées. Chaque étape commence quand la précédente est finie. Sans ces précisions, vous obtenez la quête d’objectif simple. Non testé dans le jeu.

## Modifier le plan {#refine}

Sur **Vérification**, sous le schéma, **Modifier le plan** prend un souhait comme « rendre le Mordor plus dur » ou « ajouter un troisième joueur ». Le service reçoit votre description, le plan actuel (avec vos modifications) et le souhait, puis renvoie le plan complet ; le panneau liste ce qui a changé. **Annuler la dernière modification** rétablit le plan précédent. Chaque zone se déplie pour montrer ses biomes (cliquez pour changer, de 1 à 3), sa taille et son danger.

## Ce qu'une description peut définir {#describe-sets}

| Partie | Ce que vous pouvez demander |
| --- | --- |
| Carte | Taille de S à XL ; 4 à 12 zones, chacune avec un nom, un rôle (départ, neutre, trésor, objectif), 1 à 3 biomes, une taille et un danger de 1 à 5 ; liens entre zones : route, gardé ou portail |
| Joueurs | 1 à 8 zones de départ, chacune avec un héros nommé et, si vous en nommez une, une faction (Temple, Necropolis, Dungeon, Grove, Hive ou Schism) ; « 6 villes » signifie 6 joueurs, sauf si vous dites que certaines sont neutres; des héros supplémentaires nommés (un sbire) près de la ville d'une zone de départ |
| Objets | Un objet personnalisé qu'un héros porte dès le premier tour (arme, main gauche, casque, armure, cape, bottes, anneau ou ceinture), comme un sabre laser fait d'une épée. Il copie un vrai objet de ce type : sa puissance est celle de cet objet, seuls le nom et le texte sont nouveaux. Non testé dans le jeu |
| Difficulté | Le danger de chaque zone (de 1 à 5) fixe la force de ses gardes et de ses entrées ; un lien gardé est encore plus dur. La zone de départ du héros ennemi est une forteresse : elle reçoit un danger et un anneau de gardes puissants autour de sa ville. Les zones contiennent une fois et demie plus de trésors et de sites par case que le grand modèle du jeu. Demandez beaucoup de trésors ou une carte pleine de choses à trouver pour environ le double, ou une carte clairsemée pour environ la moitié. Non testé dans le jeu |
| Nom de la carte | Le nom que la description donne au monde ou au pays, ou un nom inventé par le service. Il devient le nom du projet et le préfixe des textes, quêtes et héros créés ; modifiable dans la zone du nom |
| Monstres hebdomadaires | Des monstres qui apparaissent sur la carte au début de chaque semaine : combien, quels niveaux (1 à 7) et, au choix, une faction. Une quête cachée les fait apparaître sur des terres libres pendant 12 semaines ; non testé dans le jeu |
| Objectif | Prendre une ville, vaincre les gardes d'une zone ou vaincre le héros ennemi. Un boss sans ville (il se tient dans une friche ou un repaire) est seul dans une zone murée où mène un portail à sens unique ; non testé dans le jeu |
| Paysage et sites | Arbres, montagnes, rochers, paysage en général, trésors, sites et gardes en aucun, peu, normal ou beaucoup ; familles de sites exclues (banques de créatures, habitations, sanctuaires et plus) |
| Histoire | Quêtes et actes : jusqu'à 10 étapes (intro, visiter des sites, prendre une ville, vaincre des gardes, ressources, un minuteur, une récompense, un choix, un final), chacune liée à une zone |

## Ce qu'elle ne peut pas définir {#describe-limits}

- L'emplacement d'une zone sur la carte (ouest, milieu, côte), les frontières, les rivières ou une chaîne de montagnes précise. Ils sont listés sous **Non appliqué (aucun réglage correspondant)** dans le plan.
- Un objet ou une unité nommés, ou un objet pour un héros. Un héros reçoit seulement un nom ; sa faction est aléatoire.
- Les textes sont toujours écrits d'abord en anglais. **Écrire aussi les textes en :** ajoute une langue du jeu, traduite de l'anglais (polonais, russe ou chinois par exemple). Il faut le service de texte.
- Les trésors et les gardes changent peu avec un modèle de jeu. Tout ceci n'est pas testé dans le jeu.

## Niveau du modèle {#model-level}

Dans les réglages de **Rédacteur de texte**, **Niveau du modèle** choisit le modèle Gemini. **Léger** est le moins cher et les clés gratuites le couvrent. **Standard** est le dernier modèle Flash et **Avancé** le dernier modèle Pro : ils suivent mieux les longues descriptions mais consomment plus de quota. Un niveau que votre clé ne peut pas utiliser retombe sur le niveau inférieur.

## La réponse du service {#describe-log}

Pour voir comment le service a lu votre description, ouvrez le journal de l'application (`%LOCALAPPDATA%\com.oe.map-editor\logs`). Chaque plan y écrit votre description, la réponse brute et le plan retenu par l'application. La clé n'est jamais journalisée.

## Modèle de jeu {#template}

**Utiliser un modèle de jeu…** construit la carte à partir d'un des modèles du jeu. Le modèle fixe alors les joueurs, les héros, la richesse, les objets et l'eau, et ces réglages deviennent grisés.

## Graine {#seed}

La même **Graine** donne la même carte. **Retirer la graine** en choisit une nouvelle. Vous pouvez saisir une graine exacte sur la page **Préparation** de **Avancé**.

## Aperçu {#preview}

**Aperçu en direct** (sur la carte **Aperçu de la carte**, sur chaque page) montre le terrain avant les objets et se met à jour quand vous changez les réglages du terrain. **Terrain uniquement** s'arrête après le terrain.

## Résultat {#result}

**Ouvrir la carte** charge la carte dans la grille de carte. **Régénérer** relance avec les mêmes réglages. **Enregistrer le modèle…** et **Charger un modèle…** conservent vos réglages.

Vérifiez le résultat avec **Vérifier la carte** (les onglets **Valider** et **Équité**).

## Ajouter à une carte existante {#generate-on-map}

**Générer sur la carte** ajoute décors et objets interactifs générés à la carte ouverte.

## Interdictions {#bans}

Les **Factions interdites** n'ont ni ville de départ ni ville neutre ; un départ sur ces terres reçoit une faction autorisée au hasard. **Sorts bannis** et **Artefacts bannis** ouvrent une liste avec onglets, filtres et recherche ; cochez ce que la carte ne doit pas contenir.
