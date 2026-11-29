---
title: H3-Karte importieren
category: generate
order: 2
---

## Importieren {#import}

Lade zuerst die Spieldaten (**Mehr** → **Spieldaten**). Klicke dann auf **H3-Karte importieren…** und **Datei wählen & importieren…**. Die .h3m-Karte öffnet sich als neue Karte.

## Was umgewandelt wird {#converted}

- Gelände, Dekoration, Städte, Monster, Ressourcen und Portale.
- Eine Siegbedingung, wo sich eine erstellen lässt.
- Städte, die keinem Spieler gehörten, bleiben neutral.
- Zeitgesteuerte Ereignisse werden zu Aufgaben. Ein Ereignis nur für einige Spieler wird nur ihnen gezeigt (im Spiel ungetestet).
- Ein letzter automatischer Korrekturlauf verschiebt Objekte, die Eingänge oder Wege blockieren.

## Zuordnungstabelle {#mapping}

**Mehr** → **H3-Objektzuordnung** zeigt, welches Olden-Era-Objekt aus jedem H3-Objekt wird. Deine Änderungen bleiben erhalten und gelten für den nächsten Import.

## Bericht lesen {#report}

Der Importdialog listet, was nicht behoben werden konnte: Portale ohne Gegenstück, nicht erreichbare Objekte, isolierte Spieler, Objekte außerhalb der Quellkarte. **Bericht speichern…** und **Details speichern (CSV)…** bewahren ihn auf.

## Danach {#after}

1. Klicke auf **Validieren** und behebe, was aufgelistet wird (siehe [Prüfen und beheben](guide:validate-and-fix)).
2. Prüfe Wachen und Belohnungen: Die Stärken aus H3 unterscheiden sich von Olden Era.
3. Spiele sie im Spiel. Eine umgewandelte Karte ist ungetestet, bis sie gespielt wurde.
