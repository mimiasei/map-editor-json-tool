---
title: Dialoger og handlinger
category: quests
order: 2
---

## Melding og samtale {#templates}

**Ny fra mal** har to hurtigmaler. **Melding** viser en tekst i en måned, uke og dag du velger, med valgfritt portrett av taleren. **Samtale** er en prat der spilleren velger svar og replikker kan nestes. Begge lager oppdrag, utløser, dialog og tekster i ett.

## Dialogredigereren {#editor}

Åpne en dialog under **Dialoger** i sidefeltet. Lysbildeoversikten viser lysbildene; **Legg til lysbilde** legger til ett. Hvert lysbilde har tekst, taler, **Fører til** (neste lysbilde eller **Avslutt dialog**) og en **Forhåndsvisning**. Teksten lagres som lokaliseringstokener (se [Tekst og oversettelser](guide:dialogs-and-actions#text)).

## Legg til en handling {#actions}

**Legg til handling** åpner **Velg en handling**. Søk etter det du vil gjøre («kamp», «gi gull»), eller velg blant **Mest brukt** og kategoriene. Detaljfeltet forklarer den valgte handlingen.

## Arbeidsflytmaler {#workflow}

**Arbeidsflytmal…** ved siden av **Legg til handling** legger inn et ferdig sett handlinger, for eksempel **Troppehinderhold: angrep etter teksten**. Velg en mal, fyll ut feltene (den røde linjen sier hva som mangler) og trykk **Legg til handlinger**. En mal legger bare til handlinger og ber aldri om dialogtekst.

## Etter teksten {#after-line}

Handlinger i et lysbilde kjører når lysbildet åpnes, så et angrep starter før spilleren har lest teksten. For å handle etter at teksten er lukket, gi teksten et `next`-lysbilde uten tekst, huk av `invokeOnlyActions` og legg handlingene der. Arbeidsflytmaler gjør dette for deg. Prøvd i spillet: et angrep, `GiveRes` og `OpenUI` fra et slikt lysbilde. `closeMapActions` på siste tekstlysbilde kjørte aldri.

## Open UI {#open-ui}

`OpenUI` tar en av fem verdier fra den offisielle guiden: `LevelUp`, `HeroUI`, `HeroWithHero`, `MagicBook`, `MagicBookBattle`. `HeroUI` åpnet heltskjermen i spillet. En ukjent verdi gjør ingenting, uten feil i `Player.log`. Det finnes ingen belønningsskjerm; bruk en dialog og `GiveRes`.

## Tropper med nøyaktig antall {#units}

I en spawn-handling kan **Størrelse på troppen** være **Enheter** (nøyaktig antall skapninger) eller **Styrkeverdi**. **Enheter** lagrer en liten tropp-mal i kartets zip, så publiser på nytt etter endring. Styrkeverdien er valgfri og får som standard verdien til den valgte troppen.

## Tekst og oversettelser {#text}

Dialogtekster ligger i lokaliseringsdialogen, ett språk om gangen. Tekst skrevet inn i kartet forblir engelsk; bare redigerergrensesnittet oversettes. La dialog- og tokennavn begynne med kartets navn, så to kart aldri overskriver hverandre.
