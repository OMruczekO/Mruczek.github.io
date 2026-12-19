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
      "Błędna odpowiedź kosztuje punkty: w Bingo pełną stawkę pola, a w 4 Materiałach łagodniejsze -50% (opłaca się strzelać wcześnie!).",
      "Seria poprawnych odpowiedzi daje mnożnik aż do ×1.5 (2=×1.1, 3=×1.25, 4+=×1.5), a w Bingo każda drużyna ma po 3 Kradzieże!",
      "Każdy tryb gry ma własne Koła Ratunkowe (Umiejętności) — aktywuje je wyłącznie Kapitan w swojej turze (bez cofania)!",
      "Licytacja ma osobny Portfel Żetonów (start 200 🪙) z Pożyczką Bankową, a Numerki to Wielki Finał o odwrócenie losów meczu!"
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
          { id: "t1_b3", name: "Zmiana Pytania", icon: "🔄", desc: "Podmienia pytanie w tym samym polu Bingo na zapasowe (bez zdradzania innych pól)!", used: false, isSwapQuestion: true, timing: "during" }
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
          { id: "t1_n1", name: "Tajny Podgląd", icon: "👁️", desc: "Na Stole Targowania: Kapitan sam klika zakrytą kartę i otrzymuje jej trwały tajny podgląd!", used: false, isSecretPeek: true, timing: "during" },
          { id: "t1_n2", name: "Blokada Karty", icon: "🔒", desc: "Na Stole Targowania: Kapitan sam klika swoją zakrytą kartę, aby zablokować ją przed wymianą!", used: false, isLockCard: true, timing: "before" },
          { id: "t1_n3", name: "Wymuszona Wymiana", icon: "🔄", desc: "Na Stole Targowania: Kapitan sam wybiera swoją i niezablokowaną kartę rywali do zamiany!", used: false, isForceSwap: true, timing: "during" }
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
          { id: "t2_b3", name: "Zmiana Pytania", icon: "🔄", desc: "Podmienia pytanie w tym samym polu Bingo na zapasowe (bez zdradzania innych pól)!", used: false, isSwapQuestion: true, timing: "during" }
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
          { id: "t2_n1", name: "Tajny Podgląd", icon: "👁️", desc: "Na Stole Targowania: Kapitan sam klika zakrytą kartę i otrzymuje jej trwały tajny podgląd!", used: false, isSecretPeek: true, timing: "during" },
          { id: "t2_n2", name: "Blokada Karty", icon: "🔒", desc: "Na Stole Targowania: Kapitan sam klika swoją zakrytą kartę, aby zablokować ją przed wymianą!", used: false, isLockCard: true, timing: "before" },
          { id: "t2_n3", name: "Wymuszona Wymiana", icon: "🔄", desc: "Na Stole Targowania: Kapitan sam wybiera swoją i niezablokowaną kartę rywali do zamiany!", used: false, isForceSwap: true, timing: "during" }
        ]
      }
    }
  ],

  // ==========================================================================
  // GRA 1 & 2: BINGO (7 kategorii x 7 progów punktowych, środek = FREE)
  // ==========================================================================
  bingo: {
    schemaVersion: 6,
    bingoLineBonus: 50,
    bonusEveryCells: 5,
    bingoCellBonus: 25,
    maxStealsPerTeam: 3,
    hiddenModifiersCount: 3,
    categories: ["Gry", "Szczęście", "Anime", "Filmy i Seriale", "Fizyka", "Ciekawostki", "Matematyka"],
    pointTiers: [5, 10, 15, 20, 25, 30, 35],
    // Komórki indeksowane jako "row-col" (0..6, 0..6)
    // Zbalansowany rozkład typów pytań:
    // - Proste (5-15 pkt): 14 otwartych (BEZ ABCD) + 4 Prawda/Fałsz (tfAnswer)
    // - Trudne (20-35 pkt): 13 ABCD (4-5 opcji) + 4 Kolejnościowe (orderItems) + 3 Połącz w pary (matchPairs) + 3 Strzał w cel (estimate)
    // Pole "3-3" (20 pkt, Filmy i Seriale) to domyślnie FREE
    cells: {
      // --- GRY (col 0) ---
      "0-0": { question: "Jak nazywa się główny bohater serii gier Wiedźmin?", answer: "Geralt z Rivii", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "1-0": { question: "PRAWDA czy FAŁSZ: Pierwsza publiczna wersja gry Minecraft pojawiła się przed rokiem 2010.", answer: "PRAWDA — Minecraft Classic zadebiutował w maju 2009 roku!", tfAnswer: "true", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "2-0": { question: "Jak nazywa się waluta używana w świecie gier Fallout?", answer: "Kapsle (Bottle Caps)", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "3-0": { question: "Jak nazywa się fikcyjne miasto z GTA: San Andreas wzorowane na Los Angeles?", answer: "Los Santos", options: ["Vice City", "Liberty City", "Los Santos", "San Fierro", "Las Venturas"], correctOption: "C", mediaType: "none", mediaUrl: "" },
      "4-0": {
        question: "Ułóż te kultowe gry chronologicznie — od NAJSTARSZEJ do NAJNOWSZEJ premiery!",
        answer: "1. Tetris (1984)\n2. Half-Life (1998)\n3. Minecraft (2009)\n4. Elden Ring (2022)",
        orderHint: "Od najstarszej do najnowszej premiery",
        orderItems: ["Tetris", "Half-Life", "Minecraft", "Elden Ring"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-0": {
        question: "Połącz kultową grę ze studiem, które ją stworzyło!",
        answer: "Elden Ring ⇄ FromSoftware\nWiedźmin 3 ⇄ CD Projekt Red\nHalf-Life 2 ⇄ Valve\nBaldur's Gate 3 ⇄ Larian Studios",
        matchPairs: [
          { left: "Elden Ring", right: "FromSoftware" },
          { left: "Wiedźmin 3", right: "CD Projekt Red" },
          { left: "Half-Life 2", right: "Valve" },
          { left: "Baldur's Gate 3", right: "Larian Studios" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-0": { question: "Podaj dokładną nazwę silnika graficznego Valve stworzonego na potrzeby Half-Life 2 (2004).", answer: "Source Engine", options: ["CryEngine", "Unreal Engine 2", "Source Engine", "id Tech 4", "GoldSrc"], correctOption: "C", mediaType: "none", mediaUrl: "" },

      // --- SZCZĘŚCIE (col 1 — 100% interaktywne mini-gry z automatycznym rozliczaniem!) ---
      "0-1": { question: "🪙 RZUT MONETĄ: Wybierz Orła lub Reszkę — trafienie daje +5 PKT!", answer: "Automatyczny rzut monetą", luckGame: { kind: "coin" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "1-1": { question: "🎁 3 TAJEMNICZE SKRZYNIE: Dwie kryją nagrodę (+10 PKT), a jedna pułapkę (-10 PKT). Wybierz mądrze!", answer: "Automatyczne otwarcie skrzyni", luckGame: { kind: "chests3" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "2-1": { question: "🎲 RZUT KOŚCIĄ K6: Obstaw Parzyste/Nieparzyste lub Wysokie/Niskie i zakręć kością o 15 PKT!", answer: "Automatyczny rzut kością K6", luckGame: { kind: "dice6" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "3-1": { question: "🃏 WYŻEJ CZY NIŻEJ?: Odgadnij, czy kolejna karta z talii będzie wyższa, czy niższa o 20 PKT!", answer: "Automatyczne losowanie karty", luckGame: { kind: "hilow" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "4-1": { question: "♥️♠️ KOLOR KARTY: Czerwona czy Czarna? Trafienie daje +25 PKT!", answer: "Automatyczne losowanie koloru", luckGame: { kind: "card_color" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "5-1": { question: "⚖️ PEWNIAK CZY RYZYKO?: Zgarnij bezpieczne +15 PKT od razu ALBO zagraj 50/50 o pełne +30 PKT!", answer: "Automatyczne rozliczenie decyzji", luckGame: { kind: "safe_or_risk", safePts: 15 }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "6-1": { question: "💎 4 ZŁOTE SEJFY (JACKPOT): Wybierz sejf! W środku: +35 PKT, +20 PKT, 0 PKT albo bomba -35 PKT!", answer: "Automatyczne otwarcie sejfu", luckGame: { kind: "vaults4" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },

      // --- ANIME (col 2) ---
      "0-2": { question: "Jak nazywa się główny bohater anime One Piece, marzący o zostaniu Królem Piratów?", answer: "Monkey D. Luffy", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "1-2": { question: "PRAWDA czy FAŁSZ: W anime „Death Note” bóg śmierci Ryuk ma obsesję na punkcie bananów.", answer: "FAŁSZ — Ryuk uwielbia jabłka!", tfAnswer: "false", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "2-2": { question: "Jak brzmi nazwa techniki Naruto tworzącej jego klony cienia?", answer: "Kage Bunshin no Jutsu", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "3-2": { question: "Jak nazywa się Stand Jotaro Kujo z JoJo's Bizarre Adventure?", answer: "Star Platinum", options: ["The World", "Crazy Diamond", "Gold Experience", "Star Platinum"], correctOption: "D", mediaType: "none", mediaUrl: "" },
      "4-2": {
        question: "Połącz bohatera z serią anime, z której pochodzi!",
        answer: "Monkey D. Luffy ⇄ One Piece\nLight Yagami ⇄ Death Note\nJotaro Kujo ⇄ JoJo's Bizarre Adventure\nEren Yeager ⇄ Attack on Titan",
        matchPairs: [
          { left: "Monkey D. Luffy", right: "One Piece" },
          { left: "Light Yagami", right: "Death Note" },
          { left: "Jotaro Kujo", right: "JoJo's Bizarre Adventure" },
          { left: "Eren Yeager", right: "Attack on Titan" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-2": { question: "Kto jest autorem legendarnej mangi dark fantasy 'Berserk'?", answer: "Kentaro Miura", options: ["Eiichiro Oda", "Kentaro Miura", "Akira Toriyama", "Hajime Isayama", "Takehiko Inoue"], correctOption: "B", mediaType: "none", mediaUrl: "" },
      "6-2": { question: "W jakiej dzielnicy Tokio rozgrywa się główna akcja anime Steins;Gate?", answer: "Akihabara", options: ["Shibuya", "Shinjuku", "Akihabara", "Ikebukuro", "Asakusa"], correctOption: "C", mediaType: "none", mediaUrl: "" },

      // --- FILMY I SERIALE (col 3) ---
      "0-3": { question: "Jak nazywa się nauczyciel chemii z serialu Breaking Bad?", answer: "Walter White (Heisenberg)", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "1-3": { question: "Jakiego koloru pigułkę wybiera Neo w filmie Matrix?", answer: "Czerwoną", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "2-3": { question: "Jak nazywa się równoległy, mroczny wymiar w serialu Stranger Things?", answer: "Upside Down (Druga Strona)", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "3-3": { isFree: true, question: "POLE NEUTRALNE FREE — Liczy się OBU drużynom do linii Bingo oraz bonusu za pola!", answer: "FREE!", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "4-3": {
        question: "Ułóż te filmy i seriale chronologicznie — od NAJSTARSZEJ premiery!",
        answer: "1. Matrix (1999)\n2. Breaking Bad (2008)\n3. Gra o Tron (2011)\n4. Stranger Things (2016)",
        orderHint: "Od najstarszej do najnowszej premiery",
        orderItems: ["Matrix", "Breaking Bad", "Gra o Tron", "Stranger Things"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-3": {
        question: "STRZAŁ W CEL: Ile minut trwa kinowa wersja filmu „Avengers: Koniec gry” (Endgame)?",
        answer: "181 minut (3 godz. 1 min) • margines ±15 min",
        estimate: { target: 181, tolerance: 15, unit: "min", min: 90, max: 260 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-3": { question: "Który reżyser posiada absolutny rekord liczby nominacji do Oscara za najlepszą reżyserię (12 nominacji)?", answer: "William Wyler", options: ["Steven Spielberg", "Martin Scorsese", "William Wyler", "Alfred Hitchcock", "Billy Wilder"], correctOption: "C", mediaType: "none", mediaUrl: "" },

      // --- FIZYKA (col 4) ---
      "0-4": { question: "W jakiej jednostce układu SI mierzymy siłę?", answer: "Niuton (N)", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "1-4": { question: "W jakiej temperaturze (w °C) wrze czysta woda przy normalnym ciśnieniu atmosferycznym?", answer: "100°C", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "2-4": { question: "PRAWDA czy FAŁSZ: Dźwięk rozchodzi się znacznie szybciej w wodzie niż w powietrzu.", answer: "PRAWDA — ok. 1480 m/s w wodzie wobec ok. 343 m/s w powietrzu!", tfAnswer: "true", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "3-4": { question: "Które prawo fizyki wyjaśnia siłę wyporu sprawiającą, że stalowy statek unosi się na wodzie?", answer: "Prawo Archimedesa", options: ["Prawo Pascala", "Prawo Archimedesa", "Prawo Ohma", "Prawo Bernoulliego"], correctOption: "B", mediaType: "none", mediaUrl: "" },
      "4-4": { question: "Ile dokładnie wynosi temperatura zera absolutnego (0 K) w skali Celsjusza?", answer: "-273,15°C", options: ["-196,5°C", "-235,0°C", "-273,15°C", "-312,8°C", "-459,67°C"], correctOption: "C", mediaType: "none", mediaUrl: "" },
      "5-4": {
        question: "Ułóż fale elektromagnetyczne od NAJDŁUŻSZEJ do NAJKRÓTSZEJ długości fali (rosnąca energia)!",
        answer: "1. Fale radiowe\n2. Podczerwień\n3. Światło widzialne\n4. Promieniowanie gamma",
        orderHint: "Od najdłuższej fali do najkrótszej (rosnąca energia)",
        orderItems: ["Fale radiowe", "Podczerwień", "Światło widzialne", "Promieniowanie gamma"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-4": {
        question: "STRZAŁ W CEL: Ile przybliżonych sekund potrzebuje światło, aby dotrzeć ze Słońca na Ziemię?",
        answer: "ok. 499 sekund (8 min 19 s) • margines ±60 s",
        estimate: { target: 499, tolerance: 60, unit: "s", min: 100, max: 900 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- CIEKAWOSTKI (col 5) ---
      "0-5": { question: "Jaki naturalny, słodki produkt spożywczy praktycznie nigdy się nie psuje (znajdowano go w grobowcach faraonów)?", answer: "Miód", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "1-5": { question: "PRAWDA czy FAŁSZ: Ośmiornica ma trzy serca.", answer: "PRAWDA — dwa pompują krew do skrzeli, a jedno do reszty ciała!", tfAnswer: "true", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "2-5": { question: "Jakie zwierzę widnieje w oficjalnym logo przeglądarki Firefox?", answer: "Panda mała / czerwona (nie lis rudy!)", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "3-5": { question: "Dlaczego po zjedzeniu ostrej papryczki chili picie zimnej wody nie łagodzi pieczenia?", answer: "Kapsaicyna nie rozpuszcza się w wodzie, tylko w tłuszczach i kazeinie w mleku", options: ["Woda podnosi temperaturę chili", "Kapsaicyna nie rozpuszcza się w wodzie, tylko w tłuszczach", "Chili reaguje chemicznie z tlenem", "Zimna woda zamyka kubki smakowe"], correctOption: "B", mediaType: "none", mediaUrl: "" },
      "4-5": {
        question: "Ułóż te przełomowe wynalazki chronologicznie — od NAJSTARSZEGO do NAJNOWSZEGO!",
        answer: "1. Prasa drukarska Gutenberga (~1450)\n2. Żarówka Edisona (1879)\n3. Samolot braci Wright (1903)\n4. Pierwszy iPhone (2007)",
        orderHint: "Od najstarszego do najnowszego wynalazku",
        orderItems: ["Prasa drukarska Gutenberga", "Żarówka Edisona", "Samolot braci Wright", "Pierwszy iPhone"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-5": {
        question: "STRZAŁ W CEL: Ile kości ma przeciętny dorosły człowiek?",
        answer: "206 kości • margines ±20",
        estimate: { target: 206, tolerance: 20, unit: "kości", min: 100, max: 320 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-5": { question: "Jaki związek chemiczny w krwi ośmiornicy (zamiast żelaza w hemoglobinie) nadaje jej niebieski kolor?", answer: "Hemocyjanina (zawierająca miedź)", options: ["Hemoglobina", "Hemocyjanina (miedź)", "Chlorofil", "Mioglobina", "Bilirubina"], correctOption: "B", mediaType: "none", mediaUrl: "" },

      // --- MATEMATYKA (col 6) ---
      "0-6": { question: "Ile wynosi 12 × 12?", answer: "144", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "1-6": { question: "Ile stopni wynosi suma kątów wewnętrznych w każdym trójkącie na płaszczyźnie?", answer: "180°", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "2-6": { question: "Jaka jest jedyna parzysta liczba pierwsza?", answer: "2", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "3-6": { question: "Ile wynosi 2 do potęgi 10 (2^10)?", answer: "1024", options: ["512", "1000", "1024", "2048"], correctOption: "C", mediaType: "none", mediaUrl: "" },
      "4-6": {
        question: "Połącz działanie matematyczne z jego dokładnym wynikiem!",
        answer: "√169 ⇄ 13\n2⁵ ⇄ 32\n4! ⇄ 24\n7² ⇄ 49",
        matchPairs: [
          { left: "√169", right: "13" },
          { left: "2⁵", right: "32" },
          { left: "4!", right: "24" },
          { left: "7²", right: "49" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-6": { question: "Podaj 5 pierwszych cyfr po przecinku liczby Pi (3,...).", answer: "14159 (3,14159)", options: ["14159", "14195", "14519", "14152", "14259"], correctOption: "A", mediaType: "none", mediaUrl: "" },
      "6-6": { question: "Ile wynosi wartość liczby Eulera (e) w przybliżeniu do trzech miejsc po przecinku?", answer: "2,718", options: ["2,414", "2,618", "2,718", "2,817", "3,142"], correctOption: "C", mediaType: "none", mediaUrl: "" }
    },
    // Pula 30 pytań zapasowych do podmiany W MIEJSCU przez koło „Zmiana Pytania” (bez odkrywania innych pól planszy!)
    // Każda z 6 kategorii wiedzy ma: 2 pytania proste (tier: "simple" -> 5-15 pkt: otwarte + P/F) oraz 3 trudne (tier: "hard" -> 20-35 pkt: ABCD / Kolejność / Pary / Strzał w cel).
    backupQuestions: [
      // --- GRY (colIdx: 0) ---
      { id: "bk_gry_s1", category: "Gry", colIdx: 0, tier: "simple", question: "Jak nazywa się bohater w zielonej tunice ratujący księżniczkę Zeldę w serii gier Nintendo?", answer: "Link", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_gry_s2", category: "Gry", colIdx: 0, tier: "simple", question: "PRAWDA czy FAŁSZ: Pierwsza część serii Grand Theft Auto (1997) miała widok z góry (2D), a nie zza pleców bohatera.", answer: "PRAWDA — dopiero GTA III (2001) przeniosło serię w pełne 3D!", tfAnswer: "true", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_gry_h1", category: "Gry", colIdx: 0, tier: "hard", question: "Jak nazywa się fikcyjny kontynent, na którym rozgrywa się akcja gry „The Elder Scrolls V: Skyrim”?", answer: "Tamriel", options: ["Azeroth", "Tamriel", "Hyrule", "Lordran", "Runeterra"], correctOption: "B", mediaType: "none", mediaUrl: "" },
      {
        id: "bk_gry_h2",
        category: "Gry",
        colIdx: 0,
        tier: "hard",
        question: "Ułóż te słynne konsole do gier chronologicznie — od NAJSTARSZEJ światowej premiery!",
        answer: "1. PlayStation 1 (1994)\n2. Xbox (2001)\n3. Nintendo Wii (2006)\n4. Nintendo Switch (2017)",
        orderHint: "Od najstarszej do najnowszej konsoli",
        orderItems: ["PlayStation 1", "Xbox", "Nintendo Wii", "Nintendo Switch"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_gry_h3",
        category: "Gry",
        colIdx: 0,
        tier: "hard",
        question: "Połącz kultową broń lub gadżet z serią gier, z której pochodzi!",
        answer: "Portal Gun ⇄ Portal\nHidden Blade ⇄ Assassin's Creed\nBlades of Chaos ⇄ God of War\nBuster Sword ⇄ Final Fantasy VII",
        matchPairs: [
          { left: "Portal Gun", right: "Portal" },
          { left: "Hidden Blade", right: "Assassin's Creed" },
          { left: "Blades of Chaos", right: "God of War" },
          { left: "Buster Sword", right: "Final Fantasy VII" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- ANIME (colIdx: 2) ---
      { id: "bk_ani_s1", category: "Anime", colIdx: 2, tier: "simple", question: "Jakiego typu Pokémonem jest Pikachu — najsłynniejszy towarzysz Asha Ketchuma?", answer: "Elektrycznym (Electric)", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_ani_s2", category: "Anime", colIdx: 2, tier: "simple", question: "PRAWDA czy FAŁSZ: Film animowany „Spirited Away: W krainie bogów” studia Ghibli zdobył statuetkę Oscara za najlepszy pełnometrażowy film animowany.", answer: "PRAWDA — zdobył Oscara w 2003 roku!", tfAnswer: "true", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_ani_h1", category: "Anime", colIdx: 2, tier: "hard", question: "Jak nazywa się podstawowa zasada alchemii w anime „Fullmetal Alchemist”, według której aby coś zyskać, trzeba oddać coś o równej wartości?", answer: "Równoważna wymiana (Equivalent Exchange)", options: ["Prawo rezonansu", "Równoważna wymiana", "Zasada karmy", "Pakt krwi", "Harmonia żywiołów"], correctOption: "B", mediaType: "none", mediaUrl: "" },
      {
        id: "bk_ani_h2",
        category: "Anime",
        colIdx: 2,
        tier: "hard",
        question: "Ułóż te głośne serie anime chronologicznie — od NAJSTARSZEJ premiery telewizyjnej w Japonii!",
        answer: "1. Neon Genesis Evangelion (1995)\n2. Cowboy Bebop (1998)\n3. Fullmetal Alchemist: Brotherhood (2009)\n4. Demon Slayer (2019)",
        orderHint: "Od najstarszej do najnowszej premiery anime",
        orderItems: ["Neon Genesis Evangelion", "Cowboy Bebop", "Fullmetal Alchemist: Brotherhood", "Demon Slayer"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_ani_h3",
        category: "Anime",
        colIdx: 2,
        tier: "hard",
        question: "Połącz organizację lub szkołę z serią anime, w której występuje!",
        answer: "Gotei 13 ⇄ Bleach\nNERV ⇄ Neon Genesis Evangelion\nAkademia U.A. ⇄ My Hero Academia\nCzarne Byki ⇄ Black Clover",
        matchPairs: [
          { left: "Gotei 13", right: "Bleach" },
          { left: "NERV", right: "Neon Genesis Evangelion" },
          { left: "Akademia U.A.", right: "My Hero Academia" },
          { left: "Czarne Byki", right: "Black Clover" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- FILMY I SERIALE (colIdx: 3) ---
      { id: "bk_fil_s1", category: "Filmy i Seriale", colIdx: 3, tier: "simple", question: "Jak nazywa się szkoła magii i czarodziejstwa, do której uczęszcza Harry Potter?", answer: "Hogwart", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_fil_s2", category: "Filmy i Seriale", colIdx: 3, tier: "simple", question: "PRAWDA czy FAŁSZ: Pierwszym pełnometrażowym filmem kinowym stworzonym w całości w animacji komputerowej 3D był „Shrek”.", answer: "FAŁSZ — pierwszym był „Toy Story” studia Pixar z 1995 roku (Shrek wyszedł w 2001)!", tfAnswer: "false", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_fil_h1", category: "Filmy i Seriale", colIdx: 3, tier: "hard", question: "W którym roku odbyła się światowa premiera pierwszego filmu z sagi „Gwiezdne wojny: Nowa nadzieja”?", answer: "1977", options: ["1973", "1975", "1977", "1979", "1981"], correctOption: "C", mediaType: "none", mediaUrl: "" },
      {
        id: "bk_fil_h2",
        category: "Filmy i Seriale",
        colIdx: 3,
        tier: "hard",
        question: "Połącz wybitnego reżysera z filmem, który wyreżyserował!",
        answer: "Christopher Nolan ⇄ Incepcja\nQuentin Tarantino ⇄ Pulp Fiction\nPeter Jackson ⇄ Władca Pierścieni\nDenis Villeneuve ⇄ Diuna",
        matchPairs: [
          { left: "Christopher Nolan", right: "Incepcja" },
          { left: "Quentin Tarantino", right: "Pulp Fiction" },
          { left: "Peter Jackson", right: "Władca Pierścieni" },
          { left: "Denis Villeneuve", right: "Diuna" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_fil_h3",
        category: "Filmy i Seriale",
        colIdx: 3,
        tier: "hard",
        question: "STRZAŁ W CEL: Ile odcinków łącznie ma kultowy serial komediowy „Przyjaciele” (Friends) przez wszystkie 10 sezonów?",
        answer: "236 odcinków • margines ±20",
        estimate: { target: 236, tolerance: 20, unit: "odc.", min: 140, max: 320 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- FIZYKA (colIdx: 4) ---
      { id: "bk_fiz_s1", category: "Fizyka", colIdx: 4, tier: "simple", question: "Jak nazywa się cząstka elementarna o ujemnym ładunku elektrycznym krążąca wokół jądra atomu?", answer: "Elektron", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_fiz_s2", category: "Fizyka", colIdx: 4, tier: "simple", question: "PRAWDA czy FAŁSZ: W idealnej próżni piórko i metalowa kula puszczone z tej samej wysokości spadają z takim samym przyspieszeniem.", answer: "PRAWDA — przy braku oporu powietrza przyspieszenie grawitacyjne nie zależy od masy!", tfAnswer: "true", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_fiz_h1", category: "Fizyka", colIdx: 4, tier: "hard", question: "W jakiej jednostce układu SI mierzy się częstotliwość drgań (liczbę cykli na sekundę)?", answer: "Herc (Hz)", options: ["Wolt (V)", "Dżul (J)", "Herc (Hz)", "Om (Ω)", "Wat (W)"], correctOption: "C", mediaType: "none", mediaUrl: "" },
      {
        id: "bk_fiz_h2",
        category: "Fizyka",
        colIdx: 4,
        tier: "hard",
        question: "Połącz wielkość fizyczną z jej podstawową jednostką w układzie SI!",
        answer: "Praca i energia ⇄ Dżul (J)\nMoc ⇄ Wat (W)\nCiśnienie ⇄ Paskal (Pa)\nOpór elektryczny ⇄ Om (Ω)",
        matchPairs: [
          { left: "Praca i energia", right: "Dżul (J)" },
          { left: "Moc", right: "Wat (W)" },
          { left: "Ciśnienie", right: "Paskal (Pa)" },
          { left: "Opór elektryczny", right: "Om (Ω)" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_fiz_h3",
        category: "Fizyka",
        colIdx: 4,
        tier: "hard",
        question: "STRZAŁ W CEL: Ile przybliżonych stopni Celsjusza wynosi temperatura powierzchni (fotosfery) Słońca?",
        answer: "ok. 5500°C (5778 K) • margines ±600°C",
        estimate: { target: 5500, tolerance: 600, unit: "°C", min: 2000, max: 9000 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- CIEKAWOSTKI (colIdx: 5) ---
      { id: "bk_cie_s1", category: "Ciekawostki", colIdx: 5, tier: "simple", question: "Która planeta naszego Układu Słonecznego jest powszechnie nazywana „Czerwoną Planetą”?", answer: "Mars", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_cie_s2", category: "Ciekawostki", colIdx: 5, tier: "simple", question: "PRAWDA czy FAŁSZ: Wielki Mur Chiński jest jedyną budowlą stworzoną przez człowieka widoczną gołym okiem z Księżyca.", answer: "FAŁSZ — to popularny mit; z Księżyca nie widać gołym okiem żadnej ludzkiej budowli!", tfAnswer: "false", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_cie_h1", category: "Ciekawostki", colIdx: 5, tier: "hard", question: "Jaką nazwę nosi najmniejsze niezależne państwo świata pod względem powierzchni?", answer: "Watykan", options: ["Monako", "San Marino", "Watykan", "Liechtenstein", "Nauru"], correctOption: "C", mediaType: "none", mediaUrl: "" },
      {
        id: "bk_cie_h2",
        category: "Ciekawostki",
        colIdx: 5,
        tier: "hard",
        question: "Ułóż te cztery planety Układu Słonecznego — od NAJBLIŻSZEJ do NAJDALSZEJ względem Słońca!",
        answer: "1. Wenus\n2. Mars\n3. Jowisz\n4. Neptun",
        orderHint: "Od najbliższej do najdalszej planety od Słońca",
        orderItems: ["Wenus", "Mars", "Jowisz", "Neptun"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_cie_h3",
        category: "Ciekawostki",
        colIdx: 5,
        tier: "hard",
        question: "STRZAŁ W CEL: Ile metrów wysokości nad poziomem morza liczy najwyższy szczyt Ziemi — Mount Everest?",
        answer: "8849 m n.p.m. • margines ±350 m",
        estimate: { target: 8849, tolerance: 350, unit: "m", min: 6500, max: 10500 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- MATEMATYKA (colIdx: 6) ---
      { id: "bk_mat_s1", category: "Matematyka", colIdx: 6, tier: "simple", question: "Ile wynosi pierwiastek kwadratowy z liczby 81 (√81)?", answer: "9", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_mat_s2", category: "Matematyka", colIdx: 6, tier: "simple", question: "PRAWDA czy FAŁSZ: Liczba 1 jest zaliczana w matematyce do liczb pierwszych.", answer: "FAŁSZ — liczby pierwsze muszą mieć dokładnie dwa dzielniki (najmniejsza to 2)!", tfAnswer: "false", options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      { id: "bk_mat_h1", category: "Matematyka", colIdx: 6, tier: "hard", question: "Ile dokładnie wynosi 5! (pięć silnia, czyli 1 × 2 × 3 × 4 × 5)?", answer: "120", options: ["60", "100", "120", "150", "240"], correctOption: "C", mediaType: "none", mediaUrl: "" },
      {
        id: "bk_mat_h2",
        category: "Matematyka",
        colIdx: 6,
        tier: "hard",
        question: "Ułóż te wyrażenia matematyczne od NAJMNIEJSZEJ do NAJWIĘKSZEJ wartości!",
        answer: "1. √64 (8)\n2. 3² (9)\n3. 2⁴ (16)\n4. 5² (25)",
        orderHint: "Od najmniejszej do największej wartości",
        orderItems: ["√64", "3²", "2⁴", "5²"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_mat_h3",
        category: "Matematyka",
        colIdx: 6,
        tier: "hard",
        question: "STRZAŁ W CEL: Ile dokładnie sekund ma jedna pełna doba (24 godziny)?",
        answer: "86 400 sekund (24 × 60 × 60) • margines ±5000 s",
        estimate: { target: 86400, tolerance: 5000, unit: "s", min: 50000, max: 120000 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      }
    ]
  },

  // ==========================================================================
  // GRA 3: 4 MATERIAŁY / PODPOWIEDZI (odkrywane pojedynczo, reszta zasłonięta)
  // Obsługuje: text, image, video, audio, youtube
  // ==========================================================================
  fourClues: {
    schemaVersion: 5,
    // Punkty w zależności od tego, ile podpowiedzi odkryto (1, 2, 3 lub 4)
    pointsByRevealed: [40, 30, 20, 10],
    // Kara za błędny strzał = 50% aktualnej stawki (-20/-15/-10/-5) — zachęca do odważnego strzelania wcześnie!
    wrongPenaltyRatio: 0.5,
    rounds: [
      {
        id: "fc1",
        title: "Runda 1 — 🎮 Gry",
        answer: "Minecraft",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r01_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "W 2009 roku pewien Szwed udowodnił, że do zbudowania całego świata wystarczą zwykłe sześciany.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r01_c3.mp3"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r01_c4.jpg"
          }
        ]
      },
      {
        id: "fc2",
        title: "Runda 2 — 🎬 Film",
        answer: "Titanic",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r02_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Miał być niezatapialny, a w 1997 roku jego filmowa historia zgarnęła aż 11 statuetek Oscara.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r02_c3.mp3"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r02_c4.jpg"
          }
        ]
      },
      {
        id: "fc3",
        title: "Runda 3 — 📺 Serial",
        answer: "Breaking Bad",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r03_c1.jpg"
          },
          {
            label: "Podpowiedź #2 — 🔍 Zbliżenie",
            type: "image",
            content: "Wszystko zaczyna się w słonecznym Nowym Meksyku od bardzo nietypowej spółki nauczyciela z byłym uczniem.",
            mediaUrl: "assets/clues/r03_c2.jpg"
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r03_c3.mp3"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r03_c4.jpg"
          }
        ]
      },
      {
        id: "fc4",
        title: "Runda 4 — ⚔️ Anime",
        answer: "Dragon Ball",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r04_c1.jpg"
          },
          {
            label: "Podpowiedź #2 — 🔍 Zbliżenie",
            type: "image",
            content: "Legendarna japońska seria z lat 80., w której poszukiwanie siedmiu artefaktów pozwala spełnić każde życzenie.",
            mediaUrl: "assets/clues/r04_c2.jpg"
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r04_c3.mp3"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r04_c4.jpg"
          }
        ]
      },
      {
        id: "fc5",
        title: "Runda 5 — 🗼 Geografia / Zabytek",
        answer: "Wieża Eiffla (Paryż)",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r05_c1.jpg"
          },
          {
            label: "Podpowiedź #2 — 🔍 Zbliżenie",
            type: "image",
            content: "Powstała w 1889 roku na Wystawę Światową i według pierwotnych planów miała zostać rozebrana po 20 latach.",
            mediaUrl: "assets/clues/r05_c2.jpg"
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r05_c3.mp3"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r05_c4.jpg"
          }
        ]
      },
      {
        id: "fc6",
        title: "Runda 6 — 🏛️ Historia",
        answer: "Apollo 11 (Lądowanie na Księżycu)",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r06_c1.jpg"
          },
          {
            label: "Podpowiedź #2 — 🔍 Zbliżenie",
            type: "image",
            content: "20 lipca 1969 roku ponad pół miliarda ludzi na całym świecie wstrzymało oddech przed telewizorami.",
            mediaUrl: "assets/clues/r06_c2.jpg"
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r06_c3.mp3"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r06_c4.jpg"
          }
        ]
      },
      {
        id: "fc7",
        title: "Runda 7 — 🎵 Muzyka",
        answer: "Ludwig van Beethoven",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r07_c1.jpg"
          },
          {
            label: "Podpowiedź #2 — 🔍 Zbliżenie",
            type: "image",
            content: "Skomponował swoją najsłynniejszą IX Symfonię, mimo że niemal całkowicie stracił już słuch.",
            mediaUrl: "assets/clues/r07_c2.jpg"
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r07_c3.mp3"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r07_c4.jpg"
          }
        ]
      },
      {
        id: "fc8",
        title: "Runda 8 — 🏎️ Sport",
        answer: "Formuła 1",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r08_c1.jpg"
          },
          {
            label: "Podpowiedź #2 — 🔍 Zbliżenie",
            type: "image",
            content: "Pięć czerwonych świateł gaśnie naraz, a wymiana wszystkich czterech kół trwa tu krócej niż 2 sekundy.",
            mediaUrl: "assets/clues/r08_c2.jpg"
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r08_c3.mp3"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r08_c4.jpg"
          }
        ]
      },
      {
        id: "fc9",
        title: "Runda 9 — 🐾 Przyroda / Zwierzęta",
        answer: "Wieloryb",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r09_c1.jpg"
          },
          {
            label: "Podpowiedź #2 — 🔍 Zbliżenie",
            type: "image",
            content: "Największe zwierzęta, jakie kiedykolwiek żyły na Ziemi — ich podwodne pieśni niosą się na setki kilometrów.",
            mediaUrl: "assets/clues/r09_c2.jpg"
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r09_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r09_c4.jpg"
          }
        ]
      },
      {
        id: "fc10",
        title: "Runda 10 — ⚡ Mitologia",
        answer: "Zeus",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r10_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Władca najwyższego szczytu antycznej Grecji, którego atrybutami są orzeł, egida oraz wykute przez cyklopów gromy.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — 🎧 Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/r10_c3.mp3"
          },
          {
            label: "Podpowiedź #4 — 🖼️ Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/r10_c4.jpg"
          }
        ]
      }
    ]
  },

  // ==========================================================================
  // GRA 5: LICYTACJA — POZIOM EKSPERT (18 trudnych pytań + mechaniki z Bingo + 30s młotek!)
  // Rozkład mechanik: 6× ABCD (5 opcji) • 4× Kolejnościowe (5 bloczków) • 4× Połącz w pary • 2× Strzał w cel • 2× Otwarte
  // ==========================================================================
  auction: {
    schemaVersion: 3,
    minBid: 5,
    timerSeconds: 30,
    startingChips: 200,
    chipsToPtsRate: 1,
    loanAmount: 100,
    loanFeePct: 15,
    maxLoansPerTeam: 2,
    categories: [
      {
        id: "a1",
        name: "Gry — Nagrody",
        icon: "🎮",
        question: "Która gra jako PIERWSZA w historii zdobyła główną nagrodę Game of the Year na gali The Game Awards (2014)?",
        answer: "Dragon Age: Inquisition (BioWare, 2014)",
        options: ["Dark Souls II", "Dragon Age: Inquisition", "Hearthstone", "Bayonetta 2", "Middle-earth: Shadow of Mordor"],
        correctOption: "B"
      },
      {
        id: "a2",
        name: "Anime",
        icon: "⚔️",
        question: "W anime „Hunter × Hunter” do której z sześciu kategorii Nen należy kultowa technika „Bungee Gum” Hisoki?",
        answer: "Transmutacja (Transmutation)",
        options: ["Wzmocnienie (Enhancement)", "Transmutacja (Transmutation)", "Emisja (Emission)", "Konjuracja (Conjuration)", "Specjalizacja (Specialization)"],
        correctOption: "B"
      },
      {
        id: "a3",
        name: "Fizyka",
        icon: "⚛️",
        question: "Jaką nazwę nosi zjawisko emisji światła (niebieska poświata w reaktorach), gdy cząstka naładowana porusza się w ośrodku szybciej niż światło w tym ośrodku?",
        answer: "Promieniowanie Czerenkowa",
        options: ["Efekt Comptona", "Promieniowanie Czerenkowa", "Zjawisko Zeemana", "Efekt Meissnera", "Promieniowanie Hawkinga"],
        correctOption: "B"
      },
      {
        id: "a4",
        name: "Historia Świata",
        icon: "🏛️",
        question: "Który traktat z 1648 roku zakończył wojnę trzydziestoletnią w Europie i ukształtował nowożytną zasadę suwerenności państw?",
        answer: "Pokój westfalski (1648)",
        options: ["Pokój w Utrechcie", "Pokój westfalski", "Traktat w Tordesillas", "Pokój augsburski", "Kongres wiedeński"],
        correctOption: "B"
      },
      {
        id: "a5",
        name: "Chemia",
        icon: "🧪",
        question: "Który czysty metal posiada najwyższą temperaturę topnienia spośród wszystkich pierwiastków metalicznych (aż 3422°C)?",
        answer: "Wolfram (W)",
        options: ["Tytan (Ti)", "Platyna (Pt)", "Wolfram (W)", "Osm (Os)", "Ren (Re)"],
        correctOption: "C"
      },
      {
        id: "a6",
        name: "Filmy i Seriale",
        icon: "🎬",
        question: "Który film był PIERWSZYM nieanglojęzycznym dziełem w historii, które zdobyło Oscara w głównej kategorii Najlepszy Film?",
        answer: "Parasite (reż. Bong Joon-ho, 2019)",
        options: ["Roma", "Życie jest piękne", "Parasite", "Przyczajony tygrys, ukryty smok", "Amour"],
        correctOption: "C"
      },
      {
        id: "a7",
        name: "Geografia Świata",
        icon: "🌍",
        question: "Ułóż te pięć państw od NAJWIĘKSZEGO do NAJMNIEJSZEGO pod względem całkowitej powierzchni!",
        answer: "1. Kanada (9,98 mln km²)\n2. Brazylia (8,51 mln km²)\n3. Australia (7,69 mln km²)\n4. Indie (3,29 mln km²)\n5. Argentyna (2,78 mln km²)",
        orderHint: "Od największego do najmniejszego państwa",
        orderItems: ["Kanada", "Brazylia", "Australia", "Indie", "Argentyna"]
      },
      {
        id: "a8",
        name: "Kosmos",
        icon: "🚀",
        question: "Ułóż te przełomowe misje i teleskopy kosmiczne chronologicznie — od NAJSTARSZEGO startu!",
        answer: "1. Sputnik 1 (1957)\n2. Sonda Voyager 1 (1977)\n3. Teleskop Hubble'a (1990)\n4. Łazik Curiosity (2011)\n5. Teleskop Jamesa Webba (2021)",
        orderHint: "Od najstarszego do najnowszego startu",
        orderItems: ["Sputnik 1", "Sonda Voyager 1", "Teleskop Hubble'a", "Łazik Curiosity", "Teleskop Jamesa Webba"]
      },
      {
        id: "a9",
        name: "Technologia i IT",
        icon: "💻",
        question: "Ułóż te języki programowania chronologicznie — od NAJSTARSZEJ pierwszej publikacji!",
        answer: "1. Język C (1972)\n2. C++ (1985)\n3. Python (1991)\n4. Java (1995)\n5. Rust (2010)",
        orderHint: "Od najstarszego do najnowszego języka",
        orderItems: ["Język C", "C++", "Python", "Java", "Rust"]
      },
      {
        id: "a10",
        name: "Historia Polski",
        icon: "📜",
        question: "Ułóż tych władców Polski chronologicznie — od NAJWCZEŚNIEJ panującego!",
        answer: "1. Bolesław Chrobry (992–1025)\n2. Kazimierz Wielki (1333–1370)\n3. Władysław Jagiełło (1386–1434)\n4. Zygmunt Stary (1506–1548)\n5. Jan III Sobieski (1674–1696)",
        orderHint: "Od najwcześniej do najpóźniej panującego władcy",
        orderItems: ["Bolesław Chrobry", "Kazimierz Wielki", "Władysław Jagiełło", "Zygmunt Stary", "Jan III Sobieski"]
      },
      {
        id: "a11",
        name: "Mitologia",
        icon: "⚡",
        question: "Połącz bóstwo z różnych mitologii (greckiej, egipskiej, nordyckiej) z jego domeną!",
        answer: "Anubis ⇄ Balsamowanie i zaświaty\nHefajstos ⇄ Ogień i kowalstwo\nFreja ⇄ Miłość, wojna i magia Seidr\nChronos ⇄ Uosobienie czasu",
        matchPairs: [
          { left: "Anubis", right: "Balsamowanie i zaświaty" },
          { left: "Hefajstos", right: "Ogień i kowalstwo" },
          { left: "Freja", right: "Miłość, wojna i magia Seidr" },
          { left: "Chronos", right: "Uosobienie czasu" }
        ]
      },
      {
        id: "a12",
        name: "Muzyka",
        icon: "🎵",
        question: "Połącz wybitnego kompozytora z jednym z jego najsłynniejszych dzieł!",
        answer: "Antonio Vivaldi ⇄ Cztery pory roku\nFryderyk Chopin ⇄ Etiuda Rewolucyjna\nPiotr Czajkowski ⇄ Jezioro łabędzie\nWolfgang A. Mozart ⇄ Czarodziejski flet",
        matchPairs: [
          { left: "Antonio Vivaldi", right: "Cztery pory roku" },
          { left: "Fryderyk Chopin", right: "Etiuda Rewolucyjna" },
          { left: "Piotr Czajkowski", right: "Jezioro łabędzie" },
          { left: "Wolfgang A. Mozart", right: "Czarodziejski flet" }
        ]
      },
      {
        id: "a13",
        name: "Biologia",
        icon: "🧬",
        question: "Połącz strukturę biologiczną człowieka z jej kluczową funkcją!",
        answer: "Hipokamp ⇄ Konsolidacja pamięci\nMitochondrium ⇄ Produkcja energii (ATP)\nTrzustka ⇄ Wydzielanie insuliny\nMóżdżek ⇄ Koordynacja ruchowa i równowaga",
        matchPairs: [
          { left: "Hipokamp", right: "Konsolidacja pamięci" },
          { left: "Mitochondrium", right: "Produkcja energii (ATP)" },
          { left: "Trzustka", right: "Wydzielanie insuliny" },
          { left: "Móżdżek", right: "Koordynacja ruchowa i równowaga" }
        ]
      },
      {
        id: "a14",
        name: "Gry — Światy",
        icon: "🗺️",
        question: "Połącz słynną fikcyjną lokację z grą, w której się pojawia!",
        answer: "Anor Londo ⇄ Dark Souls\nRapture ⇄ BioShock\nCity 17 ⇄ Half-Life 2\nNight City ⇄ Cyberpunk 2077",
        matchPairs: [
          { left: "Anor Londo", right: "Dark Souls" },
          { left: "Rapture", right: "BioShock" },
          { left: "City 17", right: "Half-Life 2" },
          { left: "Night City", right: "Cyberpunk 2077" }
        ]
      },
      {
        id: "a15",
        name: "Oceany i Ekstrema",
        icon: "🌊",
        question: "STRZAŁ W CEL: Ile metrów głębokości liczy najgłębszy punkt oceanów — Głębia Challengera w Rowie Mariańskim?",
        answer: "ok. 10 928 m • margines ±450 m",
        estimate: { target: 10928, tolerance: 450, unit: "m", min: 5000, max: 15000 }
      },
      {
        id: "a16",
        name: "Sport",
        icon: "🏅",
        question: "STRZAŁ W CEL: Ile dokładnie metrów wynosi oficjalny dystans olimpijskiego biegu maratońskiego?",
        answer: "42 195 m (42,195 km) • margines ±500 m",
        estimate: { target: 42195, tolerance: 500, unit: "m", min: 30000, max: 55000 }
      },
      {
        id: "a17",
        name: "Matematyka",
        icon: "🧮",
        question: "Ile dokładnie wynosi suma wszystkich kolejnych liczb naturalnych od 1 do 100 (1 + 2 + 3 + ... + 100)?",
        answer: "5050 (wzór Gaussa: 100 × 101 / 2)"
      },
      {
        id: "a18",
        name: "???",
        icon: "❓",
        question: "KATEGORIA TAJEMNICZA: Ile ŁĄCZNIE wszystkich możliwych kwadratów dowolnego rozmiaru (od 1×1 aż po 8×8) można wyznaczyć na standardowej szachownicy 8×8?",
        answer: "204 kwadraty (1² + 2² + 3² + 4² + 5² + 6² + 7² + 8² = 204)"
      }
    ]
  },

  // ==========================================================================
  // GRA 6: NUMERKI — WIELKI FINAŁ (25 zbalansowanych kart wysokich stawek!)
  // Rozkład: 8× Dobre (+50..+350) • 8× Minusowe (-50..-200 / Prezenty / Cięcie -50%)
  //          6× Extra/Swing (Zamiana, x2, Kradzieże 100/175, Extra Ruch +75/+120) • 3× Puste (0)
  // ==========================================================================
  numbersGame: {
    schemaVersion: 3,
    title: "NUMERKI — WIELKI FINAŁ",
    subtitle: "Ostatnia gra o wysoką stawkę — wybierz numer i sprawdź, czy odwróci losy finału!",
    picksPerTeam: 4,
    tiles: [
      // --- 8× DOBRE / PLUSOWE ---
      { id: 1,  type: "points",   value: 50,   label: "+50 PKT",             desc: "Bezpieczny zastrzyk punktów.", icon: "⭐" },
      { id: 2,  type: "points",   value: 75,   label: "+75 PKT",             desc: "Solidna paczka punktów!", icon: "💰" },
      { id: 3,  type: "points",   value: 100,  label: "+100 PKT",            desc: "Równa setka na konto!", icon: "💰" },
      { id: 4,  type: "points",   value: 125,  label: "+125 PKT",            desc: "Srebrna skrzynia finałowa!", icon: "💎" },
      { id: 5,  type: "points",   value: 150,  label: "+150 PKT",            desc: "Złota skrzynia finałowa!", icon: "💎" },
      { id: 6,  type: "points",   value: 200,  label: "+200 PKT",            desc: "Ogromny zastrzyk punktów!", icon: "🏆" },
      { id: 7,  type: "points",   value: 250,  label: "+250 PKT",            desc: "MEGA SKARB!", icon: "🔥" },
      { id: 8,  type: "points",   value: 350,  label: "JACKPOT +350!",       desc: "GŁÓWNA NAGRODA FINAŁU!", icon: "👑" },

      // --- 8× MINUSOWE / RYZYKOWNE (wyrównane 8:8 z dobrymi!) ---
      { id: 9,  type: "trap",     value: -50,  label: "-50 PKT",             desc: "Bolesne potknięcie!", icon: "🍌" },
      { id: 10, type: "trap",     value: -75,  label: "-75 PKT",             desc: "Pułapka finałowa!", icon: "💣" },
      { id: 11, type: "trap",     value: -100, label: "-100 PKT",            desc: "Potężna mina — tracisz setkę!", icon: "💥" },
      { id: 12, type: "trap",     value: -150, label: "-150 PKT",            desc: "Ciężki cios w tabeli!", icon: "☄️" },
      { id: 13, type: "impostor", value: -200, label: "IMPOSTOR -200!",      desc: "Wyrzucony w kosmos! -200 PKT!", icon: "ඞ" },
      { id: 14, type: "gift",     value: 100,  label: "PREZENT +100",        desc: "Ups! Oddajesz +100 pkt drużynie przeciwnej!", icon: "🎁" },
      { id: 15, type: "gift",     value: 150,  label: "WIELKI PREZENT +150", desc: "Katastrofa! Dajesz rywalom aż +150 PKT!", icon: "🎁" },
      { id: 16, type: "halve",    value: 50,   label: "CIĘCIE -50% WYNIKU!", desc: "Odcina POŁOWĘ Twoich punktów (min. -100, maks. -350 PKT)!", icon: "✂️" },

      // --- 6× EXTRA / SWINGOWE (odwracają losy meczu!) ---
      { id: 17, type: "swap",     value: 0,    label: "ZAMIANA PUNKTÓW!",    desc: "Drużyny zamieniają się CAŁYMI wynikami!", icon: "🔄" },
      { id: 18, type: "double",   value: 2,    label: "x2 DO WYNIKU!",       desc: "PODWAJA Twoje punkty (min. +150, maks. +400 PKT)!", icon: "⚡" },
      { id: 19, type: "steal",    value: 100,  label: "KRADZIEŻ 100",        desc: "Zabierasz 100 pkt rywalom i dodajesz sobie!", icon: "🦝" },
      { id: 20, type: "steal",    value: 175,  label: "WIELKI SKOK 175",     desc: "Kradniesz aż 175 pkt rywalom (swing 350 pkt)!", icon: "🥷" },
      { id: 21, type: "extra",    value: 75,   label: "+75 & EXTRA RUCH",    desc: "Zgarniasz +75 pkt i dobierasz dodatkowy numer z planszy!", icon: "🎲" },
      { id: 22, type: "extra",    value: 120,  label: "+120 & EXTRA RUCH",   desc: "Zgarniasz +120 pkt i dobierasz dodatkowy numer z planszy!", icon: "🃏" },

      // --- 3× PUSTE ---
      { id: 23, type: "empty",    value: 0,    label: "PUSTO (0)",           desc: "Nic tu nie ma... przynajmniej nie ma miny!", icon: "💨" },
      { id: 24, type: "empty",    value: 0,    label: "PUSTO (0)",           desc: "Tylko pajęczyny — 0 punktów.", icon: "🕸️" },
      { id: 25, type: "empty",    value: 0,    label: "PUSTO (0)",           desc: "Cisza przed burzą — 0 punktów.", icon: "🧊" }
    ]
  }
};
