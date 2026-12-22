---
title: Zapis i publikacja
category: check
order: 2
---

## Zapis {#save}

Ctrl+S zapisuje plik .map. Zadania są zapisywane w .map; plik JSON scenariusza obok to własna kopia edytora. **Zapisz jako** (Ctrl+Shift+S) tworzy nowy plik.

## Publikacja {#publish}

Gra dostaje twoje dialogi, teksty i własne treści tylko przez **Opublikuj**. Osadza zadania w .map, zapisuje JSON scenariusza i kładzie ZIP w folderze StreamingAssets gry.

- Błędy blokują publikację. Ostrzeżenia nie.
- Przycisk Opublikuj pokazuje kropkę, dopóki są nieopublikowane zmiany.
- Po zapisie przypomnienie prosi o publikację.

## Nazwy muszą być unikalne {#names}

Gra wczytuje każdy ZIP obok swojego Core.zip, a powtórzone id dialogu lub token tekstu w jednym ZIP zastępuje drugi. Zaczynaj własne id od nazwy mapy.

## Po aktualizacji gry {#updates}

Aktualizacja Steam może usunąć pliki ZIP. Opublikuj ponownie, aby je przywrócić.

## Tożsamość mapy {#identity}

Gra odróżnia mapy po haszu w pliku .map. Dwa pliki z tym samym haszem ją mylą: wybór jednego może wczytać drugi, więc kopia potrzebuje własnego. **Zapisz jako** pod nową nazwą daje teraz kopii nowy hasz (jeszcze nie sprawdzone w grze). Mapa o tym samym tytule co inna z listy jest z niej ukrywana.
