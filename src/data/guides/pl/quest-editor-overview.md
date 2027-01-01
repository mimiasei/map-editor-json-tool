---
title: Przegląd edytora zadań
category: quests
order: 1
---

## Widok zadań {#view}

Kliknij **Zadania** (lub naciśnij Q). Pasek boczny wypisuje twoje zadania, podzadania, wyzwalacze, liczniki i przerwania. Edytor pokazuje wybrany element. **Pokaż/ukryj pasek boczny**, **Pokaż/ukryj edytor** i **Pokaż/ukryj podgląd JSON** pokazują lub chowają panele.

## Zacznij od czegoś {#start}

**Dodaj z szablonu** otwiera małą galerię:

- **Szablon**: gotowy wzór zadania.
- **Szablony skryptów**: skrypty dla klasycznych obiektów H3, których brakuje w Olden Era.
- **Historia**: gotowa lub własna historia z zadaniami, dialogami i wyborami.
- **Nowy z szablonu**: **Wiadomość** lub **Rozmowa**, tworzona za jednym razem (zobacz [Dialogi i akcje](guide:dialogs-and-actions)).

## Win conditions {#win}

Mapy z jednym graczem nie da się wygrać wbudowanymi warunkami zwycięstwa (sprawdzone w grze). Działa tylko zadanie kończące się akcją **Player Victory**. **Szablony skryptów** mają sekcję **Win conditions**, która tworzy takie zadanie za ciebie:

- **Win: hold a city**: utrzymaj wybrane miasto przez N dni; utrata miasta zeruje licznik.
- **Win: capture objects**, **Win: visit an object**, **Win: defeat squads**, **Win: defeat all squads on map**, **Win: survive a number of days**, **Win: gather resources**.

W grze sprawdzono tylko „hold a city”. Zapis mapy bez możliwości wygranej otwiera **Sprawdź mapę**.

## Sprawdź i opublikuj {#check}

**Sprawdź mapę** sprawdza twoje zadania. **Przegląd zadań** pokazuje, jak się łączą, na dwóch kartach: **Oś czasu zdarzeń** i **Diagram przebiegu zadań**. **Opublikuj** przenosi wszystko do gry (zobacz [Zapis i publikacja](guide:save-and-publish)).

## Poradniki o zadaniach {#guides}

1. [Jak działają zadania](guide:how-quests-work)
2. [Tworzenie pierwszego zadania](guide:first-quest)
3. [Wyzwalacze i warunki](guide:triggers-and-conditions)
4. [Liczniki i śledzenie](guide:counters-and-tracking)
5. [Przerwania](guide:interruptions)
6. [Wyzwalacze interakcji i strefy wyzwalaczy](guide:interaction-triggers-and-zones)
7. [Integracja dialogów](guide:dialog-integration)
8. [Zdarzenia czasowe](guide:timed-event)
9. [Kreator opowieści](guide:story-builder)
10. [Testowanie mapy](guide:testing-your-map)
11. [Pułapki i obejścia](guide:gotchas-and-workarounds)

## Dialogi i własne dane {#more}

- [Dialogi i akcje](guide:dialogs-and-actions)
- [Własne dane gry](guide:custom-game-data)

## Statystyki {#stats}

**Sprawdź mapę** → **Statystyki** otwierają **Statystyki mapy**: liczby zadań, wyzwalaczy, akcji, warunków, liczników i przerwań, ocenę złożoności każdego zadania (podzadania ×0,5 + wyzwalacze + akcje + warunki ×0,5) i dane o mapie. Kliknij zadanie, by do niego przejść.
