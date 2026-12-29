---
title: Testowanie mapy
category: troubleshooting
order: 1
---

## Zadania nie są widoczne w edytorze map HoMM:OE

Logika zadań, liczniki i wyzwalacze są zapisane w pliku .map, ale edytor map w grze pokazuje tylko warstwę wizualną (teren, obiekty, bohaterów). Gra czyta zadania w trakcie działania.

> **Ostrzeżenie:** Aby zobaczyć działanie zadań, zagraj w mapę w grze. Nie szukaj ich w edytorze map gry.

## Przebieg testu

1. Wprowadź zmiany w tym edytorze
2. Zapisz (Ctrl+S), potem kliknij **Opublikuj**
3. Uruchom grę i wczytaj mapę
4. Przetestuj scenariusz i powtórz
5. Jeśli coś się nie wykonuje, wyślij linie z `Player.log`

## Gdzie są zapisane zadania

Zapis i **Opublikuj** wpisują zadania do samego pliku .map. Plik .json obok to własna kopia edytora; gra go nie czyta. Nie rozpakowuj ani nie edytuj mapy ręcznie. Pierwszy zapis zachowuje kopię .bak oryginału.

## Najpierw walidacja

Przed testem w grze kliknij **Sprawdź mapę** na pasku narzędzi. Walidator wychwytuje:

- Brakujące tokeny lokalizacji
- Odwołania do liczników, które nie pasują do zadeklarowanych liczników
- Odwołania SID do zadań/podzadań, które nie istnieją
- Puste wymagane parametry

Napraw wszystkie błędy przed testem w grze. Ostrzeżenia mają charakter informacyjny — gra może mimo to działać poprawnie.

## Wskazówki do szybkiej iteracji

- Użyj `CounterSet`, aby przyspieszyć stan zadania w wyzwalaczu testowym (np. ustaw `quest_stage` na 5 w turze 1, by przetestować logikę końcowej fazy gry)
- Użyj `SpawnHero`, aby umieścić konkretnego bohatera do testowania warunków, które wymagają jego istnienia
- Użyj `RevealFogOfWar` na początku mapy z dużym promieniem, aby widzieć wszystko podczas testów
