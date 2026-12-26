---
title: Własne dane gry
category: quests
order: 3
---

## Gdzie są {#where}

Pasek boczny ma **Własni bohaterowie**, **Własne obiekty**, **Własne artefakty** i **Własne efekty**. Przycisk dodawania grupy tworzy nowy wpis, a kliknięcie wpisu go edytuje. Najpierw wczytaj `Core.zip` (**Baza danych gry**): edytory klonują prawdziwe dane gry.

## Klonuj lub buduj {#clone}

Każdy edytor może sklonować prawdziwy wpis (każde pole zaczyna od jego wartości) pod nowym id. Id musi być unikalne i staje się też nazwą pliku. Bohatera, artefakt lub efekt można też zbudować od zera z pustymi wartościami.

## Bohaterowie {#heroes}

Własny bohater ma frakcję, typ klasy, poziom startowy, umiejętności, czary, oddział i **Artefakty początkowe**. Artefakty daje wygenerowane zadanie w pierwszej turze. Bohaterowi z akcji tworzenia dostają je zaraz po utworzeniu.

## Widok bohatera z gry {#hero-game-view}

Edytor ma dwa widoki, przełączane w prawym górnym rogu. **Formularz** pokazuje wszystkie pola w kartach. **Widok z gry** pokazuje okno bohatera z gry: kliknij portret, jednostkę, umiejętność, artefakt lub wartość, aby ją zmienić, a księgę czarów, aby ustawić czary początkowe. Grafiki pochodzą z tego samego wyodrębnienia co **Motyw gry**; jeśli ich brak, Widok z gry zaproponuje wyodrębnienie. Pola bez miejsca w oknie (ID, identyfikatory tekstów, koszt, szybkość ataku, biom) są w widoku **Formularz**.

## Obiekty {#objects}

Własny obiekt pożycza wygląd prawdziwego **Obiekt bazowy** wraz z rozmiarem, osią i polami interakcji; bohater uruchamia go, stojąc na zielonym polu. Jego **Natywne zachowanie** pochodzi z klonowanego obiektu.

## Artefakty i efekty {#items}

Własny artefakt ma ikonę, statystyki i bonusy i może pożyczyć model na ziemi od innego artefaktu. Własny efekt jest **Dodatni (wzmocnienie)** lub **Ujemny (osłabienie)** i ma czas trwania oraz regułę ponownego nałożenia. Inne zadania mogą go wskazać przez id.

## Nazwy i publikowanie {#publish}

Nazwy i opisy wpisuje się wprost w dane, bez lokalizacji. Własne dane trafiają do zipa mapy przez **Opublikuj**. Jeszcze nie sprawdzone w grze: po publikacji sprawdź każde i w razie błędu wyślij linie z `Player.log`.
