---
title: Import mapy H3
category: generate
order: 2
---

## Import {#import}

Najpierw wczytaj dane gry (**Więcej** → **Dane gry**). Potem kliknij **Importuj mapę H3…** i **Wybierz plik i importuj…**. Mapa .h3m otwiera się jako nowa mapa.

## Co jest konwertowane {#converted}

- Teren, dekoracje, miasta, potwory, zasoby i portale.
- Warunek zwycięstwa, jeśli da się go zrobić.
- Miasta, które nie należały do żadnego gracza, pozostają neutralne.
- Zdarzenia czasowe stają się zadaniami. Zdarzenie tylko dla części graczy jest pokazywane tylko im (nieprzetestowane w grze).
- Ostatni przebieg automatycznej naprawy przesuwa obiekty blokujące wejścia lub przejścia.

## Statki i wyspy {#ships}

Olden Era nie ma łodzi, więc każda stocznia staje się portalem na swojej wyspie, a każda wyspa dostaje parę portali w obie strony do wyspy-węzła. Bohater dociera wtedy na każdą wyspę, jak statkiem. Nie sprawdzone w grze.

## Tabela mapowania {#mapping}

**Więcej** → **Mapowanie obiektów H3** pokazuje, jakim obiektem Olden Era staje się każdy obiekt H3. Twoje zmiany są zachowane i użyte przy następnym imporcie.

## Przeczytaj raport {#report}

Okno importu wypisuje to, czego nie udało się naprawić: portale bez pary, nieosiągalne przedmioty, odizolowanych graczy, obiekty poza mapą źródłową. **Zapisz raport…** i **Zapisz szczegóły (CSV)…** go zachowują.

## Potem {#after}

1. Kliknij **Sprawdź mapę** i napraw to, co wypisano (zobacz [Sprawdzanie i naprawa](guide:validate-and-fix)).
2. Sprawdź strażników i nagrody: siły z H3 różnią się od Olden Era.
3. Zagraj w niej w grze. Skonwertowana mapa jest nieprzetestowana, dopóki nie zostanie rozegrana.
