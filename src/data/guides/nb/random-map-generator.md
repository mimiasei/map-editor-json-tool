---
title: Generator for tilfeldige kart
category: generate
order: 1
---

## Åpne den {#open}

Åpne pilen ved siden av **Nytt kart** og klikk på **Generer tilfeldig kart** (Ctrl+Alt+R). Velg **Kartnavn**, **Størrelse** og **Spillere**, og så **Generer**.

## Klassisk eller Avansert {#modes}

- **Klassisk**: bare hovedvalgene, som **Rikdom**, **Kompleksitet**, **Vanskelighetsgrad** og **Vann**.
- **Avansert**: tre sider med detaljerte innstillinger: **Kartoppsett**, **Terreng og biomer** og **Verden og ruter**.

## Beskriv kartet {#describe}

Klikk **Beskriv kartet med KI …** for å åpne et vindu med to trinn. **Beskrivelse** inneholder teksten din; kortene under **Hva bør være med** legger til en eksempelsetning. Beskriv kartet med egne ord, så langt du vil: stedene, hvem som starter hvor, målet og hva kartet skal ha mer eller mindre av (trær, fjell, skapningsbanker). Klikk så **Planlegg sonene**. Teksttjenesten (nøkkelen fra Historiebyggeren, Gemini eller Groq) svarer med en plan: soner, biomer, fare og hvordan de henger sammen. På **Gjennomgang** vises planen som en skisse ved siden av sonelisten; åpne en sone for å gi den nytt navn eller endre innstillingene, og velg **Bruk denne planen**: den blir spillmalen og setter kartstørrelsen. Beskrivelsen forlater appen; gratisnivåer har grenser. Ikke testet i spillet.

## Navn og målkvest {#plan-story}

Den første byen i hver sone får sonens navn. Med **Legg også til en intro og et oppdrag for å ta målbyen** avkrysset får kartet også en introdialog og et oppdrag som avslutter kartet når du tar målbyen. Tekstene er på engelsk; teksttjenesten skriver dem hvis den er satt opp. Helten i en startsone får navnet i feltet **Heltenavn** (en kopi av spillets helt med nytt navn). Ikke testet i spillet.

## Hvordan kartet vinnes {#goal-kinds}

Målarten i planen kommer fra formuleringen din og kan endres under sonelisten: ta målbyen, beseire vaktene i målsonen (monster eller sjef) eller beseire fiendens helt (målsonen er da fiendens startsone). Hver blir et oppdrag som avslutter kartet; heltemålet følger denne helten og utløses når helten fjernes, også ved retrett eller overgivelse. Ikke testet i spillet.

## En boss alene i en innmurt sone {#lone-boss}

Navngi en figur som skal beseires og et sted for den som ikke er en by (ødeland, hule, ruin), og si at den ikke har noen by. Kartet murer da inn sonen og fører en enveisportal inn i den; bossen kan ikke komme ut.

- Si det tydelig: «hun har ingen by», «hulen hennes er forseglet». Nevn fraksjonen hennes; med bilde, si hvor hun står.
- Hvis bossen styrer en by («Vespira styrer Suncinder»), er hun heller byens helt: ingen mur, ingen portal.
- Hvis planen valgte bybanen, bruk **Endre planen**: «gjør Vespira til en ensom boss uten by».
- Bossen tilhører spilleren med fraksjonen hennes. Ikke testet i spillet.

## Oppdrag og akter {#story-acts}

Hvis beskrivelsen din sier hva oppdragene skal være, eller deler spillet i akter, får planen en historie: ordnede steg (besøk steder, ta en by, beseire vakter, en belønning, et valg) knyttet til sonene du nevnte. Hvert steg starter når det forrige er ferdig. Uten slik ordlyd får du det enkle målopppdraget. Ikke testet i spillet.

## Endre planen {#refine}

På **Gjennomgang** tar **Endre planen** under skissen imot et ønske som «gjør Mordor vanskeligere» eller «legg til en tredje spiller». Tjenesten får beskrivelsen din, planen slik den er nå (med dine endringer) og ønsket, og sender hele planen tilbake; panelet viser hva som ble endret. **Angre siste endring** henter forrige plan tilbake. Hver sone kan åpnes og viser da biomer (klikk for å endre, 1 til 3), størrelse og fare.

## Hva en beskrivelse kan sette {#describe-sets}

| Del | Hva du kan be om |
| --- | --- |
| Kart | Størrelse S til XL; 4 til 12 soner, hver med navn, rolle (start, nøytral, skatt, mål), 1 til 3 biomer, størrelse og fare fra 1 til 5; lenker mellom soner: vei, bevoktet eller portal |
| Spillere | 1 til 8 startsoner, hver med en navngitt helt og, hvis du nevner en, en fraksjon (Temple, Necropolis, Dungeon, Grove, Hive eller Schism); «6 byer» betyr 6 spillere, med mindre du sier at noen er nøytrale; ekstra navngitte helter (en håndlanger) ved siden av byen i en startsone |
| Gjenstander | En egen gjenstand en helt bærer fra første runde (våpen, andrehånd, hjelm, rustning, kappe, støvler, ring eller belte), for eksempel et lyssverd laget av et sverd. Den kopierer en ekte gjenstand av den typen, så styrken er den gjenstandens; bare navn og tekst er nye. Ikke testet i spillet |
| Vanskelighet | Faren til hver sone (1 til 5) bestemmer hvor sterke vaktene og inngangene er; en bevoktet lenke er enda hardere. Startsonen til fiendens helt er en festning: den får en fare og en ring av sterke vakter rundt byen. Sonene har halvannen gang så mye skatt og så mange steder per rute som spillets store mal. Be om mye skatt eller et kart fullt av ting å finne for omtrent det dobbelte, eller et tynt kart for omtrent det halve. Ikke testet i spillet |
| Kartnavn | Navnet beskrivelsen gir verdenen eller landet, eller et tjenesten finner på. Det blir prosjektets navn og prefikset til tekstene, oppdragene og heltene som lages; kan endres i navnefeltet |
| Ukentlige monstre | Monstre som dukker opp på kartet i starten av hver uke: hvor mange, hvilke nivåer (1 til 7) og eventuelt én fraksjon. Et skjult oppdrag setter dem ut på ledig land i 12 uker; ikke testet i spillet |
| Mål | Ta en by, beseire vaktene i en sone eller beseire fiendens helt. En boss uten by (han står i et ødeland eller en hule) står alene i en innmurt sone som en enveisportal fører inn til; ikke testet i spillet |
| Landskap og steder | Trær, fjell, steiner, landskap totalt, skatt, steder og vakter som ingen, få, normal eller mange; hele stedsfamilier utelatt (skapningsbanker, boliger, helligdommer og mer) |
| Historie | Oppdrag og akter: opptil 10 steg (intro, besøk steder, ta en by, beseire vakter, ressurser, en tidtaker, en belønning, et valg, en finale), hvert knyttet til en sone |

## Hva den ikke kan sette {#describe-limits}

- Hvor en sone ligger på kartet (vest, midten, kyst), grenser, elver eller én bestemt fjellkjede. Disse står under **Ikke brukt (ingen innstilling for det)** i planen.
- Et navngitt objekt eller en enhet, eller en gjenstand til en helt. En helt får bare et navn; fraksjonen er tilfeldig.
- Tekstene skrives alltid først på engelsk. **Skriv tekstene også på:** legger til ett språk til fra spillet, oversatt fra engelsk (for eksempel polsk, russisk eller kinesisk). Det krever tekstjenesten.
- Skatt og vakter endrer seg lite med en spillmal. Alt dette er ikke testet i spillet.

## Modellnivå {#model-level}

I innstillingene for **Tekstskriver** velger **Modellnivå** Gemini-modellen. **Lett** er den billigste, og gratis nøkler dekker den. **Standard** er den nyeste Flash-modellen og **Avansert** den nyeste Pro-modellen: de følger lange beskrivelser bedre, men koster mer kvote. Et nivå nøkkelen din ikke kan bruke, faller tilbake til nivået under.

## Svaret fra tjenesten {#describe-log}

For å se hvordan tjenesten leste beskrivelsen din, åpne applogg-mappen (`%LOCALAPPDATA%\com.oe.map-editor\logs`). Hver plan skriver beskrivelsen din, det rå svaret og planen appen beholdt. Nøkkelen logges aldri.

## Spillmal {#template}

**Bruk en spillmal…** bygger kartet fra en av spillets egne maler. Malen bestemmer da spillere, helter, rikdom, objekter og vann, og disse valgene blir grå.

## Seed {#seed}

Samme **Seed** gir samme kart. **Trekk ny seed** velger en ny. Du kan skrive inn en eksakt seed på siden **Kartoppsett** i **Avansert**.

## Forhåndsvisning {#preview}

**Direkteforhåndsvisning** (på kortet **Kartforhåndsvisning**, på hver side) viser terrenget før objektene og oppdateres når du endrer terreninnstillingene. **Bare terreng** stopper etter terrenget.

## Resultat {#result}

**Åpne kart** laster kartet i kartrutenettet. **Generer på nytt** kaster om med de samme innstillingene. **Lagre mal…** og **Last inn mal…** tar vare på innstillingene dine.

Sjekk resultatet med **Sjekk kartet** (fanene **Valider** og **Rettferdighet**).

## Legg til på et eksisterende kart {#generate-on-map}

**Generer på kartet** legger genererte dekorasjoner og interaktive objekter til kartet du har åpent.

## Forbud {#bans}

**Forbudte fraksjoner** får ingen startby og ingen nøytral by; en start på slikt land får en tilfeldig tillatt fraksjon. **Forbudte trylleformler** og **Forbudte artefakter** åpner en liste med faner, filtre og søk; kryss av for det kartet ikke skal ha.
