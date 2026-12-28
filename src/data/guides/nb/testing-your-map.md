---
title: Teste kartet ditt
category: troubleshooting
order: 1
---

## Oppdrag vises ikke i HoMM:OE-kartredigereren

Oppdragslogikk, tellere og utløsere ligger i .map-filen, men spillets egen kartredigerer viser bare det visuelle laget (terreng, objekter, helter). Spillet leser oppdragene under kjøring.

> **Advarsel:** For å se oppdragene virke, spill kartet i spillet. Ikke forvent dem i spillets kartredigerer.

## Testflyten

1. Gjør endringene i denne redigereren
2. Lagre (Ctrl+S), og klikk **Publiser**
3. Start spillet og last kartet
4. Test scenarioet, og gjenta
5. Hvis noe ikke kjører, send linjene fra `Player.log`

## Hvor oppdragene er lagret

Lagre og **Publiser** skriver oppdragene inn i selve .map-filen. .json-filen ved siden av er redigererens egen kopi; spillet leser den ikke. Ikke pakk ut eller rediger kartet for hånd. Første lagring beholder en .bak-kopi av originalen.

## Bruk validering først

Før du tester i spillet, klikk **Sjekk kartet** i verktøylinjen. Valideringen fanger opp:

- Manglende lokaliseringstokens
- Tellerreferanser som ikke samsvarer med deklarerte tellere
- Referanser til oppdrags-/underoppdrags-SID-er som ikke finnes
- Tomme påkrevde parametere

Rett opp alle feil før du tester. Advarsler er informative — spillet kan fortsatt kjøre riktig.

## Tips for rask iterasjon

- Bruk `CounterSet` for å spole frem oppdragstilstand i en testutløser (f.eks. sett `quest_stage` til 5 på tur 1 for å teste logikk sent i spillet)
- Bruk `SpawnHero` for å plassere en bestemt helt for å teste betingelser som krever at en helt finnes
- Bruk `RevealFogOfWar` ved kartstart med en stor radius for å se alt under testing
