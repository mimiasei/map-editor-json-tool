---
title: Generator map losowych
category: generate
order: 1
---

## Otwórz go {#open}

Kliknij **Generuj losową mapę** (Ctrl+Alt+R). Wybierz **Nazwa mapy**, **Rozmiar** i **Gracze**, a potem **Generuj**.

## Klasyczny czy Zaawansowany {#modes}

- **Klasyczny**: tylko główne wybory, takie jak **Bogactwo**, **Złożoność**, **Trudność** i **Woda**.
- **Zaawansowany**: grupy szczegółowych ustawień terenu, dróg i rzek, skarbów, strażników i więcej.

## Opisz mapę {#describe}

Opisz mapę własnymi słowami, tak długo jak chcesz: miejsca, kto zaczyna gdzie, cel i czego mapa ma mieć więcej lub mniej (drzew, gór, banków stworzeń). Potem kliknij **Zaplanuj strefy**. Usługa tekstowa (klucz z Kreatora historii, Gemini lub Groq) odpowie planem: strefy, biomy, zagrożenie i połączenia. Zmień nazwy stref lub ich zagrożenie, potem **Użyj tego planu**: stanie się szablonem gry i ustawi rozmiar mapy. Opis opuszcza aplikację; darmowe plany mają limity. Nieprzetestowane w grze.

## Nazwy i zadanie celu {#plan-story}

Pierwsze miasto każdej strefy dostaje jej nazwę. Przy zaznaczonej opcji **Dodaj też intro i zadanie zdobycia miasta-celu** mapa dostaje też dialog wstępny i zadanie, które kończy mapę po zdobyciu miasta-celu. Teksty są po angielsku; usługa tekstowa pisze je, jeśli jest skonfigurowana. Bohater strefy startowej dostaje imię z pola **Imię bohatera** (kopia bohatera z gry pod nowym imieniem). Nieprzetestowane w grze.

## Jak wygrywa się mapę {#goal-kinds}

Rodzaj celu w planie wynika z twojego opisu i można go zmienić pod listą stref: zdobyć miasto-cel, pokonać strażników strefy celu (potwór lub boss) albo pokonać bohatera wroga (strefa celu to wtedy strefa startowa wroga). Każdy staje się zadaniem kończącym mapę; cel z bohaterem śledzi tego bohatera i uruchamia się, gdy zostanie usunięty, także przez odwrót lub poddanie się. Nieprzetestowane w grze.

## Zadania i akty {#story-acts}

Jeśli opis mówi, jakie mają być zadania, albo dzieli grę na akty, plan zawiera historię: uporządkowane kroki (odwiedź miejsca, zdobądź miasto, pokonaj strażników, nagroda, wybór) powiązane z wymienionymi strefami. Każdy krok zaczyna się po zakończeniu poprzedniego. Bez takich wskazówek dostajesz proste zadanie celu. Nieprzetestowane w grze.

## Szablon gry {#template}

**Użyj szablonu gry…** buduje mapę z jednego z szablonów gry. Szablon ustala wtedy graczy, bohaterów, bogactwo, obiekty i wodę, a te ustawienia robią się szare.

## Ziarno {#seed}

To samo **Ziarno** daje tę samą mapę. **Wylosuj ziarno ponownie** wybiera nowe. Dokładne ziarno możesz wpisać w **Zaawansowany**.

## Podgląd {#preview}

**Podgląd na żywo** pokazuje teren, potem drogi i rzeki, przed obiektami. Dostrój ustawienia, potem kliknij **Zatwierdź teren** i **Zatwierdź drogi**. **Tylko teren** kończy po terenie.

## Wynik {#result}

**Otwórz mapę** wczytuje mapę w siatce mapy. **Generuj ponownie** losuje znowu z tymi samymi ustawieniami. **Zapisz szablon…** i **Wczytaj szablon…** zachowują twoje ustawienia.

Sprawdź wynik przez **Sprawdź** i **Uczciwość**.

## Dodaj do istniejącej mapy {#generate-on-map}

**Generuj na mapie** dodaje wygenerowane dekoracje i obiekty interaktywne do otwartej mapy.
