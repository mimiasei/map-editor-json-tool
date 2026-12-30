---
title: Karte aus Bild
category: generate
order: 3
---

## Start {#start}

Klicke auf **AI Map Setup** (Desktop-App, Kartenansicht) und **Bild hochladen**, dann **Bild wählen…**. Jedes Bild einer Welt geht: eine gemalte Karte, ein Screenshot, ein Atlas. Es wird nur auf diesem Computer gelesen, es sei denn, du sendest es mit einer Beschreibung (siehe Die Karte beschreiben).

## Das Meer wählen {#sea}

Klicke im Bild auf das Meer. Die Karte **Kachelergebnis** rechts zeigt Land und Wasser der späteren Karte.

- **Das Meer**: der nächste Klick ersetzt die Meerfarbe.
- **Mehr Meer**: fügt eine Farbe hinzu, für ein Meer mit sehr anderem Flachwasserband.
- **Land**: markiert eine Farbe als Land, für ein Bild mit bläulichem Land.

Verschiebe den Toleranz-Regler, bis die Küste stimmt.

## Die Karte erstellen {#create}

Lege Namen, Größe und Boden des Landes fest und klicke auf **Erstellen**. Die neue Karte hat nur Land und Wasser. Das Bild bleibt dahinter; seine Deckkraft stellst du in den Einstellungen des Kartenrasters ein. Male Biome, Seen und Städte mit den Werkzeugen des Kartenrasters. Im Spiel ungetestet.

## Malen und fertigstellen {#finish}

Male Biome, Seen, Flüsse, Straßen, Städte (eine Spielerstadt pro Spieler, **Zufallsstadt**-Objekte für neutrale) sowie Wald- und Berggebiete mit **Regionen**. Öffne dann **Auf Karte generieren** wähle unter **Ausgangspunkt** **Aus meiner Karte einrichten** und klicke auf **Karte fertigstellen**. Das leitet die Zonen aus Städten und Landmassen ab, verbindet vom Meer getrennte Landmassen mit Portalen, gibt jeder Spielerstadt einen Helden und füllt die markierten Gebiete. Im Spiel ungetestet.

## Flächen füllen {#fills}

**Fläche füllen** gibt einer Fläche die Bedeutung, die du unter **Malen als** wählst: eine Bodenart, **Meer oder See**, **Wald**, **Berge** oder eine Stadt. Der weiße Umriss zeigt, was ein Klick füllt. Farben innerhalb der Toleranz zählen, und Lücken im Umriss bis zur Lückeneinstellung werden geschlossen, damit eine unterbrochene Küstenlinie die Füllung nicht auslaufen lässt.

- **Von leer malen** gibt ein leeres Meer zum Bemalen, ein Bild ist also nicht nötig: mache Land mit **Pinsel**, **Rechteck**, **Ellipse** und **Fläche füllen**, setze dann Städte.
- **Pinsel** malt dort, wo eine Fläche keinen Umriss hat; **Stadt** setzt die Stadt eines Spielers oder eine neutrale.
- **Rückgängig** geht zurück (20 Schritte); **Alle Füllungen löschen** leert die Ebene.
- **Automatisch füllen** schätzt Bodenarten, Wälder, Berge und Städte aus den Farben des Bildes (genau, wenn es die Farben der Legende nutzt); bearbeite das Ergebnis oder nutze **Rückgängig**. Das Mausrad zoomt das Bild.
- **Erstellen** liest dann die Füllungen: Bodenarten, Seen und Städte, mit Zonen und Portalen zwischen Landmassen. Wald- und Berg-Füllungen werden zu Regionen-Hinweisen. Im Spiel ungetestet.

## Erst beschreiben, dann formen {#plan-here}

**Beschreiben** ist der erste Schritt: schreibe, worum es in der Karte geht (Königreiche, Seen, Gefahren), und hake an, was enthalten sein soll, oder **Überspringen**. **Weiter zur Form** führt zum Malen. Die Zeile **Beschreibung** unter den Karteneinstellungen zeigt den Stand; **Schreiben** / **Bearbeiten** / **Plan prüfen** öffnen sie wieder. **Karte erstellen** plant eine Beschreibung ohne Plan und fragt nach, bevor eine Karte nur aus dem Bild entsteht (**Beschreibung schreiben** oder **Ohne Plan erstellen**).

Nennt der Plan Königreiche und das Bild hat keine Spielerstädte dafür, fügt Erstellen sie hinzu, auf Land nahe der Position der jeweiligen Zone. Dein Bild bleibt unverändert. Eine fertige Karte öffnet das Fenster „Karte fertig“ mit dem Hinzugefügten: **Im Kartenraster öffnen** zum Bearbeiten, oder **Ebenen anpassen** für die Einstellungen von Auf der Karte generieren. Im Spiel ungetestet.

## Erst Plan, dann Karte {#create-plan}

Hat die Beschreibung noch keinen Plan, heißt die Schaltfläche **Plan erstellen**: Sie plant zuerst und öffnet den Plan zur Prüfung, dann baut **Karte erstellen** die Karte.

## Die Karte beschreiben {#describe}

In **Auf dieser Karte generieren** funktioniert das Feld **Karte beschreiben (optional)** wie bei einer Zufallskarte, und mit einem Bild hinter der Karte lässt **Auch das Bild hinter der Karte senden, damit der Plan ihm folgt** Gemini es ebenfalls lesen. Der Plan gibt dann jeder Zone eine Position auf dem Bild, die den Regionen der Karte zugeordnet wird. **Diesen Plan auf der Karte verwenden** behält ihn, bis du auf **Karte fertigstellen** klickst: Wachen skalieren mit der Gefahr jeder Zone, Städte und Helden bekommen ihre Namen, und das Ziel, die gegnerische Festung, zusätzliche Helden, Gegenstände und die Geschichte kommen hinzu; auch die Mengen (Schätze, Stätten, Wachen) folgen dem Plan. Land, Wasser und Biome kommen immer aus dem Bild selbst. Nur Gemini liest Bilder; das Bild wird auf 1024 px verkleinert und nicht gespeichert. Im Spiel ungetestet.

## Auf eine geöffnete Karte malen {#open-map}

Ist eine Karte geöffnet, malt **Auf geöffnete Karte malen** (neben der Schaltfläche zum Erstellen) Land und Wasser des Bildes darauf, statt eine neue Karte zu machen. Stelle zuerst die Kartengröße der geöffneten Karte ein. Biome kommen aus den Füllungen. Stadtfüllungen fügen Städte hinzu: Spielerstädte nehmen die nächsten freien Spielerplätze (in Kartenreihenfolge, nicht nach den gemalten Nummern), neutrale werden zu zufälligen Städten. Waldfüllungen bekommen Bäume, Bergfüllungen Berge, passend zum Untergrund, mit bis zu 10 % aus anderen Biomen (nie einem mit starkem Kontrast). Wasser und von Objekten belegte Felder bleiben unberührt. Ein Rückgängig-Schritt. Im Spiel ungetestet.

## Grenzen {#limits}

Aus dem Bild werden nur Land und Wasser gelesen. Ein Bild über 16 Megapixel wird abgelehnt. Nur in der Desktop-App.
