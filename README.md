# Ewidencja Pracy

Program desktopowy (Windows) do ewidencji czasu pracy i rozliczania kosztów pracowników
budowlanych w euro. Odwzorowuje i zastępuje dotychczasowy arkusz Excel, dodając bazę
pracowników, raporty (dzień / tydzień / miesiąc), koszty per miejsce pracy oraz eksport do
Excela i PDF.

Wszystkie dane są zapisywane **lokalnie** na komputerze użytkownika (plik SQLite), bez chmury,
bez logowania i bez połączenia z internetem.

## Dla użytkownika (klient)

1. Uruchom instalator `Ewidencja Pracy-Setup-1.0.0.exe`.
2. Przejdź przez instalację (możesz wybrać folder, tworzone są skróty na pulpicie i w menu Start).
3. Uruchom program z ikony **Ewidencja Pracy**.

Dane przechowywane są w pliku:
`%APPDATA%\ewidencja-pracy\ewidencja.sqlite` — ten plik warto okresowo kopiować (backup).

### Funkcje

- **Pulpit** – podsumowanie bieżącego miesiąca i koszty z ostatnich 6 miesięcy.
- **Ewidencja** – widok miesięczny (jak w Excelu): data, od–do, przerwa, godziny, stawka,
  kwota brutto, kierowca, zaliczka, miejsce pracy. Godziny i brutto liczone automatycznie.
- **Pracownicy** – dodawanie/edycja: imię, nazwisko, stawka €/h, status kierowcy.
- **Raporty** – filtry (okres, pracownik, miejsce), wykres kosztów, koszty per pracownik i per
  miejsce pracy, eksport do **Excel** i **PDF**.
- **Ustawienia** – opcjonalny dodatek kwotowy za dzień jako kierowca (domyślnie wyłączony,
  gotowy do włączenia w przyszłości).

## Dla dewelopera

Wymagania: Node.js (18+).

```bash
npm install        # instalacja zależności
npm run dev        # uruchomienie w trybie deweloperskim
npm run build      # zbudowanie paczek (main + preload + renderer)
npm run typecheck  # sprawdzenie typów
npm run dist       # zbudowanie instalatora Windows (release/)
```

### Uwaga o budowaniu instalatora na Windows

Przy pierwszej próbie `npm run dist` electron-builder pobiera pakiet `winCodeSign`, którego
rozpakowanie wymaga uprawnień do tworzenia dowiązań symbolicznych (dot. wyłącznie plików macOS).
Bez trybu deweloperskiego Windows kończy się to błędem. Obejście (uruchom raz):

```bash
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\extract-wincodesign.ps1
```

Skrypt pobiera i rozpakowuje `winCodeSign` do cache electron-buildera (ignorując 2 nieistotne
dowiązania macOS). Następnie `npm run dist` (lub `npx electron-builder --win`) zadziała.

## Stos technologiczny

- **Electron** + **electron-vite** – aplikacja desktopowa, instalator NSIS.
- **React + TypeScript + Tailwind CSS** – interfejs (polski).
- **SQLite** (przez `sql.js` / WASM) – lokalna baza danych bez natywnej kompilacji.
- **ExcelJS** – eksport do `.xlsx`; **Chromium `printToPDF`** – eksport do PDF.
- **Recharts** – wykresy.
