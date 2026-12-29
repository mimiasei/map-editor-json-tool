---
title: Kartrutenett – grunnleggende
category: map
order: 1
---

## Bla gjennom og Mal {#modes}

- **Bla gjennom**: klikk på en rute for å se hva som ligger der. Søkefeltet finner objekter etter SID eller navn.
- **Mal**: velg et verktøy for å endre kartet (se [Malverktøy](guide:paint-tools)).

Esc avslutter det aktive verktøyet.

## Flytt deg rundt {#navigate}

- Hjul: zoom. Dra med høyre museknapp: panorer. Piltaster: panorer.
- Knapper på verktøylinjen: zoom inn, zoom ut, **Zoom til 100 %**, **Tilpass til vindu**.

## Minikart {#minimap}

Det lille kartet viser hvor du er. Klikk eller dra på det for å hoppe dit. Dra tittellinjen for å flytte det, og dobbeltklikk tittelen for å sette det tilbake. Tannhjulet styrer gjennomsiktighet og viser veier og elver. Skjul det med X-en; kartikonet på verktøylinjen henter det tilbake.

Tall markerer starten til hver spiller.

## Overlegg {#overlays}

- **Slå av/på overlegg for blokkerte ruter**: røde ruter kan ikke gås på, grønne ruter er innganger til objekter. Rødt vinner der de overlapper.
- **Fyll for spillerområder**: farger spillerområdene (se [Soner og spillerområder](guide:zones-player-areas)).

## Velg og kopier {#select}

Med **Velg** er linjen delt i grupper: **Form** (**Rektangel**, **Lasso**), **Utvalg** (**Inverter**, **Fjern**), **Utklippstavle** (**Kopier**, **Lim inn**, **Roter**), **Bibliotek** og **På området**. Klikk på et objekt, Shift+klikk for å legge til, eller dra. Ctrl+C kopierer; linjen viser da hva du limer inn: X speiler, R dreier, klikk setter ned, **Avbryt** eller Esc stopper. Delete fjerner utvalget.

## Hva som kopieres {#layers}

Stripen under linjen, **Hva som kopieres**, har en brikke per lag: **Objekter**, **Vann og høyde**, **Terreng**, **Veier**, **Elver**, **Sonemaling**. **Alt** slår alle på. Alle unntatt **Objekter** trenger et utvalgsområde og er nedtonet uten. Innliming skriver bare de kopierte lagene, listet under **Skrives**. Ikke testet i spillet. Pilen til venstre bretter den sammen til én linje som fortsatt viser hva som kopieres.

## Utvalgsområde {#area}

Et rektangel eller lasso dratt med **Velg** setter også utvalgsområdet (marsjerende maur). Alle malerverktøy, også fyll, endrer da bare ruter innenfor. Hold Shift for å legge til området (markøren viser et tillegg-ikon), Alt for å fjerne (et fjern-ikon). Ctrl+D fjerner utvalget, Ctrl+Shift+I inverterer, Esc tømmer. **Myk kant**: langs grensen (1-5 ruter) plasserer objektverktøyene bare objekter man kan gå på. Ikke testet i spillet.

## Heltens rekkevidde {#reach}

Knappen **Heltens rekkevidde** viser hvor langt en helt på nivå 1 uten bevegelsesevner går fra hver spillerstart. Glidebryteren velger dagene. Rutene er farget per spiller, linjer markerer hver dag, og animerte ruter med piler fører til hvert besøkssted, tegnet bare for spilleren som kommer først (et valg viser alle); merker viser type og dag (prikker når du zoomer ut). Møter er av til du slår dem på. **Bevegelsestall** (175 poeng per dag, +40 % utenfor hjemmeterreng, +80 % på sand) er fra fellesskapskilder: ikke testet i spillet, kan endres.

## Favoritter {#favorites}

Knappen **Favoritter** åpner et panel med objekter og kategorier (Gruver, Åser, ...) i tre kolonner. Høyreklikk på et objekt på kartet, i objektleseren eller i spilldatabasen og velg **Legg til i favoritter**; **Legg til kategori** legger til en hel kategori. Klikk på en oppføring for å plassere den: en kategori plasserer tilfeldige objekter som passer til terrenget i hver rute. **Lagre** og **Last inn** tar vare på lister som filer. Spilldatabasen og objektleseren merker favoritter og kan vise bare dem. Behold flere lister og bytt mellom dem i rullegardinmenyen. Ikke testet i spillet.

## Rutenettinnstillinger {#settings}

Tannhjulet ved siden av zoomknappene styrer teksturer, kvalitet, rutenettlinjer og tall, skyggelegging og mer. Hold musen over en innstilling for en kort beskrivelse. Den første fanen, **Forhåndsvalg**, setter de tyngste tegneinnstillingene på én gang (**Lav**, **Middels**, **Høy**, **Ultra**); velg **Lav** for veldig store kart.

## Fyll område {#fill}

Med et valgt område fyller **Fyll område** det som «Fullfør kartet»: det tilpasser seg hvor fullt terrenget rundt er, og fortsetter skoger, fjell, veier og elver fra kanten. Ett angretrinn. T gjentar siste handling i **Velg** (fyll, kopier eller roter) på gjeldende utvalg.

## Forskjønn {#beautify}

Med et utvalg forbedrer **Forskjønn** (ved siden av **Fyll område**) området etter reglene til tilfeldig kartgenerator. Det legger ikke til skatter, vakter, innsjøer eller nye veier. Ett angresteg; T gjentar det. Verktøyet **Forskjønn** i verktøylinjen gjør det samme med det du maler med pensel, rektangel eller malebøtte.

- Veier malt to ganger (bånd, stiger, rutenett) blir én linje.
- Landskap, dyr, elvebredder, siv, broer og trær ved gruver, og stein og trær ved foten av fjell.
- Enkeltrute-spisser, tørre flekker i innsjøer og nedgravde plukkobjekter rettes.
- **Myk bakke** maler også om bar bakke: myke biomoverganger, små flekker, strender.

Ikke testet i spillet. På store kart kan det ta et minutt.

## Skaler møter {#scale}

**Skaler møter** øker eller reduserer styrken til mange voktere om gangen, med en prosent. Det virker på de valgte møtene, eller på alle. **Vanskelighetsgrad** avgrenser; en forhåndsvisning viser samlet verdi før og etter.

## Bibliotek {#library}

**Bibliotek** lagrer kopier under et navn: kopier med **Velg**, skriv et navn under **Lagre gjeldende kopi**, lagre. Søk i listen og lim inn en, også i et annet kart. **Åpne** viser dem som bilder i 100 % zoom, med filtre (**Bare objekter**...), sortering, omdøping og **Lim inn på kartet**. **Eksporter alle** og **Importer** deler en fil. Objekter de innlastede spilldataene ikke kjenner, utelates.

## Kartinnstillinger {#map-settings}

**Kartinnstillinger** i verktøylinjen åpner en dialog med kartets tittel, beskrivelse og brytere som **Turneringsregler**, **Forbud mot å leie helter**, **Deaktiver ukeeffekt** og **Egendefinert AI**. Hold musen over en bryter for å se hva den gjør.

## Portalkoblinger {#portal-links}

**Portalkoblinger** i rutenettinnstillingene tegner en linje mellom de to portalene i hvert par: hel for toveis, stiplet med piler (fra den aktive til den inaktive portalen) for enveis. Linjene beholder tykkelsen på alle zoomnivåer.
