---
title: Lagre og publiser
category: check
order: 2
---

## Lagre {#save}

Ctrl+S lagrer .map-filen. Oppdrag skrives inn i .map-filen; scenario-JSON ved siden av er redigeringsprogrammets egen kopi. **Lagre som** (Ctrl+Shift+S) lager en ny fil.

## Publiser {#publish}

Spillet får bare dialogene, tekstene og det egendefinerte innholdet ditt gjennom **Publiser**. Det bygger oppdragene inn i .map-filen, skriver scenario-JSON og legger ZIP-filen i spillets StreamingAssets-mappe.

- Feil hindrer publisering. Advarsler gjør det ikke.
- Publiser-knappen viser en prikk mens du har upubliserte endringer.
- Etter lagring minner en påminnelse deg om å publisere.

## Navn må være unike {#names}

Spillet laster hver ZIP ved siden av Core.zip, og en gjentatt dialog-ID eller tekst-token i én ZIP erstatter den andre. La dine egne ID-er begynne med kartnavnet.

## Etter en spilloppdatering {#updates}

En Steam-oppdatering kan fjerne ZIP-filer. Publiser på nytt for å gjenopprette dem.

## Kartets identitet {#identity}

Spillet skiller kart på en hash i .map-filen. To filer med samme hash forvirrer det: å velge den ene kan laste den andre, så en kopi trenger sin egen. **Lagre som** med nytt navn gir nå kopien ny hash (ikke testet i spillet ennå). Et kart med samme tittel som et annet oppført kart skjules fra listen.
