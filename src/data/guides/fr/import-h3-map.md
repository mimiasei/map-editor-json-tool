---
title: Importer une carte H3
category: generate
order: 2
---

## Importer {#import}

Chargez d'abord les données du jeu (**Plus** → **Données du jeu**). Cliquez ensuite sur **Importer une carte H3…** et **Choisir un fichier et importer…**. La carte .h3m s'ouvre comme nouvelle carte.

## Ce qui est converti {#converted}

- Terrain, décor, villes, monstres, ressources et portails.
- Une condition de victoire, quand on peut en créer une.
- Les villes qui n'appartenaient à aucun joueur restent neutres.
- Les événements chronométrés deviennent des quêtes. Un événement destiné à certains joueurs ne leur est montré qu'à eux (non testé dans le jeu).
- Une dernière passe de correction automatique déplace les objets qui bloquent entrées ou passages.

## Navires et îles {#ships}

Olden Era n'a pas de bateaux, donc chaque chantier naval devient un portail sur son île, et chaque île reçoit une paire de portails à double sens vers une île centrale. Un héros peut ainsi atteindre chaque île, comme avec un navire. Pas testé en jeu.

## Table de correspondance {#mapping}

**Plus** → **Correspondance des objets H3** montre en quel objet d'Olden Era chaque objet H3 devient. Vos modifications sont conservées et servent à l'import suivant.

## Lire le rapport {#report}

La fenêtre d'import liste ce qui n'a pu être corrigé : portails sans partenaire, objets inaccessibles, joueurs isolés, objets hors de la carte source. **Enregistrer le rapport…** et **Enregistrer le détail (CSV)…** le conservent.

## Ensuite {#after}

1. Cliquez sur **Vérifier la carte** et corrigez ce qui est listé (voir [Valider et corriger](guide:validate-and-fix)).
2. Vérifiez gardes et récompenses : les forces de H3 diffèrent d'Olden Era.
3. Jouez-la dans le jeu. Une carte convertie n'est pas testée tant qu'elle n'a pas été jouée.
