---
title: Importer et H3-kart
category: generate
order: 2
---

## Importer {#import}

Last først inn spilldataene (**Mer** → **Spilldata**). Klikk så på **Importer H3-kart…** og **Velg fil og importer…**. .h3m-kartet åpnes som et nytt kart.

## Hva som konverteres {#converted}

- Terreng, dekor, byer, monstre, ressurser og portaler.
- Et seiersvilkår, der det kan lages.
- Byer som ikke tilhørte noen spiller, forblir nøytrale.
- Tidsstyrte hendelser blir til oppdrag. En hendelse for bare noen spillere vises bare for dem (utestet i spillet).
- Et siste automatisk rettepass flytter objekter som blokkerer innganger eller veier.

## Skip og øyer {#ships}

Olden Era har ingen båter, så hvert skipsverft blir en portal på sin øy, og hver øy får et portalpar begge veier til en knutepunktøy. En helt kan da nå hver øy, slik et skip gjorde. Ikke testet i spillet.

## Koblingstabell {#mapping}

**Mer** → **H3-objektkobling** viser hvilket Olden Era-objekt hvert H3-objekt blir. Endringene dine beholdes og brukes ved neste import.

## Les rapporten {#report}

Importvinduet lister det som ikke kunne rettes opp: portaler uten partner, utilgjengelige ting, isolerte spillere, objekter utenfor kildekartet. **Lagre rapport…** og **Lagre detaljer (CSV)…** tar vare på den.

## Etterpå {#after}

1. Klikk på **Sjekk kartet** og rett opp det som listes (se [Valider og rett opp](guide:validate-and-fix)).
2. Sjekk vakter og belønninger: styrkene fra H3 er annerledes enn i Olden Era.
3. Spill det i spillet. Et konvertert kart er utestet til det er spilt.
