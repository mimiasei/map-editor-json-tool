---
title: Dialogi i akcje
category: quests
order: 2
---

## Wiadomość i rozmowa {#templates}

**Nowy z szablonu** ma dwa szybkie szablony. **Wiadomość** pokazuje tekst w wybranym miesiącu, tygodniu i dniu, opcjonalnie z portretem mówcy. **Rozmowa** to dialog, w którym gracz wybiera odpowiedzi, a odpowiedzi mogą się zagnieżdżać. Oba tworzą zadanie, wyzwalacz, dialog i teksty za jednym razem.

## Edytor dialogów {#editor}

Otwórz dialog w sekcji **Dialogi** na pasku bocznym. Konspekt wymienia slajdy; **Dodaj slajd** dodaje kolejny. Każdy slajd ma tekst, mówcę, **Prowadzi do** (następny slajd lub **Zakończ dialog**) i **Podgląd**. Teksty są zapisane jako tokeny lokalizacji (zobacz [Tekst i tłumaczenia](guide:dialogs-and-actions#text)).

## Dodawanie akcji {#actions}

**Dodaj akcję** otwiera **Wybierz akcję**. Szukaj tego, co chcesz zrobić („walka”, „daj złoto”), albo wybierz z **Najczęściej używane** i kategorii. Panel szczegółów wyjaśnia wybraną akcję.

## Szablony przebiegu {#workflow}

**Szablon przebiegu…** obok **Dodaj akcję** wstawia gotowy zestaw akcji, na przykład **Zasadzka oddziału: atak po tekście**. Wybierz szablon, wypełnij pola (czerwona linia mówi, których brakuje) i kliknij **Dodaj akcje**. Szablon dodaje tylko akcje i nigdy nie pyta o tekst dialogu.

## Po tekście {#after-line}

Akcje slajdu działają przy jego otwarciu, więc atak zaczyna się, zanim gracz przeczyta tekst. Aby coś zrobić po zamknięciu, daj tekstowi slajd `next` bez tekstu, zaznacz `invokeOnlyActions` i umieść tam akcje. Szablony przebiegu robią to za ciebie. Sprawdzone w grze: atak, `GiveRes` i `OpenUI` z takiego slajdu. `closeMapActions` ostatniego slajdu z tekstem nigdy się nie wykonało.

## Open UI {#open-ui}

`OpenUI` przyjmuje jedną z pięciu wartości z oficjalnego przewodnika: `LevelUp`, `HeroUI`, `HeroWithHero`, `MagicBook`, `MagicBookBattle`. `HeroUI` otworzył w grze ekran bohatera. Nieznana wartość nic nie robi, bez błędu w `Player.log`. Nie ma ekranu nagrody; użyj dialogu i `GiveRes`.

## Oddziały z dokładną liczbą {#units}

W akcji tworzenia **Wielkość oddziału** może być **Jednostki** (dokładna liczba stworzeń) albo **Wartość siły**. **Jednostki** zapisują mały szablon oddziału w zipie mapy, więc po zmianie opublikuj ponownie. Wartość siły jest opcjonalna i domyślnie bierze wartość wybranego oddziału.

## Tekst i tłumaczenia {#text}

Teksty dialogów są w oknie lokalizacji, po jednym języku naraz. Tekst zapisany w mapie pozostaje po angielsku; tłumaczony jest tylko interfejs edytora. Zaczynaj nazwy dialogów i tokenów od nazwy mapy, żeby dwie mapy nigdy się nie nadpisały.
