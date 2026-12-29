// ============================================================================
// KONFIGURACJA TURNIEJU WIEDZY
// Możesz edytować ten plik ręcznie LUB wygodnie przez przycisk "⚙️ Edytor" na stronie!
// ============================================================================

window.DEFAULT_TOURNAMENT_DATA = {
  meta: {
    title: "TURNIEJ WIEDZY",
    subtitle: "Wielki Pojedynek Drużyn",
    answerTimerSeconds: 30,
    fourCluesTimerSeconds: 15,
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
  // GRA 1 & 2: BINGO (7 kategorii x 7 progów punktowych, środek = FREE, bonus co 4 pola w linii!)
  // ==========================================================================
  bingo: {
    schemaVersion: 7,
    bingoLineBonus: 50,
    bonusEveryCells: 4,
    bingoCellBonus: 25,
    maxStealsPerTeam: 3,
    hiddenModifiersCount: 3,
    categories: [
      "Gry i Esport",
      "Szczęście",
      "Historia i Mitologia",
      "Kino, Seriale i Muzyka",
      "Geografia i Świat",
      "Technologia i Przyroda",
      "Matematyka i Fizyka"
    ],
    pointTiers: [5, 10, 15, 20, 25, 30, 35],
    // Komórki indeksowane jako "row-col" (0..6, 0..6)
    // Zbalansowany rozkład typów pytań (41 pól wiedzy + 7 Szczęście + 1 FREE = 49):
    // - Proste (5-15 pkt, wiersze 0-2): 13 otwartych (BEZ ABCD) + 5 Prawda/Fałsz (tfAnswer)
    // - Trudne (20-35 pkt, wiersze 3-6): 11 ABCD (4-5 opcji) + 4 Kolejnościowe (orderItems) + 4 Połącz w pary (matchPairs) + 4 Strzał w cel (estimate)
    // - Pole "3-3" (20 pkt, Kino, Seriale i Muzyka) to domyślnie FREE
    cells: {
      // --- GRY I ESPORT (col 0) ---
      "0-0": {
        question: "Jak nazywa się kultowy czerwony hydraulik — najsłynniejsza maskotka firmy Nintendo?",
        answer: "Mario",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "1-0": {
        question: "PRAWDA czy FAŁSZ: W grze Counter-Strike bomba C4 podkładana przez terrorystów wybucha po dokładnie 60 sekundach od uzbrojenia w standardowym meczu turniejowym.",
        answer: "FAŁSZ — standardowy czas detonacji C4 w trybie turniejowym wynosi 40 sekund!",
        tfAnswer: "false",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "2-0": {
        question: "Jak nazywa się główna mapa w trybie 5 na 5 w grze League of Legends?",
        answer: "Summoner's Rift",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "3-0": {
        question: "Które miasto w Polsce przez lata gościło legendarny turniej esportowy Intel Extreme Masters (IEM) w hali Spodek?",
        answer: "Katowice",
        options: ["Kraków", "Wrocław", "Katowice", "Gdańsk"],
        correctOption: "C",
        mediaType: "none",
        mediaUrl: ""
      },
      "4-0": {
        question: "Ułóż te gry studia Rockstar Games chronologicznie — od NAJSTARSZEJ premiery!",
        answer: "1. Bully (2006)\n2. Red Dead Redemption (2010)\n3. Grand Theft Auto V (2013)\n4. Red Dead Redemption 2 (2018)",
        orderHint: "Od najstarszej do najnowszej premiery",
        orderItems: ["Bully", "Red Dead Redemption", "Grand Theft Auto V", "Red Dead Redemption 2"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-0": {
        question: "Połącz kultową postać z gry komputerowej z serią, z której pochodzi!",
        answer: "Master Chief ⇄ Halo\nCommander Shepard ⇄ Mass Effect\nLara Croft ⇄ Tomb Raider\nSolid Snake ⇄ Metal Gear",
        matchPairs: [
          { left: "Master Chief", right: "Halo" },
          { left: "Commander Shepard", right: "Mass Effect" },
          { left: "Lara Croft", right: "Tomb Raider" },
          { left: "Solid Snake", right: "Metal Gear" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-0": {
        question: "Która polska drużyna Counter-Strike: Global Offensive w 2014 roku wygrała turniej rangi Major EMS One Katowice w Spodku, pokonując w finale Ninjas in Pyjamas?",
        answer: "Virtus.pro (tzw. Złota Piątka: NEO, TaZ, pashaBiceps, Snax, byali)",
        options: ["Virtus.pro", "AGO Esports", "Team Kinguin", "ENCE", "9INE"],
        correctOption: "A",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- SZCZĘŚCIE (col 1 — 100% interaktywne mini-gry z automatycznym rozliczaniem!) ---
      "0-1": { question: "🪙 RZUT MONETĄ: Wybierz Orła lub Reszkę — trafienie daje +5 PKT!", answer: "Automatyczny rzut monetą", luckGame: { kind: "coin" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "1-1": { question: "🎁 3 TAJEMNICZE SKRZYNIE: Dwie kryją nagrodę (+10 PKT), a jedna pułapkę (-10 PKT). Wybierz mądrze!", answer: "Automatyczne otwarcie skrzyni", luckGame: { kind: "chests3" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "2-1": { question: "🎲 RZUT KOŚCIĄ K6: Obstaw Parzyste/Nieparzyste lub Wysokie/Niskie i zakręć kością o 15 PKT!", answer: "Automatyczny rzut kością K6", luckGame: { kind: "dice6" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "3-1": { question: "🃏 WYŻEJ CZY NIŻEJ?: Odgadnij, czy kolejna karta z talii będzie wyższa, czy niższa o 20 PKT!", answer: "Automatyczne losowanie karty", luckGame: { kind: "hilow" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "4-1": { question: "♥️♠️ KOLOR KARTY: Czerwona czy Czarna? Trafienie daje +25 PKT!", answer: "Automatyczne losowanie koloru", luckGame: { kind: "card_color" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "5-1": { question: "⚖️ PEWNIAK CZY RYZYKO?: Zgarnij bezpieczne +15 PKT od razu ALBO zagraj 50/50 o pełne +30 PKT!", answer: "Automatyczne rozliczenie decyzji", luckGame: { kind: "safe_or_risk", safePts: 15 }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },
      "6-1": { question: "💎 4 ZŁOTE SEJFY (JACKPOT): Wybierz sejf! W środku: +35 PKT, +20 PKT, 0 PKT albo bomba -35 PKT!", answer: "Automatyczne otwarcie sejfu", luckGame: { kind: "vaults4" }, options: [], correctOption: "", mediaType: "none", mediaUrl: "" },

      // --- HISTORIA I MITOLOGIA (col 2) ---
      "0-2": {
        question: "Jak nazywał się grecki bóg mórz i oceanów, którego symbolem był trójząb?",
        answer: "Posejdon",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "1-2": {
        question: "W którym roku odbyła się słynna bitwa pod Grunwaldem?",
        answer: "1410",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "2-2": {
        question: "PRAWDA czy FAŁSZ: Kleopatra VII, ostatnia władczyni starożytnego Egiptu, żyła czasowo bliżej lądowania człowieka na Księżycu (1969) niż budowy Wielkiej Piramidy w Gizie.",
        answer: "PRAWDA — Wielka Piramida powstała ok. 2560 r. p.n.e., a Kleopatra zmarła w 30 r. p.n.e.!",
        tfAnswer: "true",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "3-2": {
        question: "Który wódz kartagiński podczas drugiej wojny punickiej przeprowadził swoją armię wraz ze słoniami bojowymi przez Alpy do Italii?",
        answer: "Hannibal Barkas",
        options: ["Scypion Afrykański", "Juliusz Cezar", "Aleksander Wielki", "Hannibal Barkas"],
        correctOption: "D",
        mediaType: "none",
        mediaUrl: ""
      },
      "4-2": {
        question: "Ułóż te wielkie wydarzenia historii świata chronologicznie — od NAJSTARSZEGO do NAJNOWSZEGO!",
        answer: "1. Upadek Cesarstwa Zachodniorzymskiego (476)\n2. Wyprawa Krzysztofa Kolumba do Ameryki (1492)\n3. Wybuch rewolucji francuskiej (1789)\n4. Upadek muru berlińskiego (1989)",
        orderHint: "Od najstarszego do najnowszego wydarzenia",
        orderItems: [
          "Upadek Cesarstwa Zachodniorzymskiego",
          "Wyprawa Krzysztofa Kolumba do Ameryki",
          "Wybuch rewolucji francuskiej",
          "Upadek muru berlińskiego"
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-2": {
        question: "STRZAŁ W CEL: Ile lat trwała faktycznie tzw. wojna stuletnia między Anglią a Francją (1337–1453)?",
        answer: "116 lat (1337–1453) • margines ±10 lat",
        estimate: { target: 116, tolerance: 10, unit: "lat", min: 60, max: 180 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-2": {
        question: "Jak nazywał się w mitologii nordyckiej gigantyczny jesion — Drzewo Świata łączące dziewięć krain kosmosu?",
        answer: "Yggdrasil",
        options: ["Bifrost", "Valhalla", "Mjolnir", "Jotunheim", "Yggdrasil"],
        correctOption: "E",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- KINO, SERIALE I MUZYKA (col 3) ---
      "0-3": {
        question: "Jak nazywa się słynny brytyjski zespół rockowy, którego charyzmatycznym wokalistą był Freddie Mercury?",
        answer: "Queen",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "1-3": {
        question: "PRAWDA czy FAŁSZ: Album „Thriller” Michaela Jacksona z 1982 roku jest najlepiej sprzedającym się albumem muzycznym wszech czasów.",
        answer: "PRAWDA — szacowana sprzedaż przekracza 70 milionów egzemplarzy na całym świecie!",
        tfAnswer: "true",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "2-3": {
        question: "Jak nazywa się fikcyjny detektyw mieszkający przy Baker Street 221B w Londynie, bohater wielu filmów i seriali?",
        answer: "Sherlock Holmes",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "3-3": {
        isFree: true,
        question: "POLE NEUTRALNE FREE — Liczy się OBU drużynom do linii Bingo oraz bonusu za pola!",
        answer: "FREE!",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "4-3": {
        question: "Połącz wybitnego kompozytora muzyki filmowej z produkcją, do której stworzył kultową ścieżkę dźwiękową!",
        answer: "John Williams ⇄ Park Jurajski\nHans Zimmer ⇄ Interstellar\nEnnio Morricone ⇄ Dobry, zły i brzydki\nAlan Silvestri ⇄ Powrót do przyszłości",
        matchPairs: [
          { left: "John Williams", right: "Park Jurajski" },
          { left: "Hans Zimmer", right: "Interstellar" },
          { left: "Ennio Morricone", right: "Dobry, zły i brzydki" },
          { left: "Alan Silvestri", right: "Powrót do przyszłości" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-3": {
        question: "STRZAŁ W CEL: Ile klawiszy (białych i czarnych łącznie) posiada standardowy współczesny fortepian koncertowy?",
        answer: "88 klawiszy (52 białe i 36 czarnych) • margines ±6",
        estimate: { target: 88, tolerance: 6, unit: "klawiszy", min: 40, max: 130 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-3": {
        question: "Który polski film w reżyserii Pawła Pawlikowskiego zdobył w 2015 roku Oscara dla najlepszego filmu nieanglojęzycznego?",
        answer: "Ida (2013, Oscar w 2015 roku)",
        options: ["Zimna wojna", "Ida", "Boże Ciało", "Katyń", "W ciemności"],
        correctOption: "B",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- GEOGRAFIA I ŚWIAT (col 4) ---
      "0-4": {
        question: "Jak nazywa się stolica Japonii?",
        answer: "Tokio",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "1-4": {
        question: "Przez jaki kontynent przepływa Amazonka — największa pod względem objętości wody rzeka świata?",
        answer: "Ameryka Południowa",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "2-4": {
        question: "PRAWDA czy FAŁSZ: Stolicą Australii jest Sydney.",
        answer: "FAŁSZ — stolicą Australii jest Canberra!",
        tfAnswer: "false",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "3-4": {
        question: "Które miasto leży jednocześnie na dwóch kontynentach — w Europie i w Azji — rozdzielone cieśniną Bosfor?",
        answer: "Stambuł",
        options: ["Stambuł", "Kair", "Ateny", "Baku"],
        correctOption: "A",
        mediaType: "none",
        mediaUrl: ""
      },
      "4-4": {
        question: "Ułóż te cztery oceany Ziemi od NAJWIĘKSZEGO do NAJMNIEJSZEGO pod względem powierzchni!",
        answer: "1. Ocean Spokojny (~165 mln km²)\n2. Ocean Atlantycki (~106 mln km²)\n3. Ocean Indyjski (~70 mln km²)\n4. Ocean Arktyczny (~14 mln km²)",
        orderHint: "Od największego do najmniejszego oceanu",
        orderItems: ["Ocean Spokojny", "Ocean Atlantycki", "Ocean Indyjski", "Ocean Arktyczny"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-4": {
        question: "STRZAŁ W CEL: Ile kilometrów długości (w przybliżeniu) liczy Wisła — najdłuższa rzeka Polski?",
        answer: "ok. 1047 km • margines ±100 km",
        estimate: { target: 1047, tolerance: 100, unit: "km", min: 500, max: 1800 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-4": {
        question: "Które państwo świata posiada najdłuższą linię brzegową ze wszystkich krajów na Ziemi?",
        answer: "Kanada (ponad 202 tys. km linii brzegowej)",
        options: ["Rosja", "Indonezja", "Australia", "Kanada", "Norwegia"],
        correctOption: "D",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- TECHNOLOGIA I PRZYRODA (col 5) ---
      "0-5": {
        question: "Jak nazywa się gaz stanowiący około 78% składu ziemskiej atmosfery?",
        answer: "Azot",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "1-5": {
        question: "PRAWDA czy FAŁSZ: Gepard jest najszybszym zwierzęciem lądowym na świecie, potrafiącym przekroczyć w sprincie 100 km/h.",
        answer: "PRAWDA — gepard w krótkim pościgu rozpędza się nawet do ok. 110–120 km/h!",
        tfAnswer: "true",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "2-5": {
        question: "Jaki trzyliterowy skrót oznacza pamięć operacyjną komputera o dostępie swobodnym, której zawartość znika po wyłączeniu zasilania?",
        answer: "RAM (Random Access Memory)",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "3-5": {
        question: "Który skrót w sieciach komputerowych oznacza system odpowiedzialny za tłumaczenie nazw domen (np. example.com) na numeryczne adresy IP?",
        answer: "DNS (Domain Name System)",
        options: ["HTTP", "SMTP", "DNS", "FTP"],
        correctOption: "C",
        mediaType: "none",
        mediaUrl: ""
      },
      "4-5": {
        question: "Ułóż te przełomowe etapy rozwoju internetu i technologii cyfrowych chronologicznie — od NAJSTARSZEGO!",
        answer: "1. Powstanie World Wide Web (1989/1991)\n2. Start wyszukiwarki Google (1998)\n3. Uruchomienie YouTube (2005)\n4. Premiera ChatGPT (2022)",
        orderHint: "Od najstarszego do najnowszego wydarzenia",
        orderItems: [
          "Powstanie World Wide Web (WWW)",
          "Start wyszukiwarki Google",
          "Uruchomienie YouTube",
          "Premiera ChatGPT"
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-5": {
        question: "Połącz pierwiastek chemiczny z jego oficjalnym symbolem w układzie okresowym!",
        answer: "Złoto ⇄ Au\nSrebro ⇄ Ag\nŻelazo ⇄ Fe\nPotas ⇄ K",
        matchPairs: [
          { left: "Złoto", right: "Au" },
          { left: "Srebro", right: "Ag" },
          { left: "Żelazo", right: "Fe" },
          { left: "Potas", right: "K" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-5": {
        question: "Który ssak — oprócz kolczatki — składa jaja zamiast rodzić żywe młode i należy do rzędu stekowców?",
        answer: "Dziobak (Ornithorhynchus anatinus)",
        options: ["Pancernik", "Kretoszczur", "Wombat", "Łuskowiec", "Dziobak"],
        correctOption: "E",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- MATEMATYKA I FIZYKA (col 6) ---
      "0-6": {
        question: "Ile wynosi wynik działania 15 × 6?",
        answer: "90",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "1-6": {
        question: "Jaki angielski uczony sformułował trzy zasady dynamiki oraz prawo powszechnego ciążenia?",
        answer: "Isaac Newton",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "2-6": {
        question: "Jak nazywa się w geometrii najdłuższy bok trójkąta prostokątnego, leżący naprzeciwko kąta prostego?",
        answer: "Przeciwprostokątna",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "3-6": {
        question: "Jak nazywa się w fizyce bezpośrednie przejście substancji ze stanu stałego w stan gazowy z pominięciem stanu ciekłego (np. u suchego lodu)?",
        answer: "Sublimacja",
        options: ["Kondensacja", "Sublimacja", "Resublimacja", "Topnienie"],
        correctOption: "B",
        mediaType: "none",
        mediaUrl: ""
      },
      "4-6": {
        question: "Połącz słynny wzór z fizyki lub matematyki z tym, co pozwala obliczyć lub opisuje!",
        answer: "E = mc² ⇄ Energia spoczynkowa masy\na² + b² = c² ⇄ Twierdzenie Pitagorasa\nF = m · a ⇄ Druga zasada dynamiki Newtona\nP = π · r² ⇄ Pole powierzchni koła",
        matchPairs: [
          { left: "E = mc²", right: "Energia spoczynkowa masy" },
          { left: "a² + b² = c²", right: "Twierdzenie Pitagorasa" },
          { left: "F = m · a", right: "Druga zasada dynamiki Newtona" },
          { left: "P = π · r²", right: "Pole powierzchni koła" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "5-6": {
        question: "STRZAŁ W CEL: Ile kilometrów wynosi w przybliżeniu średnia odległość Ziemi od Księżyca?",
        answer: "ok. 384 400 km • margines ±40 000 km",
        estimate: { target: 384400, tolerance: 40000, unit: "km", min: 150000, max: 650000 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      "6-6": {
        question: "Jak nazywa się w fizyce kwantowej zasada sformułowana w 1927 roku, mówiąca że nie można jednocześnie z dowolną dokładnością wyznaczyć położenia i pędu cząstki?",
        answer: "Zasada nieoznaczoności Heisenberga",
        options: [
          "Zakaz Pauliego",
          "Zasada zachowania pędu",
          "Efekt fotoelektryczny",
          "Zasada nieoznaczoności Heisenberga",
          "Prawo Plancka"
        ],
        correctOption: "D",
        mediaType: "none",
        mediaUrl: ""
      }
    },

    // Pula 34 pytań zapasowych do podmiany W MIEJSCU przez koło „Zmiana Pytania” (bez odkrywania innych pól planszy!)
    // Pokrywa wszystkie 7 kategorii (colIdx: 0..6), zarówno proste (tier: "simple") jak i trudne (tier: "hard").
    backupQuestions: [
      // --- GRY I ESPORT (colIdx: 0) ---
      {
        id: "bk_gry_s1",
        category: "Gry i Esport",
        colIdx: 0,
        tier: "simple",
        question: "Jak nazywa się niebieski jeż — słynna maskotka firmy Sega?",
        answer: "Sonic (Sonic the Hedgehog)",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_gry_s2",
        category: "Gry i Esport",
        colIdx: 0,
        tier: "simple",
        question: "PRAWDA czy FAŁSZ: W grze Pac-Man z 1980 roku cztery kolorowe duchy ścigające bohatera mają różne zachowania i własne imiona (Blinky, Pinky, Inky, Clyde).",
        answer: "PRAWDA — każdy z czterech duchów kieruje się innym algorytmem pościgu!",
        tfAnswer: "true",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_gry_h1",
        category: "Gry i Esport",
        colIdx: 0,
        tier: "hard",
        question: "Jak nazywa się coroczny turniej mistrzostw świata w grze Dota 2 słynący z rekordowych pul nagród współfinansowanych przez społeczność?",
        answer: "The International",
        options: ["World Championship", "Six Invitational", "Evo Championship", "The International", "DreamHack Masters"],
        correctOption: "D",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_gry_h2",
        category: "Gry i Esport",
        colIdx: 0,
        tier: "hard",
        question: "Ułóż te popularne strzelanki sieciowe chronologicznie — od NAJSTARSZEJ premiery!",
        answer: "1. Team Fortress 2 (2007)\n2. Overwatch (2016)\n3. Apex Legends (2019)\n4. Valorant (2020)",
        orderHint: "Od najstarszej do najnowszej premiery",
        orderItems: ["Team Fortress 2", "Overwatch", "Apex Legends", "Valorant"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_gry_h3",
        category: "Gry i Esport",
        colIdx: 0,
        tier: "hard",
        question: "Połącz znaną grę komputerową z jej gatunkiem!",
        answer: "StarCraft II ⇄ Strategia czasu rzeczywistego (RTS)\nHollow Knight ⇄ Metroidvania\nCivilization VI ⇄ Strategia turowa 4X\nHades ⇄ Roguelike",
        matchPairs: [
          { left: "StarCraft II", right: "Strategia czasu rzeczywistego (RTS)" },
          { left: "Hollow Knight", right: "Metroidvania" },
          { left: "Civilization VI", right: "Strategia turowa 4X" },
          { left: "Hades", right: "Roguelike" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- SZCZĘŚCIE (colIdx: 1 — zapasowe pytania o grach losowych i prawdopodobieństwie) ---
      {
        id: "bk_szc_s1",
        category: "Szczęście",
        colIdx: 1,
        tier: "simple",
        question: "Ile oczek znajduje się łącznie na dwóch przeciwległych ściankach standardowej sześciennej kostki do gry?",
        answer: "7 (1+6, 2+5, 3+4)",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_szc_s2",
        category: "Szczęście",
        colIdx: 1,
        tier: "simple",
        question: "PRAWDA czy FAŁSZ: W standardowej talii do gry w pokera (bez jokerów) znajdują się 54 karty.",
        answer: "FAŁSZ — standardowa talia bez jokerów liczy dokładnie 52 karty (4 kolory po 13 kart)!",
        tfAnswer: "false",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_szc_h1",
        category: "Szczęście",
        colIdx: 1,
        tier: "hard",
        question: "Ile wynosi dokładnie prawdopodobieństwo wyrzucenia dwóch szóstek naraz przy rzucie dwiema uczciwymi kostkami sześciennymi?",
        answer: "1/36 (ok. 2,78%)",
        options: ["1/36", "1/18", "1/12", "1/6", "1/24"],
        correctOption: "A",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_szc_h2",
        category: "Szczęście",
        colIdx: 1,
        tier: "hard",
        question: "STRZAŁ W CEL: Ile pól z numerami (wliczając pojedyncze zero) posiada koło tradycyjnej ruletki europejskiej?",
        answer: "37 pól (liczby od 1 do 36 oraz zielone 0) • margines ±3",
        estimate: { target: 37, tolerance: 3, unit: "pól", min: 20, max: 60 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- HISTORIA I MITOLOGIA (colIdx: 2) ---
      {
        id: "bk_his_s1",
        category: "Historia i Mitologia",
        colIdx: 2,
        tier: "simple",
        question: "Jak nazywał się drewniany podstęp, dzięki któremu Grecy zdobyli oblegany gród Troję?",
        answer: "Koń trojański",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_his_s2",
        category: "Historia i Mitologia",
        colIdx: 2,
        tier: "simple",
        question: "PRAWDA czy FAŁSZ: Słynna bitwa pod Termopilami z udziałem spartańskiego króla Leonidasa rozegrała się podczas wojen punickich przeciwko Kartaginie.",
        answer: "FAŁSZ — bitwa pod Termopilami (480 r. p.n.e.) była starciem Greków z imperium perskim Kserksesa I!",
        tfAnswer: "false",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_his_h1",
        category: "Historia i Mitologia",
        colIdx: 2,
        tier: "hard",
        question: "Jak nazywał się w mitologii greckiej przewoźnik dusz zmarłych przez rzekę Styks (lub Acheron) do krainy Hadesu?",
        answer: "Charon",
        options: ["Cerber", "Orfeusz", "Tanatos", "Hermes", "Charon"],
        correctOption: "E",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_his_h2",
        category: "Historia i Mitologia",
        colIdx: 2,
        tier: "hard",
        question: "Połącz starożytną cywilizację ze słynną budowlą lub zabytkiem, który stworzyła!",
        answer: "Inkowie ⇄ Machu Picchu\nRzymianie ⇄ Koloseum\nGrecy ⇄ Partenon\nNabatejczycy ⇄ Petra",
        matchPairs: [
          { left: "Inkowie", right: "Machu Picchu" },
          { left: "Rzymianie", right: "Koloseum" },
          { left: "Grecy", right: "Partenon" },
          { left: "Nabatejczycy", right: "Petra" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_his_h3",
        category: "Historia i Mitologia",
        colIdx: 2,
        tier: "hard",
        question: "Ułóż te wielkie epoki dziejów ludzkości chronologicznie — od NAJSTARSZEJ do NAJNOWSZEJ!",
        answer: "1. Starożytność\n2. Średniowiecze\n3. Renesans\n4. Oświecenie",
        orderHint: "Od najstarszej do najnowszej epoki",
        orderItems: ["Starożytność", "Średniowiecze", "Renesans", "Oświecenie"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- KINO, SERIALE I MUZYKA (colIdx: 3) ---
      {
        id: "bk_kin_s1",
        category: "Kino, Seriale i Muzyka",
        colIdx: 3,
        tier: "simple",
        question: "Jak nazywa się żółta, animowana rodzina ze Springfield — bohaterowie jednego z najdłużej emitowanych seriali telewizyjnych w historii?",
        answer: "Simpsonowie (The Simpsons)",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_kin_s2",
        category: "Kino, Seriale i Muzyka",
        colIdx: 3,
        tier: "simple",
        question: "PRAWDA czy FAŁSZ: Zespół The Beatles pochodził z angielskiego miasta Liverpool.",
        answer: "PRAWDA — The Beatles powstali w Liverpoolu w 1960 roku!",
        tfAnswer: "true",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_kin_h1",
        category: "Kino, Seriale i Muzyka",
        colIdx: 3,
        tier: "hard",
        question: "Który zespół rockowy wydał w 1973 roku legendarny album „The Dark Side of the Moon” z okładką przedstawiającą pryzmat rozszczepiający światło?",
        answer: "Pink Floyd",
        options: ["Led Zeppelin", "Deep Purple", "Pink Floyd", "The Rolling Stones", "Black Sabbath"],
        correctOption: "C",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_kin_h2",
        category: "Kino, Seriale i Muzyka",
        colIdx: 3,
        tier: "hard",
        question: "Ułóż te głośne seriale telewizyjne chronologicznie — od NAJSTARSZEJ premiery pierwszego sezonu!",
        answer: "1. Rodzina Soprano (1999)\n2. Zagubieni / Lost (2004)\n3. Peaky Blinders (2013)\n4. Squid Game (2021)",
        orderHint: "Od najstarszej do najnowszej premiery serialu",
        orderItems: ["Rodzina Soprano", "Zagubieni (Lost)", "Peaky Blinders", "Squid Game"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_kin_h3",
        category: "Kino, Seriale i Muzyka",
        colIdx: 3,
        tier: "hard",
        question: "STRZAŁ W CEL: Ile minut trwa pierwsza część filmu „Ojciec chrzestny” (The Godfather) z 1972 roku?",
        answer: "175 minut (2 godz. 55 min) • margines ±18 min",
        estimate: { target: 175, tolerance: 18, unit: "min", min: 90, max: 250 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- GEOGRAFIA I ŚWIAT (colIdx: 4) ---
      {
        id: "bk_geo_s1",
        category: "Geografia i Świat",
        colIdx: 4,
        tier: "simple",
        question: "Jak nazywa się największa gorąca pustynia na Ziemi, położona w północnej Afryce?",
        answer: "Sahara",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_geo_s2",
        category: "Geografia i Świat",
        colIdx: 4,
        tier: "simple",
        question: "PRAWDA czy FAŁSZ: Paragwaj i Boliwia to jedyne dwa państwa śródlądowe w Ameryce Południowej.",
        answer: "PRAWDA — wszystkie pozostałe kraje Ameryki Południowej mają dostęp do oceanu!",
        tfAnswer: "true",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_geo_h1",
        category: "Geografia i Świat",
        colIdx: 4,
        tier: "hard",
        question: "Jaką nazwę nosi stolica Islandii — najbardziej na północ wysunięta stolica suwerennego państwa na świecie?",
        answer: "Reykjavik",
        options: ["Reykjavik", "Oslo", "Helsinki", "Nuuk", "Tallinn"],
        correctOption: "A",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_geo_h2",
        category: "Geografia i Świat",
        colIdx: 4,
        tier: "hard",
        question: "Połącz państwo z jego oficjalną stolicą!",
        answer: "Brazylia ⇄ Brasília\nPakistan ⇄ Islamabad\nNowa Zelandia ⇄ Wellington\nMaroko ⇄ Rabat",
        matchPairs: [
          { left: "Brazylia", right: "Brasília" },
          { left: "Pakistan", right: "Islamabad" },
          { left: "Nowa Zelandia", right: "Wellington" },
          { left: "Maroko", right: "Rabat" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_geo_h3",
        category: "Geografia i Świat",
        colIdx: 4,
        tier: "hard",
        question: "STRZAŁ W CEL: Ile metrów n.p.m. liczy Rysy — najwyższy szczyt położony w granicach Polski (wierzchołek północno-zachodni)?",
        answer: "2499 m n.p.m. • margines ±120 m",
        estimate: { target: 2499, tolerance: 120, unit: "m", min: 1500, max: 3500 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- TECHNOLOGIA I PRZYRODA (colIdx: 5) ---
      {
        id: "bk_tec_s1",
        category: "Technologia i Przyroda",
        colIdx: 5,
        tier: "simple",
        question: "Jak nazywa się proces, dzięki któremu rośliny wytwarzają związki organiczne i tlen przy użyciu światła słonecznego?",
        answer: "Fotosynteza",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_tec_s2",
        category: "Technologia i Przyroda",
        colIdx: 5,
        tier: "simple",
        question: "PRAWDA czy FAŁSZ: Nietoperze są całkowicie ślepe i posługują się wyłącznie echolokacją.",
        answer: "FAŁSZ — to popularny mit; wszystkie gatunki nietoperzy potrafią widzieć!",
        tfAnswer: "false",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_tec_h1",
        category: "Technologia i Przyroda",
        colIdx: 5,
        tier: "hard",
        question: "Kto w 1991 roku stworzył pierwszą wersję jądra systemu operacyjnego Linux?",
        answer: "Linus Torvalds",
        options: ["Richard Stallman", "Linus Torvalds", "Ken Thompson", "Dennis Ritchie", "Tim Berners-Lee"],
        correctOption: "B",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_tec_h2",
        category: "Technologia i Przyroda",
        colIdx: 5,
        tier: "hard",
        question: "Ułóż te jednostki pojemności danych cyfrowych od NAJMNIEJSZEJ do NAJWIĘKSZEJ!",
        answer: "1. Megabajt (MB)\n2. Terabajt (TB)\n3. Petabajt (PB)\n4. Eksabajt (EB)",
        orderHint: "Od najmniejszej do największej jednostki danych",
        orderItems: ["Megabajt (MB)", "Terabajt (TB)", "Petabajt (PB)", "Eksabajt (EB)"],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_tec_h3",
        category: "Technologia i Przyroda",
        colIdx: 5,
        tier: "hard",
        question: "STRZAŁ W CEL: Ile łącznie chromosomów znajduje się w pojedynczej prawidłowej komórce ciała człowieka?",
        answer: "46 chromosomów (23 pary) • margines ±4",
        estimate: { target: 46, tolerance: 4, unit: "chromosomów", min: 12, max: 90 },
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },

      // --- MATEMATYKA I FIZYKA (colIdx: 6) ---
      {
        id: "bk_mat_s1",
        category: "Matematyka i Fizyka",
        colIdx: 6,
        tier: "simple",
        question: "Ile wynosi pierwiastek sześcienny z liczby 27?",
        answer: "3 (bo 3 × 3 × 3 = 27)",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_mat_s2",
        category: "Matematyka i Fizyka",
        colIdx: 6,
        tier: "simple",
        question: "PRAWDA czy FAŁSZ: Suma dwóch dowolnych liczb nieparzystych jest zawsze liczbą parzystą.",
        answer: "PRAWDA — (2a + 1) + (2b + 1) = 2(a + b + 1), czyli zawsze liczba parzysta!",
        tfAnswer: "true",
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_mat_h1",
        category: "Matematyka i Fizyka",
        colIdx: 6,
        tier: "hard",
        question: "Jak nazywa się zjawisko ugięcia kierunku biegu światła przy przejściu z jednego ośrodka przezroczystego do drugiego o innej gęstości optycznej (np. z powietrza do wody)?",
        answer: "Refrakcja (załamanie światła)",
        options: ["Dyfrakcja", "Interferencja", "Polaryzacja", "Refrakcja (załamanie)", "Dyspersja"],
        correctOption: "D",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_mat_h2",
        category: "Matematyka i Fizyka",
        colIdx: 6,
        tier: "hard",
        question: "Połącz wybitnego matematyka lub fizyka z jego słynnym odkryciem lub pojęciem!",
        answer: "Johannes Kepler ⇄ Prawa ruchu planet po elipsach\nMichael Faraday ⇄ Zjawisko indukcji elektromagnetycznej\nLeonhard Euler ⇄ Teoria grafów (mosty królewieckie)\nNiels Bohr ⇄ Kwantowy model atomu wodoru",
        matchPairs: [
          { left: "Johannes Kepler", right: "Prawa ruchu planet po elipsach" },
          { left: "Michael Faraday", right: "Zjawisko indukcji elektromagnetycznej" },
          { left: "Leonhard Euler", right: "Teoria grafów (mosty królewieckie)" },
          { left: "Niels Bohr", right: "Kwantowy model atomu wodoru" }
        ],
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      },
      {
        id: "bk_mat_h3",
        category: "Matematyka i Fizyka",
        colIdx: 6,
        tier: "hard",
        question: "STRZAŁ W CEL: Ile wynosi w przybliżeniu wartość przyspieszenia grawitacyjnego na powierzchni Ziemi wyrażona w cm/s²?",
        answer: "ok. 981 cm/s² (9,81 m/s²) • margines ±70 cm/s²",
        estimate: { target: 981, tolerance: 70, unit: "cm/s²", min: 500, max: 1500 },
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
    schemaVersion: 8,
    // Punkty w zależności od tego, ile podpowiedzi odkryto (1, 2, 3 lub 4)
    pointsByRevealed: [40, 30, 20, 10],
    // Kara za błędny strzał = 50% aktualnej stawki (-20/-15/-10/-5) — zachęca do odważnego strzelania wcześnie!
    wrongPenaltyRatio: 0.5,
    rounds: [
      {
        id: "fc1",
        title: "Runda 1 — Gry",
        answer: "Tetris",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r01_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Powstała w połowie lat 80. na komputerze niezdolnym do wyświetlania grafiki, jej twórca przez lata nie zarobił na niej ani dolara, a nazwa łączy grecki liczebnik z jego ulubionym sportem.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r01_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r01_c4.jpg"
          }
        ]
      },
      {
        id: "fc2",
        title: "Runda 2 — Film",
        answer: "2001: Odyseja kosmiczna",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r02_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Reżyser pracował nad scenariuszem równolegle z powieściopisarzem oraz inżynierami agencji rządowej, a pierwsze i ostatnie dwadzieścia minut produkcji rozgrywa się bez ani jednego wypowiedzianego słowa.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r02_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r02_c4.jpg"
          }
        ]
      },
      {
        id: "fc3",
        title: "Runda 3 — Serial",
        answer: "Dom z papieru (La Casa de Papel)",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r03_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Produkcja była początkowo klapą oglądalnościową w rodzimej telewizji naziemnej, a globalny sukces wybuchł dopiero po zakupie praw przez serwis streamingowy i przemontowaniu odcinków na krótsze.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r03_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r03_c4.jpg"
          }
        ]
      },
      {
        id: "fc4",
        title: "Runda 4 — Zabytek / Architektura",
        answer: "Big Ben (Wieża Elżbiety)",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r04_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Powszechnie używane określenie dotyczy w rzeczywistości nie samej 96-metrowej budowli, lecz ważącego ponad 13 ton obiektu w jej wnętrzu, który pękł już dwa miesiące po oddaniu do użytku.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r04_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r04_c4.jpg"
          }
        ]
      },
      {
        id: "fc5",
        title: "Runda 5 — Historia / Kosmos",
        answer: "Sputnik 1",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r05_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Ważył zaledwie 83,6 kilograma, miał średnicę piłki plażowej i przez trzy tygodnie wysyłał prosty sygnał, który mogli odbierać amatorzy na całym świecie, wywołując ogromny szok polityczny.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r05_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r05_c4.jpg"
          }
        ]
      },
      {
        id: "fc6",
        title: "Runda 6 — Muzyka / Postać",
        answer: "Fryderyk Chopin",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r06_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Niemal połowę życia spędził na emigracji, zmagając się od młodości z ciężką chorobą płuc, a po jego śmierci jedno z naczyń z relikwią trafiło potajemnie przez granicę z powrotem do ojczyzny.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r06_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r06_c4.jpg"
          }
        ]
      },
      {
        id: "fc7",
        title: "Runda 7 — Wynalazek / Technika",
        answer: "Alfabet Morse'a",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r07_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Jego pomysłodawca był z zawodu malarzem portrecistą, a strukturę opracował tak, by najczęściej powtarzające się w języku angielskim znaki miały jak najkrótszą postać.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r07_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r07_c4.jpg"
          }
        ]
      },
      {
        id: "fc8",
        title: "Runda 8 — Geografia / Kultura",
        answer: "Szkocja (Dudy szkockie)",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r08_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Narodowym zwierzęciem tej krainy jest mityczny jednorożec, a jej niezwykle donośny tradycyjny atrybut przez pewien czas był prawnie klasyfikowany przez sąsiednie mocarstwo jako broń wojenna.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r08_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r08_c4.jpg"
          }
        ]
      },
      {
        id: "fc9",
        title: "Runda 9 — Transport / Historia",
        answer: "Lokomotywa parowa",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r09_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Na początku XIX wieku prasa i część lekarzy ostrzegali, że przemieszczanie się tym wynalazkiem z zawrotną wówczas prędkością 50 km/h pozbawi podróżnych możliwości oddychania.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r09_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r09_c4.jpg"
          }
        ]
      },
      {
        id: "fc10",
        title: "Runda 10 — Przyroda / Zwierzęta",
        answer: "Wilk",
        clues: [
          {
            label: "Podpowiedź #1",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r10_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Podczas długich nocnych wędrówek potrafi pokonać nawet 60 kilometrów, stawiając łapy precyzyjnie w śladach poprzednika, a jego donośny głos przy sprzyjającej pogodzie niesie się na kilkanaście kilometrów.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r10_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r10_c4.jpg"
          }
        ]
      },
      {
        id: "fc11",
        title: "Runda 11 — Zabytek / Świat",
        answer: "Statua Wolności",
        clues: [
          {
            label: "Podpowiedź #1 — Detal",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r11_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Przez pierwsze kilkanaście lat po odsłonięciu miała zupełnie inny, czerwonobrązowy kolor, a jej wewnętrzny stalowy szkielet zaprojektował słynny francuski inżynier od żelaznych konstrukcji.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Archiwum",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r11_c3.jpg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r11_c4.jpg"
          }
        ]
      },
      {
        id: "fc12",
        title: "Runda 12 — Muzyka / Klasyka",
        answer: "Antonio Vivaldi",
        clues: [
          {
            label: "Podpowiedź #1 — Detal",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r12_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Z powodu koloru włosów nazywano go w rodzinnym mieście „Rudym Księdzem”, a przez większość kariery uczył gry osierocone dziewczęta w weneckim przytułku.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r12_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r12_c4.jpg"
          }
        ]
      },
      {
        id: "fc13",
        title: "Runda 13 — Przyroda / Zwierzęta",
        answer: "Słoń afrykański",
        clues: [
          {
            label: "Podpowiedź #1 — Faktura",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r13_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Ciąża u tego gatunku trwa niemal dwa lata, a jako jeden z nielicznych ssaków potrafi rozpoznawać własne odbicie w lustrze oraz opłakiwać zmarłych członków grupy.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r13_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r13_c4.jpg"
          }
        ]
      },
      {
        id: "fc14",
        title: "Runda 14 — Technika / Morze",
        answer: "Okręt podwodny",
        clues: [
          {
            label: "Podpowiedź #1 — Wnętrze",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r14_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Pierwszą bojową jednostkę tego typu zbudowano już w XVIII wieku z drewna — napędzał ją ręcznie pojedynczy operator kręcący korbą w całkowitej ciemności.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r14_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r14_c4.jpg"
          }
        ]
      },
      {
        id: "fc15",
        title: "Runda 15 — Sztuka / Arcydzieło",
        answer: "Mona Lisa",
        clues: [
          {
            label: "Podpowiedź #1 — Tło",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r15_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Globalną sławę zdobyło dopiero w 1911 roku po zuchwałej kradzieży, o którą przez chwilę podejrzewano nawet młodego Pabla Picassa, a całość ma zaskakująco niewielkie wymiary — zaledwie 77 na 53 centymetry.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Fragment",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r15_c3.jpg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r15_c4.jpg"
          }
        ]
      },
      {
        id: "fc16",
        title: "Runda 16 — Geografia / Zabytek",
        answer: "Tadż Mahal",
        clues: [
          {
            label: "Podpowiedź #1 — Ornament",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r16_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Cztery narożne wieże tego kompleksu celowo wybudowano z minimalnym odchyleniem na zewnątrz, by w razie trzęsienia ziemi runęły z dala od głównego gmachu.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Architektura",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r16_c3.jpg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r16_c4.jpg"
          }
        ]
      },
      {
        id: "fc17",
        title: "Runda 17 — Nauka / Zjawisko",
        answer: "Zorza polarna",
        clues: [
          {
            label: "Podpowiedź #1 — Fragment",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r17_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Jej barwy zależą od wysokości i rodzaju pobudzanych atomów — na pułapie około 100 kilometrów dominuje jeden odcień, a znacznie wyżej pojawia się rzadki karmazyn.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Przyczyna",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r17_c3.jpg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r17_c4.jpg"
          }
        ]
      },
      {
        id: "fc18",
        title: "Runda 18 — Przyroda / Ptaki",
        answer: "Sowa (Puchacz)",
        clues: [
          {
            label: "Podpowiedź #1 — Zbliżenie",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r18_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Ma niesymetrycznie rozmieszczone kanały słuchowe — jeden położony wyżej od drugiego — co pozwala błyskawicznie określić dokładne położenie celu w pionie i poziomie nawet bez użycia wzroku.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Audio",
            type: "audio",
            content: "",
            mediaUrl: "assets/clues/v2_r18_c3.ogg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r18_c4.jpg"
          }
        ]
      },
      {
        id: "fc19",
        title: "Runda 19 — Gry / Łamigłówka",
        answer: "Kostka Rubika",
        clues: [
          {
            label: "Podpowiedź #1 — Wzór",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r19_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "Węgierski wykładowca architektury skonstruował ten przedmiot w 1974 roku wyłącznie jako pomoc dydaktyczną dla studentów — a kiedy sam go pierwszy raz pomieszał, powrót do stanu wyjściowego zajął mu cały miesiąc.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Detal",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r19_c3.jpg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r19_c4.jpg"
          }
        ]
      },
      {
        id: "fc20",
        title: "Runda 20 — Lotnictwo / Historia",
        answer: "Concorde",
        clues: [
          {
            label: "Podpowiedź #1 — Panel",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r20_c1.jpg"
          },
          {
            label: "Podpowiedź #2",
            type: "text",
            content: "W trakcie regularnej eksploatacji konstrukcja nagrzewała się od tarcia tak mocno, że wydłużała się o kilkanaście centymetrów, a dziób musiał mechanicznie opadać w dół, by załoga cokolwiek widziała przed sobą.",
            mediaUrl: ""
          },
          {
            label: "Podpowiedź #3 — Zjawisko",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r20_c3.jpg"
          },
          {
            label: "Podpowiedź #4 — Całość",
            type: "image",
            content: "",
            mediaUrl: "assets/clues/v2_r20_c4.jpg"
          }
        ]
      }
    ]
  },

  // ==========================================================================
  // GRA 5: LICYTACJA — POZIOM EKSPERT (18 nowych trudnych pytań + 10s młotek!)
  // Rozkład mechanik: 6× ABCD (5 opcji) • 4× Kolejnościowe (5 bloczków) • 4× Połącz w pary • 2× Strzał w cel • 2× Otwarte
  // ==========================================================================
  auction: {
    schemaVersion: 4,
    minBid: 5,
    timerSeconds: 10,
    startingChips: 200,
    chipsToPtsRate: 1,
    loanAmount: 100,
    loanFeePct: 15,
    maxLoansPerTeam: 2,
    categories: [
      {
        id: "a1",
        name: "Gry — Rekordy",
        icon: "🎯",
        question: "Która gra wideo z 2018 roku zdobyła główny tytuł Game of the Year na gali The Game Awards, pokonując m.in. Red Dead Redemption 2?",
        answer: "God of War (Santa Monica Studio, 2018)",
        options: [
          "Marvel's Spider-Man",
          "Monster Hunter: World",
          "Celeste",
          "God of War",
          "Assassin's Creed Odyssey"
        ],
        correctOption: "D"
      },
      {
        id: "a2",
        name: "Anime i Manga",
        icon: "🎯",
        question: "Jak nazywa się słynny film anime z 1988 roku w reżyserii Katsuhiro Otomo, rozgrywający się w cyberpunkowym Neo-Tokio roku 2019?",
        answer: "Akira (1988)",
        options: ["Ghost in the Shell", "Paprika", "Akira", "Perfect Blue", "Metropolis"],
        correctOption: "C"
      },
      {
        id: "a3",
        name: "Fizyka Współczesna",
        icon: "🎯",
        question: "Jaką nazwę nosi cząstka elementarna odkryta eksperymentalnie w 2012 roku w Wielkim Zderzaczu Hadronów (LHC) w CERN, odpowiedzialna za nadawanie masy innym cząstkom?",
        answer: "Bozon Higgsa (odkryty w CERN w lipcu 2012 roku)",
        options: ["Neutrino taonowe", "Gluon", "Kwark powabny", "Pozyton", "Bozon Higgsa"],
        correctOption: "E"
      },
      {
        id: "a4",
        name: "Historia Średniowiecza",
        icon: "🎯",
        question: "Który dokument podpisany przez króla Anglii Jana bez Ziemi w 1215 roku ograniczył władzę monarchy i stał się kamieniem węgielnym konstytucjonalizmu?",
        answer: "Wielka Karta Swobód (Magna Carta Libertatum, 1215)",
        options: [
          "Wielka Karta Swobód (Magna Carta)",
          "Deklaracja Praw Człowieka",
          "Pakt Mayflower",
          "Edykt nantejski",
          "Złota Bulla"
        ],
        correctOption: "A"
      },
      {
        id: "a5",
        name: "Chemia",
        icon: "🎯",
        question: "Który pierwiastek chemiczny jest jedynym metalem występującym w stanie ciekłym w temperaturze pokojowej (ok. 20°C)?",
        answer: "Rtęć (Hg — temperatura topnienia ok. -38,8°C)",
        options: ["Gal (Ga)", "Rtęć (Hg)", "Cez (Cs)", "Brom (Br)", "Kadm (Cd)"],
        correctOption: "B"
      },
      {
        id: "a6",
        name: "Literatura Światowa",
        icon: "🎯",
        question: "Kto jest autorem słynnej antyutopijnej powieści „Nowy wspaniały świat” (Brave New World) z 1932 roku?",
        answer: "Aldous Huxley (1932)",
        options: ["George Orwell", "Ray Bradbury", "H.G. Wells", "Aldous Huxley", "Jewgienij Zamiatin"],
        correctOption: "D"
      },
      {
        id: "a7",
        name: "Kontynenty",
        icon: "🎯",
        question: "Ułóż te pięć kontynentów od NAJWIĘKSZEGO do NAJMNIEJSZEGO pod względem całkowitej powierzchni!",
        answer: "1. Afryka (~30,4 mln km²)\n2. Ameryka Północna (~24,7 mln km²)\n3. Ameryka Południowa (~17,8 mln km²)\n4. Antarktyda (~14,2 mln km²)\n5. Europa (~10,2 mln km²)",
        orderHint: "Od największego do najmniejszego kontynentu",
        orderItems: ["Afryka", "Ameryka Północna", "Ameryka Południowa", "Antarktyda", "Europa"]
      },
      {
        id: "a8",
        name: "Astronomia",
        icon: "🎯",
        question: "Ułóż te pięć planet Układu Słonecznego od NAJWIĘKSZEJ do NAJMNIEJSZEJ pod względem średnicy!",
        answer: "1. Jowisz (~139 820 km)\n2. Saturn (~116 460 km)\n3. Neptun (~49 244 km)\n4. Ziemia (~12 742 km)\n5. Merkury (~4 879 km)",
        orderHint: "Od największej do najmniejszej średnicy planety",
        orderItems: ["Jowisz", "Saturn", "Neptun", "Ziemia", "Merkury"]
      },
      {
        id: "a9",
        name: "Kultura Cyfrowa",
        icon: "🎯",
        question: "Ułóż te globalne platformy społecznościowe i komunikatory chronologicznie — od NAJSTARSZEGO roku uruchomienia!",
        answer: "1. Facebook (2004)\n2. Twitter / X (2006)\n3. Instagram (2010)\n4. Discord (2015)\n5. TikTok (2016/2017)",
        orderHint: "Od najstarszej do najnowszej platformy",
        orderItems: ["Facebook", "Twitter (X)", "Instagram", "Discord", "TikTok"]
      },
      {
        id: "a10",
        name: "Nobliści z Polski",
        icon: "🎯",
        question: "Ułóż polskich laureatów Nagrody Nobla chronologicznie — od NAJWCZEŚNIEJSZEJ zdobytej nagrody!",
        answer: "1. Maria Skłodowska-Curie (1903 — fizyka, 1911 — chemia)\n2. Henryk Sienkiewicz (1905)\n3. Władysław Reymont (1924)\n4. Czesław Miłosz (1980)\n5. Olga Tokarczuk (2018)",
        orderHint: "Od najwcześniej do najpóźniej nagrodzonego laureata",
        orderItems: [
          "Maria Skłodowska-Curie",
          "Henryk Sienkiewicz",
          "Władysław Reymont",
          "Czesław Miłosz",
          "Olga Tokarczuk"
        ]
      },
      {
        id: "a11",
        name: "Sztuka i Malarstwo",
        icon: "🎯",
        question: "Połącz wybitnego malarza ze słynnym dziełem, które stworzył!",
        answer: "Vincent van Gogh ⇄ Gwiaździsta noc\nSalvador Dalí ⇄ Trwałość pamięci\nEdvard Munch ⇄ Krzyk\nJan Matejko ⇄ Stańczyk",
        matchPairs: [
          { left: "Vincent van Gogh", right: "Gwiaździsta noc" },
          { left: "Salvador Dalí", right: "Trwałość pamięci" },
          { left: "Edvard Munch", right: "Krzyk" },
          { left: "Jan Matejko", right: "Stańczyk" }
        ]
      },
      {
        id: "a12",
        name: "Kuchnie Świata",
        icon: "🎯",
        question: "Połącz tradycyjne danie z krajem, z którego pochodzi!",
        answer: "Paella ⇄ Hiszpania\nKimchi ⇄ Korea\nCeviche ⇄ Peru\nPho ⇄ Wietnam",
        matchPairs: [
          { left: "Paella", right: "Hiszpania" },
          { left: "Kimchi", right: "Korea" },
          { left: "Ceviche", right: "Peru" },
          { left: "Pho", right: "Wietnam" }
        ]
      },
      {
        id: "a13",
        name: "Medycyna i Odkrycia",
        icon: "🎯",
        question: "Połącz przełomowe odkrycie naukowe z badaczem, który go dokonał!",
        answer: "Penicylina ⇄ Alexander Fleming\nPromieniowanie X ⇄ Wilhelm Röntgen\nSzczepionka przeciw wściekliźnie ⇄ Ludwik Pasteur\nTeoria ewolucji przez dobór naturalny ⇄ Karol Darwin",
        matchPairs: [
          { left: "Penicylina", right: "Alexander Fleming" },
          { left: "Promieniowanie X", right: "Wilhelm Röntgen" },
          { left: "Szczepionka przeciw wściekliźnie", right: "Ludwik Pasteur" },
          { left: "Teoria ewolucji przez dobór naturalny", right: "Karol Darwin" }
        ]
      },
      {
        id: "a14",
        name: "Waluty Świata",
        icon: "🎯",
        question: "Połącz państwo z jego oficjalną walutą!",
        answer: "Tajlandia ⇄ Baht\nSzwajcaria ⇄ Frank\nIndie ⇄ Rupia\nWęgry ⇄ Forint",
        matchPairs: [
          { left: "Tajlandia", right: "Baht" },
          { left: "Szwajcaria", right: "Frank" },
          { left: "Indie", right: "Rupia" },
          { left: "Węgry", right: "Forint" }
        ]
      },
      {
        id: "a15",
        name: "Architektura i Ekstrema",
        icon: "🎯",
        question: "STRZAŁ W CEL: Ile metrów wysokości liczy najwyższy budynek świata — Burdż Chalifa w Dubaju?",
        answer: "828 m • margines ±45 m",
        estimate: { target: 828, tolerance: 45, unit: "m", min: 400, max: 1300 }
      },
      {
        id: "a16",
        name: "Sport Olimpijski",
        icon: "🎯",
        question: "STRZAŁ W CEL: W którym roku odbyły się pierwsze nowożytne letnie igrzyska olimpijskie w Atenach?",
        answer: "1896 rok • margines ±10 lat",
        estimate: { target: 1896, tolerance: 10, unit: "r.", min: 1840, max: 1950 }
      },
      {
        id: "a17",
        name: "Logika i Liczby",
        icon: "🎯",
        question: "Ile stopni wynosi suma kątów wewnętrznych w dowolnym sześciokącie wypukłym?",
        answer: "720° (wzór: (n − 2) × 180° = 4 × 180°)"
      },
      {
        id: "a18",
        name: "???",
        icon: "❓",
        question: "KATEGORIA TAJEMNICZA: Na turnieju szachowym gra 8 zawodników systemem „każdy z każdym” po jednej partii. Ile łącznie partii zostanie rozegranych w całym turnieju?",
        answer: "28 partii (wzór: 8 × 7 / 2 = 28)"
      }
    ]
  },

  // ==========================================================================
  // GRA 6: NUMERKI — WIELKI FINAŁ (25 kart PROCENTOWYCH — prawdziwy Game Changer!)
  // Rozkład: 7× Procentowe Plusy (+20%..+75%, x2) • 8× Procentowe Minusy (-15%..-50%, Prezenty +20%/+35%)
  //          7× Game-Changery / Swingi (Zamiana, Wyrównanie, Kradzież 15%/25%/35%, Extra +20%/+30%) • 3× Puste (0)
  // ==========================================================================
  numbersGame: {
    schemaVersion: 4,
    title: "NUMERKI — WIELKI FINAŁ",
    subtitle: "Ostatnia gra o wszystko — procentowe karty skalują się do wyników i mogą odwrócić cały mecz!",
    picksPerTeam: 4,
    tiles: [
      // --- 7× PROCENTOWE PLUSY ---
      { id: 1,  type: "pct_gain",  value: 20,  min: 60,  label: "+20% WYNIKU",        desc: "Zwiększa Twój obecny wynik o +20% (min. +60 PKT)!", icon: "📈" },
      { id: 2,  type: "pct_gain",  value: 25,  min: 80,  label: "+25% WYNIKU",        desc: "Solidny finałowy skok o +25% (min. +80 PKT)!", icon: "💰" },
      { id: 3,  type: "pct_gain",  value: 35,  min: 100, label: "+35% WYNIKU",        desc: "Mocne doładowanie konta o +35% (min. +100 PKT)!", icon: "💎" },
      { id: 4,  type: "pct_gain",  value: 40,  min: 120, label: "+40% WYNIKU",        desc: "Złota premia finałowa +40% (min. +120 PKT)!", icon: "🏆" },
      { id: 5,  type: "pct_gain",  value: 50,  min: 150, label: "+50% WYNIKU!",       desc: "Dodaje aż POŁOWĘ Twojego wyniku (min. +150 PKT)!", icon: "🔥" },
      { id: 6,  type: "pct_gain",  value: 75,  min: 220, label: "JACKPOT +75%!",      desc: "POTĘŻNY SKOK FINAŁOWY +75% (min. +220 PKT)!", icon: "👑" },
      { id: 7,  type: "double",    value: 2,   min: 150, label: "x2 DO WYNIKU!",      desc: "PODWAJA Twój aktualny wynik (min. +150 PKT)!", icon: "⚡" },

      // --- 8× PROCENTOWE MINUSY / PUŁAPKI ---
      { id: 8,  type: "pct_loss",  value: 15,  min: 50,  label: "-15% WYNIKU",        desc: "Bolesne potknięcie — tracisz 15% punktów (min. -50 PKT)!", icon: "🍌" },
      { id: 9,  type: "pct_loss",  value: 20,  min: 70,  label: "-20% WYNIKU",        desc: "Pułapka finałowa — tracisz 20% punktów (min. -70 PKT)!", icon: "💣" },
      { id: 10, type: "pct_loss",  value: 25,  min: 90,  label: "-25% WYNIKU",        desc: "Odbiera ćwierć Twojego dorobku (min. -90 PKT)!", icon: "💥" },
      { id: 11, type: "pct_loss",  value: 35,  min: 120, label: "-35% WYNIKU!",       desc: "Ciężki cios w tabeli — minus 35% (min. -120 PKT)!", icon: "☄️" },
      { id: 12, type: "pct_loss",  value: 45,  min: 150, isImpostor: true, label: "IMPOSTOR -45%!", desc: "Wyrzucony w kosmos! Tracisz aż 45% wyniku (min. -150 PKT)!", icon: "ඞ" },
      { id: 13, type: "halve",     value: 50,  min: 120, label: "CIĘCIE -50%!",       desc: "Odcina dokładnie POŁOWĘ Twoich punktów (min. -120 PKT)!", icon: "✂️" },
      { id: 14, type: "pct_gift",  value: 20,  min: 80,  label: "PREZENT +20%",       desc: "Ups! Oddajesz rywalom premię +20% puli lidera (min. +80 PKT)!", icon: "🎁" },
      { id: 15, type: "pct_gift",  value: 35,  min: 130, label: "WIELKI PREZENT +35%", desc: "Katastrofa! Dajesz rywalom aż +35% wyniku lidera (min. +130 PKT)!", icon: "🎁" },

      // --- 7× GAME-CHANGERY / SWINGI / EXTRA ---
      { id: 16, type: "swap",      value: 0,   label: "ZAMIANA PUNKTÓW!",   desc: "Drużyny zamieniają się CAŁYMI wynikami!", icon: "🔄" },
      { id: 17, type: "equalize",  value: 0,   label: "WYRÓWNANIE (REMIS)!", desc: "Ustawia obie drużyny na dokładną średnią obu wyników!", icon: "⚖️" },
      { id: 18, type: "pct_steal", value: 15,  min: 75,  label: "KRADZIEŻ 15%",       desc: "Kradniesz 15% punktów rywali i dodajesz sobie (min. 75 PKT)!", icon: "🦝" },
      { id: 19, type: "pct_steal", value: 25,  min: 110, label: "KRADZIEŻ 25%!",      desc: "Zabierasz ćwierć wyniku rywali i dopisujesz sobie (min. 110 PKT)!", icon: "🥷" },
      { id: 20, type: "pct_steal", value: 35,  min: 150, label: "WIELKI SKOK 35%!",   desc: "Kradniesz aż 35% punktów rywali — totalny zwrot akcji!", icon: "🏴‍☠️" },
      { id: 21, type: "pct_extra", value: 20,  min: 70,  label: "+20% & EXTRA RUCH",  desc: "Zgarniasz +20% wyniku i dobierasz dodatkowy numer z planszy!", icon: "🎲" },
      { id: 22, type: "pct_extra", value: 30,  min: 100, label: "+30% & EXTRA RUCH",  desc: "Zgarniasz +30% wyniku i dobierasz dodatkowy numer z planszy!", icon: "🃏" },

      // --- 3× PUSTE ---
      { id: 23, type: "empty",     value: 0,   label: "PUSTO (0)",          desc: "Nic tu nie ma... przynajmniej nie ma miny!", icon: "💨" },
      { id: 24, type: "empty",     value: 0,   label: "PUSTO (0)",          desc: "Tylko pajęczyny — 0 punktów.", icon: "🕸️" },
      { id: 25, type: "empty",     value: 0,   label: "PUSTO (0)",          desc: "Cisza przed burzą — 0 punktów.", icon: "🧊" }
    ]
  }
};
