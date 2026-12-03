---
title: Zufallskarten-Generator
category: generate
order: 1
---

## Öffnen {#open}

Klicke auf **Zufällige Karte generieren** (Strg+Alt+R). Wähle **Kartenname**, **Größe** und **Spieler**, dann **Generieren**.

## Klassisch oder Fortgeschritten {#modes}

- **Klassisch**: nur die wichtigsten Auswahlen, etwa **Reichtum**, **Komplexität**, **Schwierigkeitsgrad** und **Wasser**.
- **Fortgeschritten**: Gruppen detaillierter Einstellungen für Gelände, Straßen und Flüsse, Schätze, Wachen und mehr.

## Karte beschreiben {#describe}

Beschreibe die Karte in eigenen Worten, so lang du willst: Orte, wer wo startet, das Ziel und wovon die Karte mehr oder weniger haben soll (Bäume, Berge, Kreaturenbanken). Klicke dann auf **Zonen planen**. Der Textdienst (der Schlüssel aus dem Story-Builder, Gemini oder Groq) antwortet mit einem Plan: Zonen, Biome, Gefahr und ihre Verbindungen. Benenne Zonen um oder ändere ihre Gefahr und wähle **Diesen Plan verwenden**: Er wird zur Spielvorlage und setzt die Kartengröße. Die Beschreibung verlässt die App; kostenlose Stufen haben Limits. Im Spiel ungetestet.

## Namen und Zielquest {#plan-story}

Die erste Stadt jeder Zone erhält den Namen der Zone. Mit **Außerdem ein Intro und eine Quest zum Einnehmen der Zielstadt hinzufügen** bekommt die Karte auch einen Intro-Dialog und eine Quest, die die Karte beendet, sobald du die Zielstadt einnimmst. Die Texte sind englisch; der Textdienst schreibt sie, wenn er eingerichtet ist. Der Held einer Startzone bekommt den Namen aus seinem Feld **Heldenname** (eine Kopie des Spielhelden mit neuem Namen). Im Spiel ungetestet.

## Wie die Karte gewonnen wird {#goal-kinds}

Die Zielart des Plans stammt aus deiner Formulierung und lässt sich unter der Zonenliste ändern: die Zielstadt einnehmen, die Wachen der Zielzone besiegen (Monster oder Boss) oder den feindlichen Helden besiegen (die Zielzone ist dann die Startzone des Feindes). Jedes wird zu einer Quest, die die Karte beendet; das Heldenziel beobachtet diesen Helden und löst aus, wenn er entfernt wird, auch durch Rückzug oder Aufgabe. Im Spiel ungetestet.

## Quests und Akte {#story-acts}

Sagt deine Beschreibung, was die Quests sein sollen, oder teilt sie das Spiel in Akte, enthält der Plan eine Geschichte: geordnete Schritte (Stätten besuchen, eine Stadt einnehmen, Wachen besiegen, eine Belohnung, eine Entscheidung), gebunden an die genannten Zonen. Jeder Schritt beginnt, wenn der vorige erledigt ist. Ohne solche Angaben gibt es die einfache Zielquest. Im Spiel ungetestet.

## Spielvorlage {#template}

**Spielvorlage verwenden…** baut die Karte aus einer der Vorlagen des Spiels. Die Vorlage legt dann Spieler, Helden, Reichtum, Objekte und Wasser fest, und diese Regler werden grau.

## Seed {#seed}

Derselbe **Seed** ergibt dieselbe Karte. **Seed neu würfeln** wählt einen neuen. Einen genauen Seed kannst du unter **Fortgeschritten** eintippen.

## Vorschau {#preview}

**Live-Vorschau** zeigt Gelände, dann Straßen und Flüsse, vor den Objekten. Stelle die Einstellungen ein und klicke auf **Gelände bestätigen** und **Straßen bestätigen**. **Nur Gelände** hört nach dem Gelände auf.

## Ergebnis {#result}

**Karte öffnen** lädt die Karte im Kartenraster. **Neu generieren** würfelt mit denselben Einstellungen neu. **Vorlage speichern…** und **Vorlage laden…** bewahren deine Einstellungen.

Prüfe das Ergebnis mit **Validieren** und **Fairness**.

## Zu einer bestehenden Karte hinzufügen {#generate-on-map}

**Auf Karte generieren** fügt der geöffneten Karte generierte Dekoration und Interaktionsobjekte hinzu.
