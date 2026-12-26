---
title: Eigene Spieldaten
category: quests
order: 3
---

## Wo sie sind {#where}

Die Seitenleiste hat **Benutzerdefinierte Helden**, **Benutzerdefinierte Objekte**, **Benutzerdefinierte Artefakte** und **Benutzerdefinierte Effekte**. Mit der Hinzufügen-Schaltfläche einer Gruppe legst du einen an, per Klick bearbeitest du einen. Lade vorher `Core.zip` (**Spieldatenbank**): die Editoren klonen echte Spieldaten.

## Klonen oder bauen {#clone}

Jeder Editor kann einen echten Eintrag klonen (alle Felder starten mit seinen Werten), unter einer neuen ID. Die ID muss eindeutig sein und wird auch zum Dateinamen. Held, Artefakt oder Effekt lassen sich auch von Grund auf mit leeren Werten bauen.

## Helden {#heroes}

Ein eigener Held hat Fraktion, Klassentyp, Startstufe, Fertigkeiten, Zauber, Truppe und **Startartefakte**. Die Artefakte vergibt eine erzeugte Aufgabe in der ersten Runde. Bei einem Helden aus einer Spawn-Aktion kommen sie direkt nach dem Spawn.

## Spielansicht eines Helden {#hero-game-view}

Der Editor hat zwei Ansichten, oben rechts umschaltbar. **Formular** zeigt alle Felder in Karten. **Spielansicht** zeigt das Heldenfenster des Spiels: Porträt, Einheit, Fertigkeit, Artefakt oder Wert anklicken zum Ändern, Startzauber über das Zauberbuch. Die Grafiken stammen aus derselben Extraktion wie **Spiel-Skin**; fehlen sie, bietet die Spielansicht das Extrahieren an. Felder ohne Platz im Fenster (ID, Textkennungen, Kosten, Angriffstempo, Biom) stehen im **Formular**.

## Objekte {#objects}

Ein eigenes Objekt übernimmt das Aussehen eines echten Objekts (**Basisobjekt**) samt Größe, Drehpunkt und Interaktionsfeldern; ein Held löst es aus, indem er auf einem grünen Feld steht. Sein **Natives Verhalten** stammt vom geklonten Objekt.

## Artefakte und Effekte {#items}

Ein eigenes Artefakt hat Symbol, Werte und Boni und kann das Bodenmodell eines anderen Artefakts leihen. Ein eigener Effekt ist **Positiv (Buff)** oder **Negativ (Debuff)** und hat Dauer und Wiederanwendungsregel. Andere Aufgaben können einen Effekt über seine ID ansprechen.

## Namen und Veröffentlichen {#publish}

Namen und Beschreibungen werden direkt in die Daten geschrieben, ohne Lokalisierung. Eigene Daten kommen mit **Veröffentlichen** ins Zip der Karte. Noch nicht im Spiel erprobt: prüfe jedes nach dem Veröffentlichen und sende bei Fehlern die `Player.log`-Zeilen.
