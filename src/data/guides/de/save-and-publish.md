---
title: Speichern und veröffentlichen
category: check
order: 2
---

## Speichern {#save}

Strg+S speichert die .map. Aufgaben werden in die .map geschrieben; die Szenario-JSON daneben ist die eigene Kopie des Editors. **Speichern unter** (Strg+Umschalt+S) erzeugt eine neue Datei.

## Veröffentlichen {#publish}

Das Spiel erhält deine Dialoge, Texte und eigenen Inhalte nur über **Veröffentlichen**. Es bettet die Aufgaben in die .map ein, schreibt die Szenario-JSON und legt die ZIP in den StreamingAssets-Ordner des Spiels.

- Fehler verhindern das Veröffentlichen. Warnungen nicht.
- Die Schaltfläche Veröffentlichen zeigt einen Punkt, solange es unveröffentlichte Änderungen gibt.
- Nach dem Speichern erinnert dich ein Hinweis ans Veröffentlichen.

## Namen müssen eindeutig sein {#names}

Das Spiel lädt jede ZIP neben seiner Core.zip, und eine wiederholte Dialog-ID oder ein wiederholtes Text-Token in einer ZIP ersetzt das andere. Beginne deine eigenen IDs mit dem Kartennamen.

## Nach einem Spiel-Update {#updates}

Ein Steam-Update kann ZIPs entfernen. Veröffentliche erneut, um sie wiederherzustellen.

## Kartenidentität {#identity}

Das Spiel unterscheidet Karten an einem Hash in der .map. Zwei Dateien mit demselben Hash verwirren es: Die Wahl der einen kann die andere laden, eine Kopie braucht also ihren eigenen. **Speichern unter** mit neuem Namen gibt der Kopie jetzt einen neuen Hash (im Spiel noch nicht getestet). Eine Karte mit demselben Titel wie eine andere gelistete wird aus der Liste ausgeblendet.
