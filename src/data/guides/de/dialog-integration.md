---
title: Dialoge einbinden
category: recipes
order: 1
---

## Überblick

Dialoge in HoMM:OE sind als separate JSON-Dateien in `DB/dialogs/dialogs/` definiert. Jeder Dialog hat eine eindeutige ID und enthält eine oder mehrere Folien (Text + Sprecherinfo).

Die Aktion `Dialog` spielt einen Dialog anhand seiner ID ab. Die Aktion `RandomDialog` spielt zufällig einen von mehreren Dialogen ab.

## Einen Dialog erstellen

Öffne einen Dialog unter **Dialoge** in der Seitenleiste oder nutze **Dialog bearbeiten** in einer Dialog-Aktion. Für eine schnelle Nachricht oder ein Gespräch mit Antworten nimm **Neu aus Vorlage**. Siehe [Dialoge und Aktionen](guide:dialogs-and-actions).

Folientexte sind Lokalisierungstoken; bearbeite sie im Lokalisierungsdialog.

## Die Dialog-Aktion verwenden

Füge einem Auslöser eine `Dialog`-Aktion hinzu und setze den **Dialogschlüssel** auf die SID des Dialogs. Er wird ausgelöst, wenn die Bedingungen des Auslösers erfüllt sind.

> **Hinweis:** Der Dialog und seine Token gelangen mit **Veröffentlichen** ins Spiel.

## Dialoge bei Objektinteraktion

Ein häufiges Muster ist, einen Dialog zu zeigen, wenn der Spieler mit einem Kartenobjekt interagiert:

1. Fügen Sie in einer Teilaufgabe einen Auslöser hinzu
2. Fügen Sie eine Bedingung `ObjectInteractionBefore` hinzu — setzen Sie die Entitäts-SID auf Ihr Kartenobjekt
3. Fügen Sie eine Aktion `Dialog` hinzu

Der Dialog feuert vor der Standardinteraktion mit dem Objekt (Schatz aufnehmen, Kampf usw.).

## Dialoge im Karten-ZIP mitliefern

Das Spiel liest Dialoge aus dem ZIP der Karte, in `DB/dialogs/`. **Veröffentlichen** schreibt sie für dich; lege keine Dialogdateien von Hand ab.

> **Warnung:** Verweist du auf eine Dialog-ID, die nicht im ZIP ist, überspringt das Spiel sie stillschweigend, ohne Fehler. Teste Dialogauslöser im Spiel.
