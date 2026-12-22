---
title: Dialogintegrasjon
category: recipes
order: 1
---

## Oversikt

Dialoger i HoMM:OE er definert som egne JSON-filer i `DB/dialogs/dialogs/`. Hver dialog har en unik ID og inneholder ett eller flere lysbilder (tekst + taler-info).

Handlingen `Dialog` spiller av en dialog etter ID. Handlingen `RandomDialog` spiller av en av flere dialoger tilfeldig.

## Opprette en dialog

Åpne en dialog under **Dialoger** i sidefeltet, eller bruk **Rediger dialog** i en Dialog-handling. For en rask melding eller en samtale med svar, bruk **Ny fra mal**. Se [Dialoger og handlinger](guide:dialogs-and-actions).

Lysbildetekster er lokaliseringstokener; rediger dem i lokaliseringsdialogen.

## Bruke Dialog-handlingen

Legg en `Dialog`-handling til en utløser og sett **Dialognøkkel** til dialogens SID. Den utløses når betingelsene er oppfylt.

> **Merk:** Dialogen og tokenene kommer til spillet med **Publiser**.

## Dialoger ved objektsamhandling

Et vanlig mønster er å vise en dialog når spilleren samhandler med et kartobjekt:

1. Legg til en utløser i et underoppdrag
2. Legg til en `ObjectInteractionBefore`-betingelse — sett entitets-SID-en til kartobjektet ditt
3. Legg til en `Dialog`-handling

Dialogen utløses før standard objektsamhandling (skatteopptak, kamp osv.).

## Ta med dialoger i kart-ZIP-en

Spillet leser dialoger fra kartets ZIP, i `DB/dialogs/`. **Publiser** skriver dem for deg; ikke legg dialogfiler inn for hånd.

> **Advarsel:** Refererer du til en dialog-id som ikke finnes i ZIP-en, hopper spillet stille over den, uten feil. Test dialogutløsere i spillet.
