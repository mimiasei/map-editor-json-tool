---
title: Generator map losowych
category: generate
order: 1
---

## Otwórz go {#open}

Otwórz strzałkę obok **Nowa mapa** i kliknij **Generuj losową mapę** (Ctrl+Alt+R). Wybierz **Nazwa mapy**, **Rozmiar** i **Gracze**, a potem **Generuj**.

## Klasyczny czy Zaawansowany {#modes}

- **Klasyczny**: tylko główne wybory, takie jak **Bogactwo**, **Złożoność**, **Trudność** i **Woda**.
- **Zaawansowany**: trzy strony szczegółowych ustawień: **Konfiguracja mapy**, **Teren i biomy** i **Świat i trasy**.

## Opisz mapę {#describe}

Kliknij **Opisz mapę z pomocą AI…**, aby otworzyć okno z dwoma ekranami. **Opis** zawiera twój tekst; karty pod **Co uwzględnić** dodają do niego przykładowe zdanie. Opisz mapę własnymi słowami, tak długo jak chcesz: miejsca, kto zaczyna gdzie, cel i czego mapa ma mieć więcej lub mniej (drzew, gór, banków stworzeń). Potem kliknij **Zaplanuj strefy**. Usługa tekstowa (klucz z Kreatora historii, Gemini lub Groq) odpowie planem: strefy, biomy, zagrożenie i połączenia. Na ekranie **Przegląd** plan jest schematem obok listy stref; rozwiń strefę, aby zmienić jej nazwę lub ustawienia, potem **Użyj tego planu**: stanie się szablonem gry i ustawi rozmiar mapy. Opis opuszcza aplikację; darmowe plany mają limity. Nieprzetestowane w grze.

## Nazwy i zadanie celu {#plan-story}

Pierwsze miasto każdej strefy dostaje jej nazwę. Przy zaznaczonej opcji **Dodaj też intro i zadanie zdobycia miasta-celu** mapa dostaje też dialog wstępny i zadanie, które kończy mapę po zdobyciu miasta-celu. Teksty są po angielsku; usługa tekstowa pisze je, jeśli jest skonfigurowana. Bohater strefy startowej dostaje imię z pola **Imię bohatera** (kopia bohatera z gry pod nowym imieniem). Nieprzetestowane w grze.

## Jak wygrywa się mapę {#goal-kinds}

Rodzaj celu w planie wynika z twojego opisu i można go zmienić pod listą stref: zdobyć miasto-cel, pokonać strażników strefy celu (potwór lub boss) albo pokonać bohatera wroga (strefa celu to wtedy strefa startowa wroga). Każdy staje się zadaniem kończącym mapę; cel z bohaterem śledzi tego bohatera i uruchamia się, gdy zostanie usunięty, także przez odwrót lub poddanie się. Nieprzetestowane w grze.

## Boss sam w zamurowanej strefie {#lone-boss}

Podaj postać do pokonania i miejsce dla niej, które nie jest miastem (pustkowie, legowisko, ruiny), i napisz, że nie ma miasta. Mapa zamuruje wtedy tę strefę i poprowadzi do niej portal jednokierunkowy; boss nie może wyjść.

- Napisz to wprost: „nie ma miasta”, „jej legowisko jest zamknięte”. Podaj frakcję; z obrazem napisz, gdzie stoi.
- Jeśli boss włada miastem („Vespira włada Suncinder”), jest za to bohaterem tego miasta: bez muru i portalu.
- Jeśli plan poszedł drogą miasta, użyj **Zmień plan**: „zrób z Vespiry samotnego bossa bez miasta”.
- Boss należy do gracza jej frakcji. Niesprawdzone w grze.

## Zadania i akty {#story-acts}

Jeśli opis mówi, jakie mają być zadania, albo dzieli grę na akty, plan zawiera historię: uporządkowane kroki (odwiedź miejsca, zdobądź miasto, pokonaj strażników, nagroda, wybór) powiązane z wymienionymi strefami. Każdy krok zaczyna się po zakończeniu poprzedniego. Bez takich wskazówek dostajesz proste zadanie celu. Nieprzetestowane w grze.

## Zmień plan {#refine}

Na ekranie **Przegląd** pod schematem **Zmień plan** przyjmuje życzenie, na przykład „utrudnij Mordor” lub „dodaj trzeciego gracza”. Usługa dostaje twój opis, obecny plan (z twoimi zmianami) i życzenie, a zwraca cały plan; panel wypisuje, co się zmieniło. **Cofnij ostatnią zmianę** przywraca poprzedni plan. Każdą strefę można rozwinąć, a pokaże biomy (kliknij, aby zmienić, od 1 do 3), rozmiar i zagrożenie.

## Co może ustawić opis {#describe-sets}

| Część | O co możesz poprosić |
| --- | --- |
| Mapa | Rozmiar od S do XL; 4 do 12 stref, każda z nazwą, rolą (start, neutralna, skarb, cel), 1 do 3 biomami, rozmiarem i zagrożeniem od 1 do 5; połączenia stref: droga, strzeżone lub portal |
| Gracze | 1 do 8 stref startowych, każda z nazwanym bohaterem i, jeśli ją podasz, frakcją (Temple, Necropolis, Dungeon, Grove, Hive lub Schism); „6 miast” oznacza 6 graczy, chyba że napiszesz, że część jest neutralna; dodatkowi nazwani bohaterowie (pomocnik) przy mieście strefy startowej |
| Przedmioty | Własny przedmiot, który bohater nosi od pierwszej tury (broń, druga ręka, hełm, zbroja, płaszcz, buty, pierścień lub pas), na przykład miecz świetlny zrobiony z miecza. Kopiuje prawdziwy przedmiot tego rodzaju, więc jego siła jest siłą tego przedmiotu; nowe są tylko nazwa i tekst. Nieprzetestowane w grze |
| Trudność | Zagrożenie każdej strefy (od 1 do 5) określa siłę jej strażników i wejść; strzeżone połączenie jest jeszcze trudniejsze. Strefa startowa wrogiego bohatera to twierdza: dostaje zagrożenie i pierścień silnych strażników wokół miasta. Strefy mają półtora raza więcej skarbów i miejsc na pole niż duży szablon gry. Poproś o dużo skarbów lub mapę pełną rzeczy do znalezienia, by mieć około dwa razy tyle, albo o ubogą mapę, by mieć około połowy. Nieprzetestowane w grze |
| Nazwa mapy | Nazwa, jaką opis nadaje światu lub krainie, albo wymyślona przez usługę. Staje się nazwą projektu i przedrostkiem tekstów, questów i bohaterów; można ją zmienić w polu nazwy |
| Cotygodniowe potwory | Potwory pojawiające się na mapie na początku każdego tygodnia: ile, jakich poziomów (1 do 7) i opcjonalnie jedna frakcja. Ukryty quest umieszcza je na wolnym lądzie przez 12 tygodni; niesprawdzone w grze |
| Cel | Zdobyć miasto, pokonać strażników strefy albo pokonać wrogiego bohatera. Boss bez miasta (stoi na pustkowiu lub w legowisku) stoi sam w zamurowanej strefie, do której prowadzi portal jednokierunkowy; niesprawdzone w grze |
| Krajobraz i miejsca | Drzewa, góry, skały, krajobraz ogółem, skarby, miejsca i strażnicy jako brak, mało, normalnie lub dużo; całe rodziny miejsc pominięte (banki stworzeń, siedliska, świątynie i inne) |
| Historia | Zadania i akty: do 10 kroków (wstęp, odwiedzenie miejsc, zdobycie miasta, pokonanie strażników, surowce, licznik czasu, nagroda, wybór, finał), każdy powiązany ze strefą |

## Czego nie może ustawić {#describe-limits}

- Gdzie leży strefa na mapie (zachód, środek, wybrzeże), granic, rzek ani jednego wskazanego pasma gór. Trafiają do listy **Niezastosowano (brak ustawienia)** w planie.
- Nazwanego obiektu lub jednostki ani przedmiotu dla bohatera. Bohater dostaje tylko imię; jego frakcja jest losowa.
- Teksty powstają zawsze najpierw po angielsku. **Napisz teksty także po:** dodaje jeden język gry, tłumaczony z angielskiego (na przykład polski, rosyjski lub chiński). Wymaga usługi tekstowej.
- Skarby i strażnicy mało się zmieniają przy szablonie gry. Wszystko tutaj jest nieprzetestowane w grze.

## Poziom modelu {#model-level}

W ustawieniach **Pisarz tekstów** **Poziom modelu** wybiera model Gemini. **Lekki** jest najtańszy i darmowe klucze go obejmują. **Standardowy** to najnowszy model Flash, a **Zaawansowany** najnowszy model Pro: lepiej trzymają się długich opisów, ale zużywają więcej limitu. Poziom, którego twój klucz nie może użyć, cofa się o jeden niżej.

## Odpowiedź usługi {#describe-log}

Aby zobaczyć, jak usługa odczytała opis, otwórz dziennik aplikacji (`%LOCALAPPDATA%\com.oe.map-editor\logs`). Każdy plan zapisuje twój opis, surową odpowiedź i plan zachowany przez aplikację. Klucz nigdy nie jest zapisywany.

## Szablon gry {#template}

**Użyj szablonu gry…** buduje mapę z jednego z szablonów gry. Szablon ustala wtedy graczy, bohaterów, bogactwo, obiekty i wodę, a te ustawienia robią się szare.

## Ziarno {#seed}

To samo **Ziarno** daje tę samą mapę. **Wylosuj ziarno ponownie** wybiera nowe. Dokładne ziarno możesz wpisać na stronie **Konfiguracja mapy** w trybie **Zaawansowany**.

## Podgląd {#preview}

**Podgląd na żywo** (na karcie **Podgląd mapy**, na każdej stronie) pokazuje teren przed obiektami i odświeża się, gdy zmieniasz ustawienia terenu. **Tylko teren** kończy po terenie.

## Wynik {#result}

**Otwórz mapę** wczytuje mapę w siatce mapy. **Generuj ponownie** losuje znowu z tymi samymi ustawieniami. **Zapisz szablon…** i **Wczytaj szablon…** zachowują twoje ustawienia.

Sprawdź wynik przez **Sprawdź mapę** (karty **Sprawdź** i **Uczciwość**).

## Dodaj do istniejącej mapy {#generate-on-map}

**Generuj na mapie** dodaje wygenerowane dekoracje i obiekty interaktywne do otwartej mapy.

## Zakazy {#bans}

**Zablokowane frakcje** nie dostają miasta startowego ani neutralnego; start na takiej ziemi dostaje losową dozwoloną frakcję. **Zakazane zaklęcia** i **Zakazane artefakty** otwierają listę z kartami, filtrami i wyszukiwaniem; zaznacz to, czego mapa nie ma zawierać.
