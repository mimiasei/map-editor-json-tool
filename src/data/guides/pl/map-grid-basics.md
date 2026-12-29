---
title: Siatka mapy – podstawy
category: map
order: 1
---

## Przeglądaj i Maluj {#modes}

- **Przeglądaj**: kliknij pole, aby zobaczyć, co na nim jest. Pole wyszukiwania znajduje obiekty po SID lub nazwie.
- **Maluj**: wybierz narzędzie, aby zmienić mapę (zobacz [Narzędzia malowania](guide:paint-tools)).

Esc kończy aktywne narzędzie.

## Poruszanie się {#navigate}

- Kółko: zoom. Przeciąganie prawym przyciskiem: przesuwanie. Strzałki: przesuwanie.
- Przyciski paska: przybliż, oddal, **Przybliż do 100%**, **Dopasuj do okna**.

## Minimapa {#minimap}

Mała mapa pokazuje, gdzie jesteś. Kliknij ją lub przeciągnij, aby tam skoczyć. Przeciągnij jej pasek tytułu, aby ją przesunąć, a dwukrotne kliknięcie tytułu przywraca położenie. Koło zębate ustawia przezroczystość i pokazuje drogi i rzeki. Ukryj ją jej X-em; ikona mapy na pasku narzędzi ją przywraca.

Liczby oznaczają start każdego gracza.

## Nakładki {#overlays}

- **Przełącz nakładkę zablokowanych pól**: czerwone pola są nieprzejezdne, zielone to wejścia do obiektów. Czerwony wygrywa tam, gdzie się nakładają.
- **Wypełnienie obszarów graczy**: koloruje obszary graczy (zobacz [Strefy i obszary graczy](guide:zones-player-areas)).

## Zaznaczanie i kopiowanie {#select}

Z narzędziem **Zaznacz** pasek jest podzielony na grupy: **Kształt** (**Prostokąt**, **Lasso**), **Zaznaczenie** (**Odwróć**, **Odznacz**, **Wyczyść**), **Schowek** (**Kopiuj**, **Wklej**, **Obróć**), **Biblioteka** i **Na obszarze**. Kliknij obiekt, Shift+klik dodaje, albo przeciągnij. Ctrl+C kopiuje; pasek pokazuje wtedy, co wklejasz: X odbija, R obraca, klik stawia, **Anuluj** lub Esc kończy. Delete usuwa zaznaczenie.

## Co kopiować {#layers}

Pasek pod belką, **Co kopiować**, ma znacznik dla każdej warstwy: **Obiekty**, **Woda i wysokość**, **Teren**, **Drogi**, **Rzeki**, **Malowanie stref**. **Wszystko** włącza wszystkie. Wszystkie oprócz **Obiekty** wymagają obszaru zaznaczenia i bez niego są przyciemnione. Wklejanie zapisuje tylko skopiowane warstwy, wymienione pod **Zostanie zapisane**. Nie testowane w grze. Strzałka po lewej zwija go do jednej linii, która nadal pokazuje, co jest kopiowane.

## Obszar zaznaczenia {#area}

Prostokąt lub lasso przeciągnięte narzędziem **Zaznacz** ustawia też obszar zaznaczenia (maszerujące mrówki). Każde narzędzie malowania, także wypełnianie, zmienia wtedy tylko pola wewnątrz. Przytrzymaj Shift, aby dodać do obszaru (kursor pokazuje ikonę dodawania), Alt, aby odjąć (ikonę usuwania). Ctrl+D odznacza, Ctrl+Shift+I odwraca, Esc czyści. **Miękka krawędź**: wzdłuż granicy (1-5 pól) narzędzia obiektów stawiają tylko obiekty, po których można chodzić. Nie testowane w grze.

## Zasięg bohatera {#reach}

Przycisk **Zasięg bohatera** pokazuje, dokąd dojdzie bohater 1. poziomu bez umiejętności ruchu z każdego startu gracza. Suwak ustawia dni. Pola są barwione według gracza, linie oznaczają każdy dzień, a animowane trasy ze strzałkami prowadzą do każdego miejsca, rysowane tylko dla gracza, który dociera pierwszy (opcja pokazuje wszystkich); plakietki pokazują rodzaj i dzień (przy oddaleniu kropki). Spotkania są wyłączone, dopóki ich nie włączysz. **Wartości ruchu** (175 punktów na dzień, +40 % poza rodzimym terenem, +80 % na piasku) pochodzą ze źródeł społeczności: nie testowano w grze, można je zmienić.

## Ulubione {#favorites}

Przycisk **Ulubione** otwiera panel z obiektami i kategoriami (Kopalnie, Wzgórza, ...) w trzech kolumnach. Kliknij prawym przyciskiem obiekt na mapie, w przeglądarce obiektów lub w bazie danych gry i wybierz **Dodaj do ulubionych**; **Dodaj kategorię** dodaje całą kategorię. Kliknięcie wpisu stawia go: kategoria stawia losowe obiekty pasujące do terenu każdego pola. **Zapisz** i **Wczytaj** przechowują listy w plikach. Baza danych gry i przeglądarka obiektów oznaczają ulubione i mogą pokazać tylko je. Możesz mieć kilka list i przełączać je w menu rozwijanym. Nie testowano w grze.

## Ustawienia siatki {#settings}

Koło zębate obok przycisków zoomu ustawia tekstury, jakość, linie i numery siatki, cieniowanie i więcej. Najedź na ustawienie, aby zobaczyć krótki opis. Pierwsza karta, **Ustawienia wstępne**, ustawia naraz najbardziej obciążające opcje rysowania (**Niska**, **Średnia**, **Wysoka**, **Ultra**); dla bardzo dużych map wybierz **Niska**.

## Wypełnij obszar {#fill}

Przy obszarze zaznaczenia **Wypełnij obszar** wypełnia go jak „Dokończ mapę”: dopasowuje się do gęstości otoczenia i kontynuuje lasy, góry, drogi i rzeki od brzegu. Jeden krok cofania. T powtarza ostatnią akcję **Zaznacz** (wypełnij, kopiuj lub obróć) na bieżącym zaznaczeniu.

## Upiększ {#beautify}

Przy zaznaczeniu **Upiększ** (obok **Wypełnij obszar**) poprawia obszar według reguł generatora losowych map. Nie dodaje skarbów, strażników, jezior ani nowych dróg. Jeden krok cofania; T go powtarza. Narzędzie **Upiększ** na pasku narzędzi robi to samo z tym, co zamalujesz pędzlem, prostokątem lub wiaderkiem.

- Drogi malowane dwa razy (pasy, drabinki, siatki) stają się jedną linią.
- Krajobraz, zwierzęta, brzegi rzek, trzcina, mosty i drzewa przy kopalniach oraz skały i drzewa u podnóża gór.
- Pojedyncze kolce, suche plamy w jeziorach i zasypane przedmioty zostają naprawione.
- **Wygładź grunt** przemalowuje też gołą ziemię: miękkie przejścia biomów, małe plamy, plaże.

Nieprzetestowane w grze. Na dużych mapach może to potrwać minutę.

## Skaluj spotkania {#scale}

**Skaluj spotkania** podnosi lub obniża siłę wielu strażników naraz o procent. Działa na zaznaczone spotkania albo na wszystkie. **Poziom trudności** zawęża wybór; podgląd pokazuje łączną wartość przed i po.

## Biblioteka {#library}

**Biblioteka** przechowuje kopie pod nazwą: skopiuj przez **Zaznacz**, wpisz nazwę pod **Zapisz bieżącą kopię**, zapisz. Przeszukaj listę i wklej jedną, także w innej mapie. **Otwórz** pokazuje je jako obrazy w zoomie 100%, z filtrami (**Tylko obiekty**...), sortowaniem, zmianą nazwy i **Wklej na mapie**. **Eksportuj wszystko** i **Importuj** udostępniają plik. Obiekty nieznane wczytanym danym gry są pomijane.

## Ustawienia mapy {#map-settings}

**Ustawienia mapy** w pasku narzędzi otwiera okno z tytułem, opisem i przełącznikami mapy, jak **Zasady turniejowe**, **Zakaz najmowania bohaterów**, **Wyłącz efekt tygodnia** i **Własne SI**. Najedź na przełącznik, by zobaczyć, co robi.

## Połączenia portali {#portal-links}

**Połączenia portali** w ustawieniach siatki rysują linię między dwoma portalami każdej pary: ciągłą dla dwukierunkowych, kropkowaną ze strzałkami (od aktywnego do nieaktywnego portalu) dla jednokierunkowych. Linie mają tę samą grubość przy każdym powiększeniu.
