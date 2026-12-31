---
title: Überblick Aufgabeneditor
category: quests
order: 1
---

## Die Aufgabenansicht {#view}

Klicke auf **Aufgaben** (oder drücke Q). Die Seitenleiste listet deine Aufgaben, Teilaufgaben, Auslöser, Zähler und Unterbrechungen. Der Editor zeigt die ausgewählte. **Seitenleiste umschalten**, **Editor umschalten** und **JSON-Vorschau umschalten** blenden die Bereiche ein oder aus.

## Mit etwas beginnen {#start}

**Aus Vorlage hinzufügen** öffnet eine kleine Galerie:

- **Vorlage**: ein fertiges Aufgabenmuster.
- **Skriptvorlagen**: Skripte für klassische H3-Objekte, die Olden Era fehlen.
- **Geschichte**: eine fertige oder eigene Geschichte mit Aufgaben, Dialogen und Entscheidungen.
- **Neu aus Vorlage**: eine **Nachricht** oder ein **Gespräch**, in einem Zug erstellt (siehe [Dialoge und Aktionen](guide:dialogs-and-actions)).

## Win conditions {#win}

Eine Karte mit einem Spieler lässt sich mit den eingebauten Siegbedingungen nicht gewinnen (im Spiel getestet). Nur eine Aufgabe, die mit **Player Victory** endet, funktioniert. Die **Skriptvorlagen** haben einen Abschnitt **Win conditions**, der eine solche Aufgabe für dich erstellt:

- **Win: hold a city**: eine gewählte Stadt N Tage halten; geht sie verloren, beginnt die Zählung neu.
- **Win: capture objects**, **Win: visit an object**, **Win: defeat squads**, **Win: defeat all squads on map**, **Win: survive a number of days**, **Win: gather resources**.

Nur „hold a city“ ist im Spiel getestet. Speicherst du eine Karte ohne Siegmöglichkeit, öffnet sich **Karte prüfen**.

## Prüfen und veröffentlichen {#check}

**Karte prüfen** prüft deine Aufgaben. **Aufgaben-Übersicht** zeigt auf zwei Reitern, wie sie zusammenhängen: **Ereignis-Zeitleiste** und **Aufgabenfluss-Diagramm**. **Veröffentlichen** bringt alles ins Spiel (siehe [Speichern und veröffentlichen](guide:save-and-publish)).

## Anleitungen zu Aufgaben {#guides}

1. [So funktionieren Aufgaben](guide:how-quests-work)
2. [Ihre erste Aufgabe erstellen](guide:first-quest)
3. [Auslöser und Bedingungen](guide:triggers-and-conditions)
4. [Zähler und Fortschrittsverfolgung](guide:counters-and-tracking)
5. [Unterbrechungen](guide:interruptions)
6. [Interaktionsauslöser & Auslösezonen](guide:interaction-triggers-and-zones)
7. [Dialoge einbinden](guide:dialog-integration)
8. [Zeitgesteuerte Ereignisse](guide:timed-event)
9. [Geschichtsbauer](guide:story-builder)
10. [Ihre Karte testen](guide:testing-your-map)
11. [Stolperfallen & Workarounds](guide:gotchas-and-workarounds)

## Dialoge und eigene Daten {#more}

- [Dialoge und Aktionen](guide:dialogs-and-actions)
- [Eigene Spieldaten](guide:custom-game-data)

## Statistiken {#stats}

**Karte prüfen** → **Statistiken** öffnet **Kartenstatistik**: Zahlen zu Aufgaben, Auslösern, Aktionen, Bedingungen, Zählern und Unterbrechungen, eine Komplexitätswertung je Aufgabe (Teilaufgaben ×0,5 + Auslöser + Aktionen + Bedingungen ×0,5) und Angaben zur Karte. Klicke eine Aufgabe, um dorthin zu springen.
