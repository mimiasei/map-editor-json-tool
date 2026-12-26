---
title: Egendefinerte spilldata
category: quests
order: 3
---

## Hvor de er {#where}

Sidefeltet har **Egendefinerte helter**, **Egendefinerte objekter**, **Egendefinerte artefakter** og **Egendefinerte buffs**. Bruk legg til-knappen i en gruppe for å lage en, eller klikk en oppføring for å redigere. Last `Core.zip` (**Spilldatabase**) først: redigererne kloner ekte spilldata.

## Klone eller bygge {#clone}

Hver redigerer kan klone en ekte oppføring (alle felt starter med verdiene dens) under en ny id. Id-en må være unik og blir også filnavnet. En helt, et artefakt eller en buff kan også bygges fra bunnen med tomme verdier.

## Helter {#heroes}

En egen helt har fraksjon, klassetype, startnivå, ferdigheter, trylleformler, tropp og **Startartefakter**. Artefaktene gis av et generert oppdrag i første runde. For en helt laget av en spawn-handling gis de rett etter spawnen.

## Spillvisning av en helt {#hero-game-view}

Editoren har to visninger, byttet øverst til høyre. **Skjema** viser alle felt i kort. **Spillvisning** viser spillets eget heltevindu: klikk på portrettet, en enhet, en ferdighet, et artefakt eller en verdi for å endre den, og på trylleboken for startformler. Bildene kommer fra samme uthenting som **Spillskin**; mangler de, tilbyr Spillvisning å hente dem ut. Felt som ikke har plass i vinduet (ID, tekst-ID-er, pris, angrepshastighet, biom) finner du i **Skjema**.

## Objekter {#objects}

Et eget objekt låner utseendet til et ekte **Basisobjekt** med størrelse, dreiepunkt og interaksjonsruter; en helt utløser det ved å stå på en grønn rute. Dets **Innebygd oppførsel** kommer fra objektet det kloner.

## Artefakter og buffs {#items}

Et eget artefakt har ikon, verdier og bonuser, og kan låne bakkemodellen til et annet artefakt. En egen buff er **Positiv (buff)** eller **Negativ (debuff)** og har varighet og regel for ny påføring. Andre oppdrag kan peke på en buff med id-en.

## Navn og publisering {#publish}

Navn og beskrivelser skrives rett inn i dataene, uten lokalisering. Egne data havner i kartets zip med **Publiser**. Ikke prøvd i spillet ennå: sjekk hver etter publisering og send `Player.log`-linjene hvis noe feiler.
