---
title: Zufallskarten-Generator
category: generate
order: 1
---

## Öffnen {#open}

Öffne den Pfeil neben **Neue Karte** und klicke auf **Zufällige Karte generieren** (Strg+Alt+R). Wähle **Kartenname**, **Größe** und **Spieler**, dann **Generieren**.

## Klassisch oder Fortgeschritten {#modes}

- **Klassisch**: nur die wichtigsten Auswahlen, etwa **Reichtum**, **Komplexität**, **Schwierigkeitsgrad** und **Wasser**.
- **Fortgeschritten**: drei Seiten mit detaillierten Einstellungen: **Karteneinrichtung**, **Gelände und Biome** und **Welt und Routen**.

## Karte beschreiben {#describe}

Klicke **Karte mit KI beschreiben …**, um ein Fenster mit zwei Schritten zu öffnen. **Beschreibung** enthält deinen Text; die Karten unter **Was dazugehört** fügen einen Beispielsatz hinzu. Beschreibe die Karte in eigenen Worten, so lang du willst: Orte, wer wo startet, das Ziel und wovon die Karte mehr oder weniger haben soll (Bäume, Berge, Kreaturenbanken). Klicke dann auf **Zonen planen**. Der Textdienst (der Schlüssel aus dem Story-Builder, Gemini oder Groq) antwortet mit einem Plan: Zonen, Biome, Gefahr und ihre Verbindungen. Unter **Prüfen** steht der Plan als Schema neben der Zonenliste; klappe eine Zone auf, um sie umzubenennen oder ihre Einstellungen zu ändern, und wähle **Diesen Plan verwenden**: Er wird zur Spielvorlage und setzt die Kartengröße. Die Beschreibung verlässt die App; kostenlose Stufen haben Limits. Im Spiel ungetestet.

## Namen und Zielquest {#plan-story}

Die erste Stadt jeder Zone erhält den Namen der Zone. Mit **Außerdem ein Intro und eine Quest zum Einnehmen der Zielstadt hinzufügen** bekommt die Karte auch einen Intro-Dialog und eine Quest, die die Karte beendet, sobald du die Zielstadt einnimmst. Die Texte sind englisch; der Textdienst schreibt sie, wenn er eingerichtet ist. Der Held einer Startzone bekommt den Namen aus seinem Feld **Heldenname** (eine Kopie des Spielhelden mit neuem Namen). Im Spiel ungetestet.

## Wie die Karte gewonnen wird {#goal-kinds}

Die Zielart des Plans stammt aus deiner Formulierung und lässt sich unter der Zonenliste ändern: die Zielstadt einnehmen, die Wachen der Zielzone besiegen (Monster oder Boss) oder den feindlichen Helden besiegen (die Zielzone ist dann die Startzone des Feindes). Jedes wird zu einer Quest, die die Karte beendet; das Heldenziel beobachtet diesen Helden und löst aus, wenn er entfernt wird, auch durch Rückzug oder Aufgabe. Im Spiel ungetestet.

## Ein Boss allein in einer ummauerten Zone {#lone-boss}

Nenne eine Figur, die besiegt werden soll, und einen Ort für sie, der keine Stadt ist (Einöde, Versteck, Ruine), und sage, dass sie keine Stadt hat. Die Karte mauert diese Zone dann ein und führt ein Einweg-Portal hinein; der Boss kann nicht heraus.

- Sage es deutlich: „sie hat keine Stadt“, „ihr Versteck ist abgeriegelt“. Nenne ihre Fraktion; mit Bild sage, wo sie steht.
- Herrscht der Boss über eine Stadt („Vespira herrscht über Suncinder“), ist sie stattdessen der Held dieser Stadt: keine Mauer, kein Portal.
- Hat der Plan den Stadtweg gewählt, nutze **Plan ändern**: „Vespira zum einsamen Boss ohne Stadt machen“.
- Der Boss gehört dem Spieler ihrer Fraktion. Im Spiel ungetestet.

## Quests und Akte {#story-acts}

Sagt deine Beschreibung, was die Quests sein sollen, oder teilt sie das Spiel in Akte, enthält der Plan eine Geschichte: geordnete Schritte (Stätten besuchen, eine Stadt einnehmen, Wachen besiegen, eine Belohnung, eine Entscheidung), gebunden an die genannten Zonen. Jeder Schritt beginnt, wenn der vorige erledigt ist. Ohne solche Angaben gibt es die einfache Zielquest. Im Spiel ungetestet.

## Plan ändern {#refine}

Auf **Prüfen** nimmt **Plan ändern** unter dem Schema einen Wunsch wie „Mordor schwerer machen“ oder „einen dritten Spieler hinzufügen“ entgegen. Der Dienst erhält deine Beschreibung, den aktuellen Plan (mit deinen Änderungen) und den Wunsch und liefert den ganzen Plan neu; das Fenster listet, was sich geändert hat. **Letzte Änderung rückgängig** holt den vorigen Plan zurück. Jede Zone lässt sich aufklappen und zeigt dann Biome (anklicken zum Ändern, 1 bis 3), Größe und Gefahr.

## Was eine Beschreibung festlegen kann {#describe-sets}

| Teil | Was du verlangen kannst |
| --- | --- |
| Karte | Größe S bis XL; 4 bis 12 Zonen mit Name, Rolle (Start, neutral, Schatz, Ziel), 1 bis 3 Biomen, Größe und Gefahr von 1 bis 5; Verbindungen zwischen Zonen: Straße, bewacht oder Portal |
| Spieler | 1 bis 8 Startzonen, jede mit benanntem Helden und, wenn du eine nennst, einer Fraktion (Temple, Necropolis, Dungeon, Grove, Hive oder Schism); „6 Städte“ heißt 6 Spieler, außer du sagst, dass einige neutral sind; zusätzliche benannte Helden (ein Handlanger) neben der Stadt einer Startzone |
| Gegenstände | Ein eigener Gegenstand, den ein Held ab der ersten Runde trägt (Waffe, Nebenhand, Helm, Rüstung, Umhang, Stiefel, Ring oder Gürtel), etwa ein Lichtschwert aus einem Schwert. Er kopiert einen echten Gegenstand dieser Art, seine Stärke ist also die dieses Gegenstands; nur Name und Text sind neu. Im Spiel ungetestet |
| Schwierigkeit | Die Gefahr jeder Zone (1 bis 5) bestimmt, wie stark ihre Wachen und ihre Eingänge sind; eine bewachte Verbindung ist noch härter. Die Startzone des gegnerischen Helden ist eine Festung: sie bekommt eine Gefahr und einen Ring starker Wachen um ihre Stadt. Zonen enthalten pro Feld anderthalbmal so viele Schätze und Stätten wie die große Vorlage des Spiels. Wünsche viele Schätze oder eine Karte voller Dinge zum Finden für etwa das Doppelte, oder eine karge Karte für etwa die Hälfte. Im Spiel ungetestet |
| Kartenname | Der Name, den die Beschreibung der Welt oder dem Land gibt, oder einer, den der Dienst erfindet. Er wird zum Namen des Projekts und zum Präfix der dafür erzeugten Texte, Quests und Helden; im Namensfeld änderbar |
| Wöchentliche Monster | Monster, die zu Beginn jeder Woche auf der Karte erscheinen: wie viele, welche Stufen (1 bis 7) und optional eine Fraktion. Ein verstecktes Quest lässt sie 12 Wochen lang auf freiem Land erscheinen; im Spiel ungetestet |
| Ziel | Eine Stadt einnehmen, die Wachen einer Zone besiegen oder den gegnerischen Helden besiegen. Ein Boss ohne Stadt (er steht in einer Einöde oder einem Versteck) ist allein in einer ummauerten Zone, in die ein Einweg-Portal führt; im Spiel ungetestet |
| Landschaft und Stätten | Bäume, Berge, Felsen, Landschaft insgesamt, Schätze, Stätten und Wachen als keine, wenige, normal oder viele; ganze Stättenfamilien weglassen (Kreaturenbanken, Behausungen, Schreine und mehr) |
| Geschichte | Quests und Akte: bis zu 10 Schritte (Intro, Stätten besuchen, eine Stadt einnehmen, Wachen besiegen, Ressourcen, ein Zeitlimit, eine Belohnung, eine Entscheidung, ein Finale), jeder an eine Zone gebunden |

## Was sie nicht festlegen kann {#describe-limits}

- Wo eine Zone auf der Karte liegt (Westen, Mitte, Küste), Grenzen, Flüsse oder ein bestimmtes Gebirge. Diese stehen im Plan unter **Nicht umgesetzt (keine Einstellung dafür)**.
- Ein benanntes Objekt oder eine Einheit, oder ein Gegenstand für einen Helden. Ein Held bekommt nur einen Namen; seine Fraktion ist zufällig.
- Texte entstehen immer zuerst auf Englisch. **Texte zusätzlich schreiben in:** fügt eine weitere Spielsprache hinzu, aus dem Englischen übersetzt (jede Sprache des Spiels, etwa Polnisch, Russisch oder Chinesisch). Dafür wird der Textdienst gebraucht.
- Schätze und Wachen ändern sich mit einer Spielvorlage kaum. Alles hier ist im Spiel ungetestet.

## Modellstufe {#model-level}

In den Einstellungen von **Textschreiber** wählt **Modellstufe** das Gemini-Modell. **Leicht** ist das günstigste und kostenlose Schlüssel decken es ab. **Standard** ist das neueste Flash-Modell und **Fortgeschritten** das neueste Pro-Modell: sie folgen langen Beschreibungen besser, kosten aber mehr Kontingent. Eine Stufe, die dein Schlüssel nicht nutzen kann, fällt auf die darunter zurück.

## Die Antwort des Dienstes {#describe-log}

Um zu sehen, wie der Dienst deine Beschreibung gelesen hat, öffne das App-Log (`%LOCALAPPDATA%\com.oe.map-editor\logs`). Jeder Plan schreibt deine Beschreibung, die Rohantwort und den Plan, den die App behalten hat. Der Schlüssel wird nie protokolliert.

## Spielvorlage {#template}

**Spielvorlage verwenden…** baut die Karte aus einer der Vorlagen des Spiels. Die Vorlage legt dann Spieler, Helden, Reichtum, Objekte und Wasser fest, und diese Regler werden grau.

## Seed {#seed}

Derselbe **Seed** ergibt dieselbe Karte. **Seed neu würfeln** wählt einen neuen. Einen genauen Seed kannst du auf der Seite **Karteneinrichtung** von **Fortgeschritten** eintippen.

## Vorschau {#preview}

**Live-Vorschau** (auf der Karte **Kartenvorschau**, auf jeder Seite) zeigt das Gelände vor den Objekten und aktualisiert sich, wenn du die Geländeeinstellungen änderst. **Nur Gelände** hört nach dem Gelände auf.

## Ergebnis {#result}

**Karte öffnen** lädt die Karte im Kartenraster. **Neu generieren** würfelt mit denselben Einstellungen neu. **Vorlage speichern…** und **Vorlage laden…** bewahren deine Einstellungen.

Prüfe das Ergebnis mit **Karte prüfen** (den Reitern **Validieren** und **Fairness**).

## Zu einer bestehenden Karte hinzufügen {#generate-on-map}

**Auf Karte generieren** fügt der geöffneten Karte generierte Dekoration und Interaktionsobjekte hinzu.

## Sperren {#bans}

**Gesperrte Fraktionen** bekommen keine Startstadt und keine neutrale Stadt; ein Start auf solchem Land bekommt eine zufällige erlaubte Fraktion. **Gesperrte Zauber** und **Gesperrte Artefakte** öffnen eine Liste mit Reitern, Filtern und Suche; hake an, was die Karte nicht enthalten soll.
