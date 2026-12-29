---
title: Ihre Karte testen
category: troubleshooting
order: 1
---

## Aufgaben sind im HoMM:OE-Karteneditor nicht sichtbar

Questlogik, Zähler und Auslöser stehen in der .map, aber der Karteneditor des Spiels zeigt nur die visuelle Ebene (Gelände, Objekte, Helden). Das Spiel liest die Aufgaben zur Laufzeit.

> **Warnung:** Um deine Aufgaben wirken zu sehen, spiele die Karte im Spiel. Im Karteneditor des Spiels erscheinen sie nicht.

## Der Testablauf

1. Änderungen in diesem Editor vornehmen
2. Speichern (Strg+S), dann auf **Veröffentlichen** klicken
3. Das Spiel starten und die Karte laden
4. Das Szenario testen, dann wiederholen
5. Läuft etwas nicht, sende die Zeilen aus `Player.log`

## Wo die Aufgaben gespeichert sind

Speichern und **Veröffentlichen** schreiben die Aufgaben in die .map selbst. Die .json daneben ist die eigene Kopie des Editors; das Spiel liest sie nicht. Entpacke oder bearbeite die Karte nicht von Hand. Das erste Speichern legt eine .bak-Kopie des Originals an.

## Zuerst validieren

Klicken Sie vor dem Testen im Spiel in der Werkzeugleiste auf **Karte prüfen**. Der Validator erkennt:

- Fehlende Lokalisierungstokens
- Zählerverweise, die nicht zu deklarierten Zählern passen
- Verweise auf Aufgaben-/Teilaufgaben-SIDs, die nicht existieren
- Leere Pflichtparameter

Beheben Sie alle Fehler vor dem Testen. Warnungen sind nur informativ — das Spiel läuft möglicherweise trotzdem korrekt.

## Tipps für schnelle Iteration

- Nutzen Sie `CounterSet`, um den Aufgabenstand in einem Testauslöser vorzuspulen (z. B. `quest_stage` in Zug 1 auf 5 setzen, um die Logik des späten Spiels zu testen)
- Nutzen Sie `SpawnHero`, um einen bestimmten Helden zu platzieren, wenn Sie Bedingungen testen, die einen vorhandenen Helden erfordern
- Nutzen Sie `RevealFogOfWar` zu Kartenbeginn mit großem Radius, um beim Testen alles zu sehen
