---
title: Kart fra bilde
category: generate
order: 3
---

## Start {#start}

Klikk på **AI Map Setup** (skrivebordsappen, kartvisning) og **Last opp bilde**, så **Velg bilde…**. Alle bilder av en verden duger: et malt kart, et skjermbilde, et atlas. Det leses bare på denne datamaskinen, med mindre du velger å sende det med en beskrivelse (se Beskriv kartet).

## Velg havet {#sea}

Klikk på havet i bildet. Kortet **Rutenettresultat** til høyre viser land og vann i kartet.

- **Havet**: neste klikk bytter havfargen.
- **Mer hav**: legger til en farge, for et hav med et helt annet grunnvannsbelte.
- **Land**: markerer en farge som land, for et bilde med blåaktig land.

Flytt toleranseglideren til kysten ser riktig ut.

## Lag kartet {#create}

Velg navn, størrelse og grunn i landet, og klikk **Opprett**. Det nye kartet har bare land og vann. Bildet blir liggende bak; gjennomsiktigheten stilles inn i innstillingene for Kartrutenettet. Mal biomer, innsjøer og byer med verktøyene i Kartrutenettet. Ikke testet i spillet.

## Mal og fullfør {#finish}

Mal biomer, innsjøer, elver, veier, byer (én spillerby per spiller, **Tilfeldig by**-objekter for nøytrale) og skog- og fjellområder med **Regioner**. Åpne så **Generer på kartet** velg **Sett opp fra kartet mitt** under **Start fra** og klikk **Fullfør kartet**. Det utleder sonene fra byene og landmassene, binder landmasser som havet skiller sammen med portaler, gir hver spillerby en helt og fyller de markerte områdene. Ikke testet i spillet.

## Fyll former {#fills}

**Fyll en form** gir en form betydningen du velger under **Mal som**: en grunntype, **Hav eller innsjø**, **Skog**, **Fjell** eller en by. Den hvite omrisslinjen viser hva et klikk fyller. Farger innenfor toleransen teller, og hull i omrisset opp til hullinnstillingen lukkes, så en brutt kystlinje ikke lar fyllingen lekke.

- **Mal fra blankt** gir et tomt hav å male på, så du trenger ikke bilde: lag land med **Pensel**, **Rektangel**, **Ellipse** og **Fyll en form**, og sett så byer.
- **Pensel** maler der en form ikke har omriss; **By** setter en spillers by eller en nøytral by.
- **Angre** går tilbake (20 steg); **Fjern alle fyllinger** tømmer laget.
- **Fyll automatisk** gjetter grunntyper, skoger, fjell og byer ut fra fargene i bildet (nøyaktig hvis det bruker fargene i tegnforklaringen); rediger resultatet, eller **Angre**. Musehjulet zoomer bildet.
- **Opprett** leser så fyllingene: grunntyper, innsjøer og byer, med soner og portaler mellom landmasser. Skog- og fjellfyllinger blir Regioner-hint. Ikke testet i spillet.

## Beskriv først, form så {#plan-here}

**Beskriv** er første trinn: skriv hva kartet handler om (kongedømmer, innsjøer, farer) og huk av hva som skal være med, eller **Hopp over**. **Fortsett til formen** fører til maling. Raden **Beskrivelse** under kartinnstillingene viser status; **Skriv en** / **Rediger** / **Se over planen** åpner den igjen. **Lag kart** planlegger en beskrivelse uten plan og spør før et kart lages av bildet alene (**Skriv en beskrivelse** eller **Opprett uten plan**).

Når planen nevner kongedømmer og bildet ikke har spillerbyer til dem, legger Opprett dem til, på land nær der planen plasserer hver sone. Bildet ditt endres ikke. Et ferdig kart åpner panelet «Kartet er klart» med det som ble lagt til: **Åpne i Kartrutenett** for å redigere, eller **Juster lagene** for innstillingene i Generer på kartet. Ikke testet i spillet.

## Først plan, så kart {#create-plan}

Har beskrivelsen ingen plan ennå, heter knappen **Lag plan**: den planlegger først og åpner planen for gjennomgang, så bygger **Lag kart** kartet.

## Beskriv kartet {#describe}

I **Generer på dette kartet** virker **Beskriv kartet (valgfritt)**-boksen som for et tilfeldig kart, og med et bilde bak kartet lar **Send også bildet bak kartet, så planen følger det** Gemini lese det også. Planen gir da hver sone en posisjon på bildet, som kobles til kartets regioner. **Bruk denne planen på kartet** beholder den til du klikker **Fullfør kartet**: vakter skaleres med faren i hver sone, byer og helter får navnene sine, og målet, fiendens festning, ekstra helter, gjenstander og historien legges til; mengdene (skatt, steder, vakter) følger også planen. Land, vann og biomer kommer alltid fra selve bildet. Bare Gemini leser bilder; bildet krympes til 1024 px og lagres ikke. Ikke testet i spillet.

## Mal på et åpent kart {#open-map}

Med et kart åpent maler **Mal på åpent kart** (ved siden av knappen for å lage) land og vann fra bildet på det, i stedet for å lage et nytt kart. Sett først kartstørrelsen til det åpne kartets. Biomer kommer fra fyllene. Byfyll legger til byer: spillerbyer tar de neste ledige spillerplassene (i kartrekkefølge, ikke etter de malte numrene), nøytrale blir tilfeldige byer. Skogfyll får trær og fjellfyll får fjell, valgt etter underlaget, med opptil 10 % fra andre biomer (aldri et med sterk kontrast). Vann og ruter som allerede er tatt av objekter røres ikke. Ett angretrinn. Utestet i spillet.

## Begrensninger {#limits}

Bare land og vann leses fra bildet. Et bilde over 16 megapiksler avvises. Bare i skrivebordsappen.
