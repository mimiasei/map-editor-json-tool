---
title: Mapa z obrazu
category: generate
order: 3
---

## Start {#start}

Kliknij **AI Map Setup** (aplikacja desktopowa, widok mapy) i **Wgraj obraz**, potem **Wybierz obraz…**. Nadaje się każdy obraz świata: namalowana mapa, zrzut ekranu, atlas. Jest czytany tylko na tym komputerze, chyba że zdecydujesz się wysłać go z opisem (zob. Opisz mapę).

## Wskaż morze {#sea}

Kliknij morze na obrazie. Karta **Wynik w kafelkach** po prawej pokazuje ląd i wodę przyszłej mapy.

- **Morze**: następne kliknięcie zastępuje kolor morza.
- **Więcej morza**: dodaje kolor, dla morza z bardzo innym pasem płycizn.
- **Ląd**: oznacza kolor jako ląd, dla obrazu z niebieskawym lądem.

Przesuwaj suwak tolerancji, aż wybrzeże będzie wyglądać dobrze.

## Utwórz mapę {#create}

Ustaw nazwę, rozmiar i podłoże lądu, potem kliknij **Utwórz**. Nowa mapa ma tylko ląd i wodę. Obraz zostaje za nią; jego przezroczystość ustawisz w ustawieniach Siatki mapy. Maluj biomy, jeziora i miasta narzędziami Siatki mapy. Nieprzetestowane w grze.

## Maluj i dokończ {#finish}

Maluj biomy, jeziora, rzeki, drogi, miasta (jedno miasto gracza na gracza, obiekty **Losowe miasto** dla neutralnych) oraz obszary lasu i gór narzędziem **Regiony**. Potem otwórz **Generuj na mapie** wybierz **Skonfiguruj z mojej mapy** w sekcji **Zacznij od** i kliknij **Dokończ mapę**. Wyprowadzi strefy z miast i mas lądu, połączy portalami masy lądu odcięte morzem, da każdemu miastu gracza bohatera i wypełni zaznaczone obszary. Nieprzetestowane w grze.

## Wypełnianie kształtów {#fills}

**Wypełnij kształt** nadaje kształtowi znaczenie wybrane w **Maluj jako**: rodzaj terenu, **Morze lub jezioro**, **Las**, **Góry** albo miasto. Biały kontur pokazuje, co wypełni kliknięcie. Liczą się kolory w granicach tolerancji, a luki w konturze do wartości ustawienia luk są zamykane, więc przerwana linia brzegowa nie pozwoli wypełnieniu wyciec.

- **Maluj od zera** daje puste morze do malowania, więc obraz nie jest potrzebny: twórz ląd przez **Pędzel**, **Prostokąt**, **Elipsa** i **Wypełnij kształt**, potem stawiaj miasta.
- **Pędzel** maluje tam, gdzie kształt nie ma konturu; **Miasto** stawia miasto gracza albo neutralne.
- **Cofnij** wraca (20 kroków); **Usuń wszystkie wypełnienia** czyści warstwę.
- **Wypełnij automatycznie** zgaduje rodzaje terenu, lasy, góry i miasta z kolorów obrazu (dokładnie, gdy używa kolorów legendy); popraw wynik albo **Cofnij**. Kółko myszy powiększa obraz.
- **Utwórz** odczytuje wypełnienia: rodzaje terenu, jeziora i miasta, ze strefami i portalami między lądami. Wypełnienia lasu i gór stają się podpowiedziami Regionów. Niesprawdzone w grze.

## Najpierw opis, potem kształt {#plan-here}

**Opisz** to pierwszy krok: napisz, o czym jest mapa (królestwa, jeziora, zagrożenia) i zaznacz, co dodać, albo **Pomiń**. **Dalej do kształtu** prowadzi do malowania. Wiersz **Opis** pod ustawieniami mapy pokazuje stan; **Napisz** / **Edytuj** / **Przejrzyj plan** otwierają go ponownie. **Utwórz mapę** zaplanuje opis bez planu i zapyta przed zrobieniem mapy z samego obrazu (**Napisz opis** lub **Utwórz bez planu**).

Gdy plan wymienia królestwa, a malowidło nie ma dla nich miast graczy, Utwórz je dodaje, na lądzie blisko pozycji każdej strefy. Twoje malowidło się nie zmienia. Gotowa mapa otwiera panel „Mapa gotowa” z tym, co dodano: **Otwórz w Siatce mapy**, aby edytować, lub **Dostosuj warstwy** dla ustawień Generuj na mapie. Nie testowano w grze.

## Najpierw plan, potem mapa {#create-plan}

Gdy opis nie ma jeszcze planu, przycisk nazywa się **Utwórz plan**: najpierw planuje i otwiera plan do przejrzenia, a potem **Utwórz mapę** buduje mapę.

## Opisz mapę {#describe}

W **Generuj na tej mapie** pole **Opisz mapę (opcjonalnie)** działa jak dla mapy losowej, a przy obrazie za mapą opcja **Wyślij także obraz za mapą, aby plan się do niego stosował** pozwala Gemini go odczytać. Plan nadaje wtedy każdej strefie położenie na obrazie, dopasowane do regionów mapy. **Użyj tego planu na mapie** zachowuje go do kliknięcia **Dokończ mapę**: strażnicy skalują się z zagrożeniem strefy, miasta i bohaterowie dostają nazwy, a cel, wroga twierdza, dodatkowi bohaterowie, przedmioty i historia są dodawane; ilości (skarby, miejsca, strażnicy) też idą za planem. Ląd, woda i biomy zawsze pochodzą z samego obrazu. Tylko Gemini czyta obrazy; obraz jest zmniejszany do 1024 px i nie jest przechowywany. Nieprzetestowane w grze.

## Malowanie na otwartej mapie {#open-map}

Gdy mapa jest otwarta, **Maluj na otwartej mapie** (obok przycisku tworzenia) maluje ląd i wodę z obrazu na niej zamiast tworzyć nową mapę. Najpierw ustaw rozmiar otwartej mapy. Biomy pochodzą z wypełnień. Wypełnienia miast dodają miasta: miasta graczy zajmują kolejne wolne miejsca graczy (w kolejności mapy, nie wg malowanych numerów), neutralne stają się losowymi miastami. Wypełnienia lasu dostają drzewa, a gór — góry, dobrane do podłoża, z do 10% z innych biomów (nigdy mocno kontrastowego). Woda i pola zajęte już przez obiekty zostają bez zmian. Jeden krok cofania. Nieprzetestowane w grze.

## Ograniczenia {#limits}

Z obrazu czytane są tylko ląd i woda. Obraz powyżej 16 megapikseli jest odrzucany. Tylko aplikacja desktopowa.
