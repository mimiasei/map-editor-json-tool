---
title: Dialoge und Aktionen
category: quests
order: 2
---

## Nachricht und Gespräch {#templates}

**Neu aus Vorlage** hat zwei Schnellvorlagen. **Nachricht** zeigt einen Text in einem Monat, einer Woche und an einem Tag deiner Wahl, auf Wunsch mit Sprecherporträt. **Gespräch** ist ein Dialog, in dem der Spieler Antworten wählt und Erwiderungen verschachtelt sein können. Beide erzeugen Aufgabe, Auslöser, Dialog und Texte in einem Zug.

## Der Dialogeditor {#editor}

Öffne einen Dialog unter **Dialoge** in der Seitenleiste. Die Folienübersicht listet die Folien; **Folie hinzufügen** fügt eine hinzu. Jede Folie hat Text, Sprecher, **Führt zu** (nächste Folie oder **Dialog beenden**) und eine **Vorschau**. Folientexte werden als Lokalisierungstoken gespeichert (siehe [Text und Übersetzungen](guide:dialogs-and-actions#text)).

## Eine Aktion hinzufügen {#actions}

**Aktion hinzufügen** öffnet **Aktion wählen**. Suche danach, was du tun willst („kämpfen“, „Gold geben“), oder wähle unter **Am häufigsten genutzt** und den Kategorien. Der Detailbereich erklärt die gewählte Aktion.

## Ablauf-Vorlagen {#workflow}

**Ablauf-Vorlage…** neben **Aktion hinzufügen** fügt einen fertigen Satz Aktionen ein, etwa **Truppen-Hinterhalt: Angriff nach dem Text**. Wähle eine Vorlage, fülle die Felder aus (die rote Zeile nennt fehlende) und klicke auf **Aktionen hinzufügen**. Eine Vorlage fügt nur Aktionen hinzu und fragt nie nach Dialogtext.

## Nach dem Text {#after-line}

Aktionen einer Folie laufen, wenn die Folie sich öffnet; ein Angriff beginnt also, bevor der Spieler den Text gelesen hat. Soll etwas nach dem Schließen passieren, gib dem Text eine `next`-Folie ohne Text, setze `invokeOnlyActions` und lege die Aktionen dort ab. Ablauf-Vorlagen tun das für dich. Im Spiel erprobt: Angriff, `GiveRes` und `OpenUI` aus so einer Folie. `closeMapActions` der letzten Textfolie lief nie.

## Open UI {#open-ui}

`OpenUI` nimmt einen von fünf Werten aus dem offiziellen Leitfaden: `LevelUp`, `HeroUI`, `HeroWithHero`, `MagicBook`, `MagicBookBattle`. `HeroUI` öffnete im Spiel den Heldenbildschirm. Ein unbekannter Wert bewirkt nichts, ohne Fehler in `Player.log`. Einen Belohnungsbildschirm gibt es nicht; nimm einen Dialog und `GiveRes`.

## Truppen mit genauer Anzahl {#units}

In einer Spawn-Aktion kann **Größe der Truppe** **Einheiten** (genaue Kreaturenzahl) oder **Stärkewert** sein. **Einheiten** speichert eine kleine Truppenvorlage im Zip der Karte, also nach Änderung neu veröffentlichen. Der Stärkewert ist optional und übernimmt standardmäßig den Wert der gewählten Truppe.

## Text und Übersetzungen {#text}

Dialogtexte stehen im Lokalisierungsdialog, jeweils für eine Sprache. In die Karte geschriebener Text bleibt Englisch; nur die Oberfläche des Editors wird übersetzt. Beginne Dialog- und Token-Namen mit dem Kartennamen, damit sich zwei Karten nie gegenseitig überschreiben.
