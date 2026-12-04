# Mruczek.github.io

# 🎮 TURNIEJ O GRACH — Interaktywny Panel Hosta + Tryb Sieciowy

Gotowa aplikacja HTML/CSS/JS z pełnym panelem Hosta, kamerkami, obwódkami mówienia (Voice Activity Glow), buzzerem i sugestiami Kapitanów!

---

## 🚀 Jak uruchomić?

- **Lokalnie (z pełną obsługą kamery i mikrofonu na Windows):** kliknij dwukrotnie **`START-SERWER.bat`** — otworzy stronę pod adresem `http://localhost:8766/`.
- **Przez internet ze znajomymi (100% za darmo + HTTPS pod kamerki i mikrofony):**
  1. Wejdź na **[Netlify Drop](https://app.netlify.com/drop)** (albo wrzuć folder na GitHub Pages).
  2. Przeciągnij cały folder `turniej-o-grach` — po 10 sekundach dostajesz darmowy link `https://...`.
  3. Otwórz ten link jako Gospodarz, kliknij **`🌐 Online` → `🚀 Otwórz Pokój Online`**, skopiuj **Link zaproszenia** i wyślij graczom!
  4. Gracze klikają link, wybierają Drużynę, swój Slot (Avatar/Kamerka) oraz czy są **👑 Kapitanem**, włączają kamerkę/mikrofon i grają na żywo!

---

## 🌐 Tryb Sieciowy — Role i Uprawnienia

- **👑 Gospodarz (Host):**
  - Widoczny przez cały czas na **środku górnego paska** (Avatar lub żywa kamerka + obwódka mówienia `📷` / `🎙️`).
  - Pełny dostęp do wszystkich narzędzi (`⚙️ Edytor`, `🛠️ Tools`, `🏆 Finał`, punktacja, odpowiedzi, blur, licytacja, reset/blokada buzzera).
  - Ukryte odpowiedzi **nigdy nie są wysyłane do graczy**, dopóki Host sam ich nie odsłoni!
- **🎖️ Kapitan (Gracz z rolą Kapitana):**
  - Widzi zsynchronizowaną planszę bez narzędzi Hosta i bez odpowiedzi.
  - Może **sugerować wybory** (kliknięcie pola w Bingo, kategorii/stawki w Licytacji, numerka w Numerkach lub koła ratunkowego podświetla propozycję złotą ramką `👑` na ekranie Hosta!).
  - Ma dostęp do **Buzzera (`🔔 ZGŁASZAM SIĘ!` / `Spacja`)**, kamerki oraz mikrofonu (obwódka mówienia).
- **🎮 Zawodnik (Gracz):**
  - Widzi zsynchronizowaną grę, kamerki i obwódki mówienia.
  - Może włączyć własną **kamerkę** i **mikrofon** (domyślnie dźwięk z przeglądarki jest wyciszony pod Discorda, żeby nie było echa — działa sama świetlna obwódka mówienia!).
  - Ma guzik **🔔 ZGŁASZAM SIĘ! (`Spacja`)** — w grze **4 Materiały** system dokładnie mierzy, **kto kliknął pierwszy** i wyświetla kolejkę z dokładnością do setnych sekundy!

## ⌨️ Skróty klawiszowe
- **Host:** `1`–`5` zmiana gry, `T` otwórz/zamknij `🛠️ Tools`, `Esc` zamknij okno
- **Gracz:** `Spacja` = **🔔 ZGŁASZAM SIĘ! (Buzzer)**
