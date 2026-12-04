---
title: Mapa z obrazu
category: generate
order: 3
---

## Start {#start}

Kliknij **Mapa z obrazu…** (aplikacja desktopowa, widok mapy) i **Wybierz obraz…**. Nadaje się każdy obraz świata: namalowana mapa, zrzut ekranu, atlas. Jest czytany tylko na tym komputerze, chyba że zdecydujesz się wysłać go z opisem (zob. Opisz mapę).

## Wskaż morze {#sea}

Kliknij morze na obrazie. Podgląd po prawej pokazuje ląd i wodę przyszłej mapy.

- **Morze**: następne kliknięcie zastępuje kolor morza.
- **Więcej morza**: dodaje kolor, dla morza z bardzo innym pasem płycizn.
- **Ląd**: oznacza kolor jako ląd, dla obrazu z niebieskawym lądem.

Przesuwaj suwak tolerancji, aż wybrzeże będzie wyglądać dobrze.

## Utwórz mapę {#create}

Ustaw nazwę, rozmiar i podłoże lądu, potem kliknij **Utwórz**. Nowa mapa ma tylko ląd i wodę. Obraz zostaje za nią; jego przezroczystość ustawisz w ustawieniach Siatki mapy. Maluj biomy, jeziora i miasta narzędziami Siatki mapy. Nieprzetestowane w grze.

## Maluj i dokończ {#finish}

Maluj biomy, jeziora, rzeki, drogi, miasta (jedno miasto gracza na gracza, obiekty **Losowe miasto** dla neutralnych) oraz obszary lasu i gór narzędziem **Regiony**. Potem otwórz **Generuj na mapie** i kliknij **Dokończ mapę** przy zaznaczonej opcji **Malowana mapa**. Wyprowadzi strefy z miast i mas lądu, połączy portalami masy lądu odcięte morzem, da każdemu miastu gracza bohatera i wypełni zaznaczone obszary. Nieprzetestowane w grze.

## Opisz mapę {#describe}

W **Generuj na tej mapie** pole **Opisz mapę (opcjonalnie)** działa jak dla mapy losowej, a przy obrazie za mapą opcja **Wyślij także obraz za mapą, aby plan się do niego stosował** pozwala Gemini go odczytać. Plan nadaje wtedy każdej strefie położenie na obrazie, dopasowane do regionów mapy. **Użyj tego planu na mapie** zachowuje go do kliknięcia **Dokończ mapę**: strażnicy skalują się z zagrożeniem strefy, miasta i bohaterowie dostają nazwy, a cel, wroga twierdza, dodatkowi bohaterowie, przedmioty i historia są dodawane; ilości (skarby, miejsca, strażnicy) też idą za planem. Ląd, woda i biomy zawsze pochodzą z samego obrazu. Tylko Gemini czyta obrazy; obraz jest zmniejszany do 1024 px i nie jest przechowywany. Nieprzetestowane w grze.

## Ograniczenia {#limits}

Z obrazu czytane są tylko ląd i woda. Obraz powyżej 16 megapikseli jest odrzucany. Tylko aplikacja desktopowa.
