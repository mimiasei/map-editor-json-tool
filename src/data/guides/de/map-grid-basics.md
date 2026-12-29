---
title: Kartenraster – Grundlagen
category: map
order: 1
---

## Durchsuchen und Malen {#modes}

- **Durchsuchen**: Klicke auf ein Feld, um zu sehen, was darauf liegt. Mit dem Suchfeld findest du Objekte nach SID oder Name.
- **Malen**: Wähle ein Werkzeug, um die Karte zu ändern (siehe [Mal-Werkzeuge](guide:paint-tools)).

Esc beendet das aktive Werkzeug.

## Bewegen {#navigate}

- Mausrad: zoomen. Ziehen mit der rechten Maustaste: verschieben. Pfeiltasten: verschieben.
- Schaltflächen: vergrößern, verkleinern, **Auf 100 % zoomen**, **An Fenster anpassen**.

## Minikarte {#minimap}

Die kleine Karte zeigt, wo du bist. Klicke oder ziehe darauf, um dorthin zu springen. Ziehe die Titelleiste, um sie zu verschieben, und doppelklicke den Titel, um sie zurückzusetzen. Das Zahnrad stellt die Deckkraft ein und zeigt Straßen und Flüsse. Blende sie mit ihrem X aus; das Karten-Symbol in der Symbolleiste holt sie zurück.

Zahlen markieren den Start jedes Spielers.

## Überlagerungen {#overlays}

- **Überlagerung blockierter Kacheln umschalten**: Rote Felder sind nicht begehbar, grüne Felder sind Objekteingänge. Rot gewinnt, wo sie sich überlappen.
- **Füllung der Spielerbereiche**: färbt die Spielerbereiche (siehe [Zonen und Spielerbereiche](guide:zones-player-areas)).

## Auswählen und kopieren {#select}

Mit **Auswahl** ist die Leiste in Gruppen geteilt: **Form** (**Rechteck**, **Lasso**), **Auswahl** (**Umkehren**, **Aufheben**), **Zwischenablage** (**Kopieren**, **Einfügen**, **Drehen**), **Bibliothek** und **Auf dem Bereich**. Klicke ein Objekt an, Umschalt+Klick fügt hinzu, oder ziehe auf. Strg+C kopiert; die Leiste zeigt dann, was du einfügst: X spiegelt, R dreht, Klick setzt ab, **Abbrechen** oder Esc beendet. Entf löscht die Auswahl.

## Was kopiert wird {#layers}

Der Streifen unter der Leiste, **Was kopiert wird**, hat pro Ebene einen Chip: **Objekte**, **Wasser & Höhe**, **Gelände**, **Straßen**, **Flüsse**, **Zonenfarbe**. **Alles** schaltet alle ein. Alle außer **Objekte** brauchen einen Auswahlbereich und sind ohne ihn abgeblendet. Einfügen schreibt nur die kopierten Ebenen, aufgelistet unter **Wird geschrieben**. Im Spiel nicht getestet. Der Pfeil links klappt ihn zu einer Zeile zusammen, die weiter zeigt, was kopiert wird.

## Auswahlbereich {#area}

Ein mit **Auswahl** aufgezogenes Rechteck oder Lasso legt auch den Auswahlbereich fest (laufende Ameisen). Jedes Malwerkzeug, auch die Füllung, ändert dann nur Felder darin. Mit gedrückter Umschalttaste fügst du dem Bereich hinzu (der Cursor zeigt ein Hinzufügen-Symbol), mit Alt nimmst du weg (ein Entfernen-Symbol). Strg+D hebt auf, Strg+Umschalt+I kehrt um, Esc löscht. **Weicher Rand**: entlang der Grenze (1-5 Felder) setzen Objektwerkzeuge nur begehbare Objekte. Im Spiel nicht getestet.

## Heldenreichweite {#reach}

Die Schaltfläche **Heldenreichweite** zeigt, wie weit ein Held der Stufe 1 ohne Bewegungsfähigkeiten von jedem Spielerstart läuft. Der Regler stellt die Tage ein. Felder sind nach Spieler getönt, Linien markieren jeden Tag, animierte Routen mit Pfeilen führen zu jedem Besuchsort, gezeichnet nur für den Spieler, der zuerst dort ist (eine Option zeigt alle); Plaketten zeigen Art und Tag (beim Herauszoomen Punkte). Begegnungen sind aus, bis du sie einschaltest. **Bewegungswerte** (175 Punkte pro Tag, +40 % außerhalb des heimischen Geländes, +80 % auf Sand) stammen aus Community-Quellen: im Spiel ungetestet, änderbar.

## Favoriten {#favorites}

Die Schaltfläche **Favoriten** öffnet ein Fenster mit Objekten und Kategorien (Minen, Hügel, ...) in drei Spalten. Klicken Sie mit rechts auf ein Objekt auf der Karte, im Objektbrowser oder in der Spieledatenbank und wählen Sie **Zu Favoriten hinzufügen**; **Kategorie hinzufügen** fügt eine ganze Kategorie hinzu. Ein Klick auf einen Eintrag platziert ihn: Eine Kategorie setzt zufällige Objekte, die zum Gelände jedes Feldes passen. **Speichern** und **Laden** halten Listen in Dateien. Spieledatenbank und Objektbrowser markieren Favoriten und können nur sie zeigen. Mehrere Listen sind möglich, umgeschaltet wird über das Dropdown. Im Spiel ungetestet.

## Rastereinstellungen {#settings}

Das Zahnrad neben den Zoom-Schaltflächen stellt Texturen, Qualität, Gitterlinien und Zahlen, Schattierung und mehr ein. Fahre über eine Einstellung für eine kurze Beschreibung. Der erste Reiter, **Voreinstellungen**, setzt die rechenintensivsten Zeichen-Einstellungen auf einmal (**Gering**, **Mittel**, **Hoch**, **Ultra**); wähle **Gering** für sehr große Karten.

## Bereich füllen {#fill}

Mit einem Auswahlbereich füllt **Bereich füllen** ihn wie „Karte fertigstellen“: Er passt sich der Dichte der Umgebung an und setzt Wälder, Berge, Straßen und Flüsse vom Rand aus fort. Ein Rückgängig-Schritt. T wiederholt die letzte Aktion von **Auswahl** (Füllen, Kopieren oder Drehen) auf der aktuellen Auswahl.

## Verschönern {#beautify}

Mit einer Auswahl verbessert **Verschönern** (neben **Bereich füllen**) den Bereich nach den Regeln des Zufallskarten-Generators. Es fügt keine Schätze, Wächter, Seen oder neuen Straßen hinzu. Ein Rückgängig-Schritt; T wiederholt es. Das Werkzeug **Verschönern** in der Werkzeugleiste tut dasselbe mit allem, was du mit Pinsel, Rechteck oder Eimer übermalst.

- Doppelt gemalte Straßen (Bänder, Leitern, Gitter) werden zu einer Linie.
- Landschaft, Tiere, Flussufer, Schilf, Brücken und Bäume an Minen sowie Felsen und Bäume am Fuß von Bergen.
- Einzelne Felder-Spitzen, trockene Flecken in Seen und verschüttete Pickups werden behoben.
- **Boden glätten** malt auch freien Boden um: weiche Biomübergänge, kleine Flecken, Strände.

Im Spiel ungetestet. Auf großen Karten kann es eine Minute dauern.

## Begegnungen skalieren {#scale}

**Begegnungen skalieren** erhöht oder senkt die Stärke vieler Wächter auf einmal um einen Prozentsatz. Es wirkt auf die gewählten Begegnungen oder auf alle. Mit **Schwierigkeit** schränkst du es ein; eine Vorschau zeigt den Gesamtwert davor und danach.

## Bibliothek {#library}

Die **Bibliothek** speichert Kopien unter einem Namen: mit **Auswahl** kopieren, unter **Aktuelle Kopie speichern** einen Namen eingeben, speichern. Die Liste durchsuchen und eine einfügen, auch in einer anderen Karte. **Öffnen** zeigt sie als Bilder bei 100 % Zoom, mit Filtern (**Nur Objekte**...), Sortierung, Umbenennen und **Auf der Karte einfügen**. **Alle exportieren** und **Importieren** teilen eine Datei. Objekte, die die geladenen Spieldaten nicht kennen, entfallen.

## Karteneinstellungen {#map-settings}

**Karteneinstellungen** in der Werkzeugzeile öffnet einen Dialog mit Titel, Beschreibung und Schaltern der Karte, etwa **Turnierregeln**, **Helden-Anwerbesperre**, **Wocheneffekt deaktivieren** und **Benutzerdefinierte KI**. Fahre über einen Schalter, um zu sehen, was er tut.

## Portalverbindungen {#portal-links}

**Portalverbindungen** in den Kartenraster-Einstellungen zeichnet eine Linie zwischen den beiden Portalen jedes Paares: durchgezogen für beidseitig, gepunktet mit Pfeilen (vom aktiven zum inaktiven Portal) für einseitig. Die Linien behalten bei jedem Zoom ihre Dicke.
