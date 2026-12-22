---
title: Integracja dialogów
category: recipes
order: 1
---

## Przegląd

Dialogi w HoMM:OE są zdefiniowane jako osobne pliki JSON w `DB/dialogs/dialogs/`. Każdy dialog ma unikalne ID i zawiera jeden lub więcej slajdów (tekst + dane mówcy).

Akcja `Dialog` odtwarza dialog o podanym ID. Akcja `RandomDialog` odtwarza losowo jeden z kilku dialogów.

## Tworzenie dialogu

Otwórz dialog w sekcji **Dialogi** na pasku bocznym albo użyj **Edytuj dialog** w akcji Dialog. Do szybkiej wiadomości lub rozmowy z odpowiedziami użyj **Nowy z szablonu**. Zobacz [Dialogi i akcje](guide:dialogs-and-actions).

Teksty slajdów to tokeny lokalizacji; edytuj je w oknie lokalizacji.

## Użycie akcji Dialog

Dodaj akcję `Dialog` do wyzwalacza i ustaw **Klucz dialogu** na SID dialogu. Uruchamia się, gdy warunki wyzwalacza są spełnione.

> **Uwaga:** Dialog i jego tokeny trafiają do gry przez **Opublikuj**.

## Dialogi interakcji z obiektem

Częsty wzorzec to pokazanie dialogu, gdy gracz wejdzie w interakcję z obiektem na mapie:

1. Dodaj wyzwalacz w podzadaniu
2. Dodaj warunek `ObjectInteractionBefore` — ustaw SID encji na swój obiekt mapy
3. Dodaj akcję `Dialog`

Dialog uruchamia się przed domyślną interakcją z obiektem (zebranie skarbu, walka itp.).

## Dołączanie dialogów do ZIP-a mapy

Gra czyta dialogi z ZIP-a mapy, w `DB/dialogs/`. **Opublikuj** zapisuje je za ciebie; nie umieszczaj plików dialogów ręcznie.

> **Ostrzeżenie:** Jeśli podasz id dialogu, którego nie ma w ZIP-ie, gra pominie go po cichu, bez błędu. Testuj wyzwalacze dialogów w grze.
