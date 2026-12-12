// ============================================================================
// KONFIGURACJA TURNIEJU O GRACH
// Możesz edytować ten plik ręcznie LUB wygodnie przez przycisk "⚙️ Edytor" na stronie!
// ============================================================================

window.DEFAULT_TOURNAMENT_DATA = {
  meta: {
    title: "TURNIEJ WIEDZY",
    subtitle: "Wielki Pojedynek Drużyn",
    answerTimerSeconds: 30,
    answerTimerAutoStart: true,
    answerTimerAutoFail: true,
    host: {
      name: "Gospodarz",
      icon: "🎙️",
      avatar: ""
    },
    rules: [
      "Za udzielenie niepoprawnej odpowiedzi przyznawane są ujemne pkt o wartości możliwej do uzyskania liczby pkt.",
      "Każdy tryb gry ma własne Koła Ratunkowe (Umiejętności) — dopasowane do rozgrywki!",
      "Możliwość odebrania pola przeciwnika na planszy Bingo pytaniem OD PROWADZĄCEGO (HIGH RISK => HIGH REWARD)."
    ]
  },

  teams: [
    {
      id: "team1",
      name: "Team 1",
      icon: "⚡",
      image: "",
      color: "#00e5ff",
      score: 0,
      players: [
        { name: "Gracz 1", role: "Kapitan", avatar: "" },
        { name: "Gracz 2", role: "Zawodnik", avatar: "" }
      ],
      lifelinesByMode: {
        bingo: [
          { id: "t1_b1", name: "Podpowiedź 50/50", icon: "💡", desc: "Automatycznie wykreśla połowę błędnych opcji (działa też dla >4 odpowiedzi)!", used: false, isHint: true, timing: "during" },
          { id: "t1_b2", name: "Punkty x2", icon: "⚡", desc: "Automatycznie podwaja punkty w najbliższej odpowiedzi!", used: false, isDouble: true, timing: "before" },
          { id: "t1_b3", name: "Zmiana Pytania", icon: "🔄", desc: "Automatycznie losuje inne wolne pole Bingo za te same punkty!", used: false, isSwapQuestion: true, timing: "during" }
        ],
        clues: [
          { id: "t1_c1", name: "Punkty x2", icon: "⚡", desc: "Automatycznie podwaja punkty za zgadnięcie hasła!", used: false, isDouble: true, timing: "before" },
          { id: "t1_c2", name: "Ekstra Materiał", icon: "🔍", desc: "Tajnie odsłania kolejny materiał TYLKO dla tej drużyny!", used: false, isExtraClue: true, timing: "during" },
          { id: "t1_c3", name: "Druga Szansa", icon: "🛡️", desc: "Automatycznie chroni przed ujemnymi punktami przy błędnym strzale!", used: false, isShield: true, timing: "before" }
        ],
        auction: [
          { id: "t1_a1", name: "Punkty x2", icon: "⚡", desc: "Automatycznie podwaja stawkę wylicytowanego pytania!", used: false, isDouble: true, timing: "before" },
          { id: "t1_a2", name: "Bezpieczny Zakład", icon: "🛡️", desc: "Automatycznie chroni przed utratą stawki przy błędzie!", used: false, isShield: true, timing: "before" },
          { id: "t1_a3", name: "+15s Czasu", icon: "⏱️", desc: "Automatycznie dodaje 15 sekund do licznika odpowiedzi!", used: false, isExtraTime: true, timing: "during" }
        ],
        numbers: [
          { id: "t1_n1", name: "Tajny Podgląd", icon: "👁️", desc: "Wysyła trwały tajny podgląd 1 zakrytej karty TYLKO tej drużynie!", used: false, isSecretPeek: true, timing: "during" },
          { id: "t1_n2", name: "Blokada Karty", icon: "🔒", desc: "Blokuje wybraną kartę drużyny przed wymianą w trakcie targu!", used: false, isLockCard: true, timing: "before" },
          { id: "t1_n3", name: "Wymuszona Wymiana", icon: "🔄", desc: "Zamienia wybraną kartę drużyny z niezablokowaną kartą rywali!", used: false, isForceSwap: true, timing: "during" }
        ]
      }
    },
    {
      id: "team2",
      name: "Team 2",
      icon: "🔥",
      image: "",
      color: "#ff2a6d",
      score: 0,
      players: [
        { name: "Gracz 3", role: "Kapitan", avatar: "" },
        { name: "Gracz 4", role: "Zawodnik", avatar: "" }
      ],
      lifelinesByMode: {
        bingo: [
          { id: "t2_b1", name: "Podpowiedź 50/50", icon: "💡", desc: "Automatycznie wykreśla połowę błędnych opcji (działa też dla >4 odpowiedzi)!", used: false, isHint: true, timing: "during" },
          { id: "t2_b2", name: "Punkty x2", icon: "⚡", desc: "Automatycznie podwaja punkty w najbliższej odpowiedzi!", used: false, isDouble: true, timing: "before" },
          { id: "t2_b3", name: "Zmiana Pytania", icon: "🔄", desc: "Automatycznie losuje inne wolne pole Bingo za te same punkty!", used: false, isSwapQuestion: true, timing: "during" }
        ],
        clues: [
          { id: "t2_c1", name: "Punkty x2", icon: "⚡", desc: "Automatycznie podwaja punkty za zgadnięcie hasła!", used: false, isDouble: true, timing: "before" },
          { id: "t2_c2", name: "Ekstra Materiał", icon: "🔍", desc: "Tajnie odsłania kolejny materiał TYLKO dla tej drużyny!", used: false, isExtraClue: true, timing: "during" },
          { id: "t2_c3", name: "Druga Szansa", icon: "🛡️", desc: "Automatycznie chroni przed ujemnymi punktami przy błędnym strzale!", used: false, isShield: true, timing: "before" }
        ],
        auction: [
          { id: "t2_a1", name: "Punkty x2", icon: "⚡", desc: "Automatycznie podwaja stawkę wylicytowanego pytania!", used: false, isDouble: true, timing: "before" },
          { id: "t2_a2", name: "Bezpieczny Zakład", icon: "🛡️", desc: "Automatycznie chroni przed utratą stawki przy błędzie!", used: false, isShield: true, timing: "before" },
          { id: "t2_a3", name: "+15s Czasu", icon: "⏱️", desc: "Automatycznie dodaje 15 sekund do licznika odpowiedzi!", used: false, isExtraTime: true, timing: "during" }
        ],
        numbers: [
          { id: "t2_n1", name: "Tajny Podgląd", icon: "👁️", desc: "Wysyła trwały tajny podgląd 1 zakrytej karty TYLKO tej drużynie!", used: false, isSecretPeek: true, timing: "during" },
          { id: "t2_n2", name: "Blokada Karty", icon: "🔒", desc: "Blokuje wybraną kartę drużyny przed wymianą w trakcie targu!", used: false, isLockCard: true, timing: "before" },
          { id: "t2_n3", name: "Wymuszona Wymiana", icon: "🔄", desc: "Zamienia wybraną kartę drużyny z niezablokowaną kartą rywali!", used: false, isForceSwap: true, timing: "during" }
        ]
      }
    }
  ],

  // ==========================================================================
  // GRA 1 & 2: BINGO (7 kategorii x 7 progów punktowych, środek = FREE)
  // ==========================================================================
  bingo: {
    bingoLineBonus: 50,
    bonusEveryCells: 5,
    bingoCellBonus: 25,
    maxStealsPerTeam: 2,
    categories: ["Gry", "Szczęście", "Anime", "Seriale", "Filmy", "Ciekawostki", "Matematyka"],
    pointTiers: [5, 10, 15, 20, 25, 30, 35],
    // Komórki indeksowane jako "row-col" (0..6, 0..6)
    // Pole "3-3" (20 pkt, Seriale) to domyślnie FREE
    cells: {
      // --- GRY (col 0) ---
      "0-0": { question: "Jak nazywa się główny bohater serii gier Wiedźmin?", answer: "Geralt z Rivii", options: ["Geralt z Rivii", "Vesemir z Kaer Morhen", "Lambert", "Eskel"], correctOption: "A", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "1-0": { question: "W którym roku miała premierę pierwsza pełna wersja Minecrafta (1.0)?", answer: "2011 (18 listopada 2011)", options: ["2009", "2010", "2011", "2013"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "2-0": { question: "Jak nazywa się fikcyjne miasto z GTA: San Andreas wzorowane na Los Angeles?", answer: "Los Santos", options: ["Vice City", "Liberty City", "Los Santos", "San Fierro", "Las Venturas", "Carcer City"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "3-0": { question: "Które studio stworzyło serię Dark Souls oraz Elden Ring?", answer: "FromSoftware", options: ["Capcom", "FromSoftware", "Square Enix", "Bandai Namco"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "4-0": { question: "Jak nazywa się waluta używana w świecie gier Fallout?", answer: "Kapsle (Bottle Caps)", options: ["Złote Monety", "Kapsle (Bottle Caps)", "Baterie Fuzyjne", "Żetony Krypty"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "5-0": { question: "Kto skomponował słynny motyw muzyczny 'Megalovania' z gry Undertale?", answer: "Toby Fox", options: ["Koji Kondo", "Mick Gordon", "Toby Fox", "C418"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "6-0": { question: "Podaj pełną nazwę silnika graficznego Valve użytego w Half-Life 2.", answer: "Source Engine", options: ["CryEngine", "Unreal Engine 2", "Source Engine", "id Tech 4"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },

      // --- SZCZĘŚCIE (col 1) ---
      "0-1": { question: "Orzeł czy reszka? Wybierz stronę przed rzutem prowadzącego!", answer: "Zdecyduje rzut monetą!", mediaType: "none", mediaUrl: "" },
      "1-1": { question: "Wybierz liczbę od 1 do 3. Jeśli trafisz w liczbę wybraną przez Hosta — zgarniasz punkty!", answer: "Liczba wybrana przez Prowadzącego", mediaType: "none", mediaUrl: "" },
      "2-1": { question: "Kamień, Papier, Nożyce z Prowadzącym (do 1 wygranej)!", answer: "Zwycięstwo w KPN = punkty", mediaType: "none", mediaUrl: "" },
      "3-1": { question: "Darmowy rzut kością K6: 4, 5 lub 6 daje punkty, 1-3 zabiera!", answer: "Wynik rzutu K6 (4+ wygrywa)", mediaType: "none", mediaUrl: "" },
      "4-1": { question: "Zgadnij kolor następnej karty (Czerwona / Czarna) w talii Hosta.", answer: "Kolor wylosowanej karty", mediaType: "none", mediaUrl: "" },
      "5-1": { question: "Ryzyko: Możesz wziąć +10 pkt za darmo ALBO rzucić monetą o pełne 30 pkt!", answer: "Decyzja drużyny + rzut", mediaType: "none", mediaUrl: "" },
      "6-1": { question: "JACKPOT SZCZĘŚCIA: Wylosuj numer 1-4. Jedna opcja daje +35 pkt, jedna 0 pkt, dwie -35 pkt!", answer: "Zgodnie z tajnym wyborem Hosta", mediaType: "none", mediaUrl: "" },

      // --- ANIME (col 2) ---
      "0-2": { question: "Jak nazywa się główny bohater anime One Piece, marzący o zostaniu Królem Piratów?", answer: "Monkey D. Luffy", options: ["Roronoa Zoro", "Monkey D. Luffy", "Portgas D. Ace", "Shanks"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "1-2": { question: "Jak nazywa się notes zabijający ludzi po wpisaniu ich imienia i nazwiska?", answer: "Death Note", options: ["Dark Book", "Soul Ledger", "Death Note", "Shinigami Diary"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "2-2": { question: "Jak brzmi nazwa techniki Naruto tworzącej jego klony cienia?", answer: "Kage Bunshin no Jutsu", options: ["Rasengan", "Chidori", "Kage Bunshin no Jutsu", "Amaterasu"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "3-2": { question: "Jak nazywa się Stand Jotaro Kujo z JoJo's Bizarre Adventure?", answer: "Star Platinum", options: ["The World", "Crazy Diamond", "Gold Experience", "Star Platinum"], correctOption: "D", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "4-2": { question: "Kto jest autorem mangi Berserk?", answer: "Kentaro Miura", options: ["Eiichiro Oda", "Kentaro Miura", "Akira Toriyama", "Hajime Isayama"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "5-2": { question: "Jak nazywa się elitarna jednostka zwiadowcza w Attack on Titan?", answer: "Korpus Zwiadowczy (Survey Corps / Chōsa Heidan)", options: ["Żandarmeria", "Garnizon", "Korpus Zwiadowczy (Survey Corps)", "Batalion Tytanów"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "6-2": { question: "W jakim mieście toczy się akcja anime Steins;Gate?", answer: "Akihabara (Tokio)", options: ["Kioto", "Osaka", "Akihabara (Tokio)", "Sapporo"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },

      // --- SERIALE (col 3) ---
      "0-3": { question: "Jak nazywa się nauczyciel chemii z serialu Breaking Bad?", answer: "Walter White (Heisenberg)", options: ["Jesse Pinkman", "Walter White (Heisenberg)", "Hank Schrader", "Gus Fring"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "1-3": { question: "Jak nazywa się równoległy, mroczny wymiar w serialu Stranger Things?", answer: "Upside Down (Druga Strona)", options: ["Shadow Realm", "Upside Down (Druga Strona)", "Dark Zone", "The Void"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "2-3": { question: "Jak brzmi motto rodu Starków z Gry o Tron?", answer: "Nadchodzi zima (Winter is Coming)", options: ["Ogień i Krew", "Słysz mój ryk", "Nadchodzi zima (Winter is Coming)", "My nie siejemy"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "3-3": { isFree: true, question: "POLE FREE — Darmowe pole dla drużyny lub szybkie wyzwanie od Hosta!", answer: "FREE!", mediaType: "none", mediaUrl: "" },
      "4-3": { question: "Jak nazywa się firma papiernicza, w której pracują bohaterowie The Office (US)?", answer: "Dunder Mifflin", options: ["Dunder Mifflin", "Vance Refrigeration", "Sabre Corp", "Wernham Hogg"], correctOption: "A", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "5-3": { question: "Jakie imię nosi prawnik Jimmy McGill po zmianie tożsamości?", answer: "Saul Goodman", options: ["Mike Ehrmantraut", "Howard Hamlin", "Saul Goodman", "Chuck McGill"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "6-3": { question: "W którym mieście toczy się główna akcja serialu Arcane?", answer: "Piltover i Zaun", options: ["Demacia i Noxus", "Piltover i Zaun", "Ionia", "Bilgewater"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },

      // --- FILMY (col 4) ---
      "0-4": { question: "Którego ze zmysłów całkowicie pozbawione są potwory polujące na ludzi w filmie 'Ciche miejsce'?", answer: "Wzroku", options: ["Słuchu", "Węchu", "Wzroku", "Dotyku"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "1-4": { question: "Jak nazywa się reżyser filmów Incepcja, Interstellar oraz Oppenheimer?", answer: "Christopher Nolan", options: ["Denis Villeneuve", "Christopher Nolan", "Quentin Tarantino", "Ridley Scott"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "2-4": { question: "Jakiego koloru pigułkę wybiera Neo w filmie Matrix?", answer: "Czerwoną", options: ["Niebieską", "Zieloną", "Czerwoną", "Żółtą"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "3-4": { question: "Ile Kamieni Nieskończoności musiał zebrać Thanos w MCU?", answer: "6", options: ["4", "5", "6", "7"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "4-4": { question: "Jak nazywa się statek kosmiczny Hana Solo w Gwiezdnych Wojnach?", answer: "Sokół Millennium (Millennium Falcon)", options: ["X-Wing", "Sokół Millennium", "Slave I", "Enterprise"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "5-4": { question: "Który film jako pierwszy w historii zdobył Oscara za Najlepszy Film będąc produkcją nieanglojęzyczną?", answer: "Parasite (2019)", options: ["Roma", "Oldboy", "Parasite (2019)", "Spirited Away"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "6-4": { question: "Jak nazywa się fikcyjny materiał, z którego wykonana jest tarcza Kapitana Ameryki?", answer: "Vibranium", options: ["Adamantium", "Vibranium", "Mithril", "Beskar"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },

      // --- CIEKAWOSTKI (col 5 - pytania użytkownika z prezentacji!) ---
      "0-5": { question: "Jakie zwierzę widnieje w oficjalnym logo przeglądarki internetowej Firefox?", answer: "Panda mała / czerwona – choć powszechnie mówi się na nie ognisty lis", options: ["Lis rudy", "Panda mała (czerwona)", "Wilk polarny", "Szop pracz"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "1-5": { question: "Dlaczego po zjedzeniu ostro przyprawionego jedzenia (np. papryczki chili) picie zimnej wody nie pomaga?", answer: "Kapsaicyna nie rozpuszcza się w wodzie (tylko rozprowadza ją po ustach), za to rozpuszcza się w tłuszczach i kazeinie w mleku", options: ["Woda podnosi temperaturę chili", "Kapsaicyna nie rozpuszcza się w wodzie, tylko w tłuszczach", "Chili reaguje chemicznie z tlenem", "Zimna woda zamyka kubki smakowe"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "2-5": { question: "Jaki naturalny, słodki produkt spożywczy nigdy się nie psuje, a jego jadalne zapasy sprzed 3000 lat archeolodzy odnaleźli w grobowcach egipskich faraonów?", answer: "Miód", options: ["Syrop klonowy", "Cukier trzcinowy", "Miód", "Daktyle"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "3-5": { question: "Ile serc ma ośmiornica?", answer: "3 serca", options: ["1 serce", "2 serca", "3 serca", "4 serca"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "4-5": { question: "Jaki gaz powstający podczas wyładowań atmosferycznych odpowiada za charakterystyczny zapach powietrza po burzy z piorunami?", answer: "Ozon", options: ["Azot", "Metan", "Ozon", "Argon"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "5-5": { question: "Która planeta w Układzie Słonecznym jako jedyna obraca się wokół własnej osi w przeciwną stronę niż Ziemia, przez co Słońce wschodzi tam na zachodzie?", answer: "Wenus", options: ["Mars", "Wenus", "Merkury", "Saturn"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "6-5": { question: "Jakiego koloru jest krew ośmiornicy?", answer: "Niebieskiego", options: ["Czerwonego", "Zielonego", "Niebieskiego", "Przezroczystego"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },

      // --- MATEMATYKA (col 6) ---
      "0-6": { question: "Ile wynosi 12 × 12?", answer: "144", options: ["124", "132", "144", "156"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "1-6": { question: "Ile stopni wynosi suma kątów wewnętrznych w każdym trójkącie?", answer: "180°", options: ["90°", "180°", "270°", "360°"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "2-6": { question: "Jaka jest jedyna parzysta liczba pierwsza?", answer: "2", options: ["0", "2", "4", "6"], correctOption: "B", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "3-6": { question: "Ile wynosi pierwiastek kwadratowy z 625?", answer: "25", options: ["15", "20", "25", "35"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "4-6": { question: "Ile wynosi 2 do potęgi 10 (2^10)?", answer: "1024", options: ["512", "1000", "1024", "2048"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "5-6": { question: "Ile wynosi 5! (silnia z pięciu)?", answer: "120 (5×4×3×2×1)", options: ["60", "100", "120", "240"], correctOption: "C", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" },
      "6-6": { question: "Podaj 5 pierwszych cyfr po przecinku liczby Pi (3,...).", answer: "14159 (3,14159)", options: ["14159", "14195", "14519", "14152"], correctOption: "A", hideOptionsUntilHint: false, mediaType: "none", mediaUrl: "" }
    }
  },

  // ==========================================================================
  // GRA 3: 4 MATERIAŁY / PODPOWIEDZI (odkrywane pojedynczo, reszta zasłonięta)
  // Obsługuje: text, image, video, audio, youtube
  // ==========================================================================
  fourClues: {
    // Punkty w zależności od tego, ile podpowiedzi odkryto (1, 2, 3 lub 4)
    pointsByRevealed: [40, 30, 20, 10],
    rounds: [
      {
        id: "fc1",
        title: "Runda 1 — Zgadnij Grę",
        answer: "Counter-Strike (CS:GO / CS2)",
        clues: [
          { label: "Podpowiedź #1", type: "text", content: "Ta gra zaczynała w 1999 roku jako modyfikacja do Half-Life.", mediaUrl: "" },
          { label: "Podpowiedź #2", type: "text", content: "Jedna z najbardziej ikonicznych map ma skrót 'de_dust2'.", mediaUrl: "" },
          { label: "Podpowiedź #3", type: "text", content: "Kultowa komenda radiowa: 'Bomb has been planted!'", mediaUrl: "" },
          { label: "Podpowiedź #4", type: "text", content: "Terroryści vs Antyterroryści, AWP, AK-47 i skrzynki ze skinami.", mediaUrl: "" }
        ]
      },
      {
        id: "fc2",
        title: "Runda 2 — Zgadnij Serię (Własne Materiały)",
        answer: "League of Legends",
        clues: [
          { label: "Podpowiedź #1", type: "text", content: "W Edytorze możesz tutaj wrzucić plik audio (.mp3), wideo (.mp4), obrazek lub link z YouTube!", mediaUrl: "" },
          { label: "Podpowiedź #2", type: "text", content: "Wydana w 2009 roku przez Riot Games.", mediaType: "text", mediaUrl: "" },
          { label: "Podpowiedź #3", type: "text", content: "Główna mapa to Summoner's Rift z trzema alejami i dżunglą.", mediaUrl: "" },
          { label: "Podpowiedź #4", type: "text", content: "Faker jest absolutną legendą tej gry e-sportowej.", mediaUrl: "" }
        ]
      },
      {
        id: "fc3",
        title: "Runda 3 — Zgadnij Anime",
        answer: "JoJo's Bizarre Adventure",
        clues: [
          { label: "Podpowiedź #1", type: "text", content: "Każda część ma innego protagonistę z tej samej linii krwi.", mediaUrl: "" },
          { label: "Podpowiedź #2", type: "text", content: "Muzyczne nawiązania w nazwach niemal wszystkich mocy i postaci.", mediaUrl: "" },
          { label: "Podpowiedź #3", type: "text", content: "Słynny mem: 'To Be Continued...' przy piosence Roundabout.", mediaUrl: "" },
          { label: "Podpowiedź #4", type: "text", content: "'ZA WARUDO!', 'ORA ORA ORA!' oraz 'MUDA MUDA MUDA!'", mediaUrl: "" }
        ]
      }
    ]
  },

  // ==========================================================================
  // GRA 5: LICYTACJA (Kategorie bezpośrednio z prezentacji użytkownika!)
  // ==========================================================================
  auction: {
    minBid: 5,
    timerSeconds: 10,
    allowNegativeCredit: true,
    baseCreditIfZero: 50,
    categories: [
      { id: "a1", name: "CS:GO", icon: "🔫", question: "Ile dokładnie sekund trwa odliczanie od podłożenia bomby C4 do wybuchu w trybie turniejowym?", answer: "40 sekund" },
      { id: "a2", name: "League OF Legends", icon: "⚔️", question: "Jak nazywa się największy potwór epicki pojawiający się w górnej części rzeki (od 20 minuty)?", answer: "Baron Nashor" },
      { id: "a3", name: "Sprzęt Komputerowy", icon: "🖥️", question: "Co oznacza skrót GPU w kontekście podzespołów komputera?", answer: "Graphics Processing Unit (Jednostka przetwarzania grafiki)" },
      { id: "a4", name: "???", icon: "❓", question: "KATEGORIA TAJEMNICZA: Ile sekund ma jedna doba (24 godziny)?", answer: "86 400 sekund" },
      { id: "a5", name: "Historia", icon: "🏛️", question: "W którym roku odbyła się bitwa pod Grunwaldem?", answer: "1410" },
      { id: "a6", name: "E-SPORT", icon: "🏆", question: "W jakim polskim mieście od lat odbywa się kultowy turniej IEM?", answer: "Katowice" },
      { id: "a7", name: "Muzyka", icon: "🎵", question: "Ile strun ma klasyczna gitara akustyczna?", answer: "6 strun" },
      { id: "a8", name: "Fizyka", icon: "⚛️", question: "Jaka jest przybliżona prędkość światła w próżni (w km/s)?", answer: "ok. 300 000 km/s (299 792 km/s)" },
      { id: "a9", name: "Zagadki", icon: "🧩", question: "Co staje się coraz bardziej mokre, im bardziej suszy?", answer: "Ręcznik" },
      { id: "a10", name: "Gmod", icon: "🔧", question: "Jak nazywa się kultowy niebieski pistolet służący do podnoszenia i zamrażania obiektów w Garry's Mod?", answer: "Physics Gun (Physgun)" },
      { id: "a11", name: "JOJO", icon: "⭐", question: "Jak nazywa się główny antagonista z części 1 (Phantom Blood) oraz 3 (Stardust Crusaders)?", answer: "Dio Brando (DIO)" },
      { id: "a12", name: "IMPOSTOR", icon: "ඞ", question: "Jak nazywa się pierwsza, najbardziej znana mapa w grze Among Us?", answer: "The Skeld" },
      { id: "a13", name: "ONE PIECE", icon: "🏴‍☠️", question: "Jak nazywa się pierwszy statek załogi Słomkowego Kapelusza?", answer: "Going Merry" },
      { id: "a14", name: "JEDZENIE", icon: "🍕", question: "Z jakiego kraju pochodzi oryginalnie sushi?", answer: "Z Japonii (historyczne korzenie w Azji Płd.-Wsch., ale współczesne sushi z Japonii)" },
      { id: "a15", name: "Mruczek", icon: "🐱", question: "Pytanie specjalne od Prowadzącego z kategorii Mruczek! (Edytuj w ⚙️ Edytorze)", answer: "Odpowiedź ustalona przez Hosta" },
      { id: "a16", name: "Zwierzęta", icon: "🦁", question: "Jakie jest najszybsze zwierzę lądowe na świecie?", answer: "Gepard" },
      { id: "a17", name: "Strategie", icon: "♟️", question: "Która figura szachowa jako jedyna może przeskakiwać inne figury?", answer: "Skoczek (Koń)" },
      { id: "a18", name: "Życie", icon: "🌍", question: "Ile kości ma przeciętny dorosły człowiek?", answer: "206 kości" }
    ]
  },

  // ==========================================================================
  // GRA 6: NUMERKI (Inspiracja Skyen — tajne pola z punktami i efektami!)
  // ==========================================================================
  numbersGame: {
    title: "NUMERKI — WIELKI FINAŁ",
    subtitle: "Wybierz numer na planszy i sprawdź co kryje się pod spodem!",
    picksPerTeam: 4,
    autoApplyScore: true,
    tiles: [
      { id: 1, type: "points", value: 10, label: "+10 PKT", desc: "Bezpieczne punkty!", icon: "⭐" },
      { id: 2, type: "points", value: 25, label: "+25 PKT", desc: "Solidny zastrzyk punktów!", icon: "💰" },
      { id: 3, type: "trap", value: -15, label: "-15 PKT", desc: "Pułapka! Tracisz punkty.", icon: "💣" },
      { id: 4, type: "points", value: 50, label: "+50 PKT", desc: "Złota skrzynka!", icon: "💎" },
      { id: 5, type: "steal", value: 20, label: "KRADZIEŻ 20", desc: "Zabierasz 20 pkt rywalom i dodajesz sobie!", icon: "🦝" },
      { id: 6, type: "points", value: 15, label: "+15 PKT", desc: "Drobny bonus.", icon: "⭐" },
      { id: 7, type: "trap", value: -25, label: "-25 PKT", desc: "Auć! Bolesna mina.", icon: "💥" },
      { id: 8, type: "points", value: 30, label: "+30 PKT", desc: "Ładny strzał!", icon: "💰" },
      { id: 9, type: "empty", value: 0, label: "PUSTO (0)", desc: "Nic tu nie ma... przynajmniej nic nie tracisz!", icon: "💨" },
      { id: 10, type: "points", value: 20, label: "+20 PKT", desc: "Zawsze coś!", icon: "⭐" },
      { id: 11, type: "double", value: 2, label: "x2 DO WYNIKU (+50 max)", desc: "Podwaja Twoje punkty (lub +40 pkt, jeśli wynik <= 0)!", icon: "⚡" },
      { id: 12, type: "trap", value: -10, label: "-10 PKT", desc: "Lekkie potknięcie.", icon: "🍌" },
      { id: 13, type: "impostor", value: -35, label: "IMPOSTOR!", desc: "Zostałeś wyrzucony w kosmos! -35 PKT!", icon: "ඞ" },
      { id: 14, type: "points", value: 40, label: "+40 PKT", desc: "Świetny wybór!", icon: "💎" },
      { id: 15, type: "points", value: 10, label: "+10 PKT", desc: "Mały plusik.", icon: "⭐" },
      { id: 16, type: "swap", value: 0, label: "ZAMIANA PUNKTÓW!", desc: "Drużyny zamieniają się swoimi wynikami!", icon: "🔄" },
      { id: 17, type: "points", value: 20, label: "+20 PKT", desc: "Dobre trafienie.", icon: "💰" },
      { id: 18, type: "trap", value: -20, label: "-20 PKT", desc: "Czarny kot przebiegł drogę.", icon: "🐈‍⬛" },
      { id: 19, type: "steal", value: 30, label: "KRADZIEŻ 30", desc: "Wielki skok! Zabierasz rywalom 30 pkt!", icon: "🥷" },
      { id: 20, type: "points", value: 100, label: "JACKPOT +100!", desc: "GŁÓWNA NAGRODA NA PLANSZY!", icon: "👑" },
      { id: 21, type: "empty", value: 0, label: "PUSTO (0)", desc: "Tylko pajęczyny...", icon: "🕸️" },
      { id: 22, type: "points", value: 15, label: "+15 PKT", desc: "Przyjemny bonus.", icon: "⭐" },
      { id: 23, type: "gift", value: 20, label: "PREZENT +20 RYWALOM", desc: "Ups! Dajesz +20 pkt drużynie przeciwnej!", icon: "🎁" },
      { id: 24, type: "points", value: 35, label: "+35 PKT", desc: "Bardzo dobry numer!", icon: "💎" },
      { id: 25, type: "extra", value: 15, label: "+15 & EXTRA RUCH", desc: "Zgarniasz 15 pkt i wybierasz kolejny numer!", icon: "🎲" }
    ]
  }
};
