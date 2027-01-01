---
title: Oversikt over oppdragseditoren
category: quests
order: 1
---

## Oppdragsvisningen {#view}

Klikk på **Oppdrag** (eller trykk Q). Sidepanelet lister oppdragene, deloppdragene, utløserne, tellerne og avbruddene dine. Editoren viser det du velger. **Vis/skjul sidepanel**, **Vis/skjul redigerer** og **Vis/skjul JSON-forhåndsvisning** viser eller skjuler panelene.

## Start med noe {#start}

**Legg til fra mal** åpner et lite galleri:

- **Mal**: et ferdig oppdragsmønster.
- **Skriptmaler**: skripting for klassiske H3-objekter som mangler i Olden Era.
- **Historie**: en ferdig eller egendefinert historie med oppdrag, dialoger og valg.
- **Ny fra mal**: en **Melding** eller en **Samtale**, laget i ett (se [Dialoger og handlinger](guide:dialogs-and-actions)).

## Seiersbetingelser {#win}

Et kart med én spiller kan ikke vinnes med de innebygde seiersbetingelsene (testet i spillet). Bare et oppdrag som ender i **Player Victory** fungerer. **Skriptmaler** har en seksjon **Seiersbetingelser** som lager et slikt oppdrag for deg:

- **Seier: hold en by**: hold en valgt by i N dager; mister du den, nullstilles tellingen.
- **Seier: erobre objekter**, **Seier: besøk et objekt**, **Seier: beseire tropper**, **Seier: beseire alle tropper på kartet**, **Seier: overlev et antall dager**, **Seier: samle ressurser**.

Bare «hold en by» er testet i spillet. Lagrer du et kart uten måte å vinne på, åpnes **Sjekk kartet**.

## Sjekk og publiser {#check}

**Sjekk kartet** sjekker oppdragene dine. **Oppdragsoversikt** viser hvordan de henger sammen, på to faner: **Hendelsestidslinje** og **Oppdragsflytdiagram**. **Publiser** legger alt inn i spillet (se [Lagre og publiser](guide:save-and-publish)).

## Guider om oppdrag {#guides}

1. [Slik fungerer oppdrag](guide:how-quests-work)
2. [Lag ditt første oppdrag](guide:first-quest)
3. [Utløsere og betingelser](guide:triggers-and-conditions)
4. [Tellere og sporing](guide:counters-and-tracking)
5. [Avbrudd](guide:interruptions)
6. [Samhandlingsutløsere og utløsersoner](guide:interaction-triggers-and-zones)
7. [Dialogintegrasjon](guide:dialog-integration)
8. [Tidsstyrte hendelser](guide:timed-event)
9. [Historiebygger](guide:story-builder)
10. [Teste kartet ditt](guide:testing-your-map)
11. [Fallgruver og løsninger](guide:gotchas-and-workarounds)

## Dialoger og egne data {#more}

- [Dialoger og handlinger](guide:dialogs-and-actions)
- [Egendefinerte spilldata](guide:custom-game-data)

## Statistikk {#stats}

**Sjekk kartet** → **Statistikk** åpner **Kartstatistikk**: antall oppdrag, utløsere, handlinger, betingelser, tellere og avbrudd, en kompleksitetsscore per oppdrag (underoppdrag ×0,5 + utløsere + handlinger + betingelser ×0,5) og fakta om kartet. Klikk et oppdrag for å hoppe dit.
