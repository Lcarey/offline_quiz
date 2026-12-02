# SciQuiz — Offline iPad PWA & Quiz Framework

SciQuiz is hosted on GitHub Pages. Open it once online to download the two science books, then use it on the same device offline. [Open SciQuiz](https://lcarey.github.io/offline_quiz/)

---

## 💡 Why PWA for iPad (Under 13 / No TestFlight)?

Apple restricts TestFlight accounts for children under 13 due to Apple ID child account policies. A **Progressive Web App (PWA)** solves this cleanly:

- **No TestFlight or Apple Developer Account Required**: Uses Safari's native **"Add to Home Screen"** feature.
- **Standalone App Experience**: Runs in full-screen standalone mode without Safari's browser address bar, back buttons, or tabs—it feels like a native iPad app.
- **100% Offline Capability**: Once cached via the Service Worker (`sw.js`) and CacheStorage API, the iPad can be in **Airplane Mode** or taken on road trips without Wi-Fi.
- **Synthesized Audio & Animations**: Built-in Web Audio API synthesizes pleasant chime chords, clicks, and celebratory victory fanfare completely offline with zero audio file downloads. Pure canvas confetti delivers smooth 60fps animations.

---

## 📁 Project Directory Structure

```text
offline_quiz/
├── index.html                 # Main PWA application
├── style.css                  # iPad-optimized touch UI & responsive design
├── app.js                     # Quiz engine, offline Web Audio, canvas confetti, local storage
├── quiz-rules.js              # Browser grading and import validation
├── diagrams/                 # Offline quiz illustrations
├── manifest.json              # PWA manifest (display: standalone, theme colors, icons)
├── sw.js                      # Service Worker caching all assets for offline execution
├── serve.py                   # Development server for local previews
├── icons/
│   ├── icon-192.png           # PWA icon (192x192)
│   ├── icon-512.png           # PWA icon (512x512)
│   └── apple-touch-icon.png   # iOS home screen icon (180x180)
├── quizzes/
│   ├── index.json             # Quiz registry catalog
│   ├── units.json             # Shared units for browser and CLI grading
│   ├── schema.json            # JSON schema definition for all quizzes
│   ├── physics.json           # Comprehensive quiz: The Cartoon Guide to Physics
│   └── genetics.json          # Comprehensive quiz: The Cartoon Guide to Genetics
├── tools/
│   ├── quiz_creator.py        # CLI for validating, converting notes, and testing quizzes
│   └── generate_icons.py      # Icon generator script using PIL
└── books/
    ├── The cartoon guide to physics ... (epub & pdf)
    └── genetics-gonnick ... (epub & pdf)
```

---

## 🚀 How to Install on your Son's iPad (Step-by-Step)

1. Open [SciQuiz on GitHub Pages](https://lcarey.github.io/offline_quiz/) in iPad Safari while connected to the internet.
2. Tap **Share**, then **Add to Home Screen**.
3. Open the Home Screen app while online and wait for **Offline Ready**. Turn on Airplane Mode and open either book to check the installation.

For local development, run `python3 serve.py` and open `http://localhost:8080/` on the same computer. A plain HTTP LAN address provides an online preview. Use the hosted HTTPS link for iPad installation.

---

## 🧬 Pre-Built Book Quizzes

Two comprehensive, age-appropriate quizzes are pre-loaded in the app, directly based on the books in `books/`:

### 1. *The Cartoon Guide to Physics* (by Larry Gonick & Art Huffman)
- **360 main questions across 24 chapters**, plus **1,080 topic recovery questions** (45 extra per chapter).
- **Topics**:
  - Galileo's inclined planes and "diluting gravity"
  - Inertia and Newton's First Law
  - Force = Mass × Acceleration ($F = ma$)
  - Mass vs. Weight (kg vs. Newtons on Earth vs. Moon)
  - Projectile motion (the monkey and the dart)
  - Action and Reaction (Newton's 3rd Law, rocket propulsion in space)
  - Momentum ($p = mv$) and conservation of momentum
  - Potential Energy vs. Kinetic Energy (roller coasters)
  - Atomic charge: Protons and electrons
  - Coulomb's inverse-square law
  - Ohm's Law and electrical resistance ($V = IR$)
  - Oersted's discovery of electromagnetism
  - Maxwell's electromagnetic wave theory of light

### 2. *The Cartoon Guide to Genetics* (by Larry Gonick & Mark Wheelis)
- **195 main questions across 13 chapters**, plus **585 topic recovery questions** (45 extra per chapter).
- **Topics**:
  - Gregor Mendel's monastery garden and pea plants (*Pisum sativum*)
  - Dominant vs. Recessive traits
  - The Mendelian 3:1 ratio in the F2 generation
  - Alleles: variations of genes
  - Genotype (code) vs. Phenotype (physical appearance)
  - Meiosis: reduction cell division for gametes
  - Thomas Hunt Morgan's fruit flies (*Drosophila melanogaster*)
  - Watson, Crick, and Rosalind Franklin's Double Helix
  - Chargaff's base-pairing rules (Adenine with Thymine, Cytosine with Guanine)
  - Messenger RNA (mRNA) transcription
  - Amino acid building blocks of proteins
  - Triplet codons (3-letter genetic words)
  - Genetic mutations and changes in DNA
  - Restriction enzymes as molecular scissors in biotechnology

---

## 🛠️ The Quiz Framework: Adding Quizzes from Any Book

The framework supports two core question types:
1. `multiple_choice` uses at least two choices and a zero-based `answerIndex`.
2. `short_answer` uses a nonempty `acceptedAnswers` list. Every question has a unique string `id`, a prompt, and an offline `explanation`. Use a hint to suggest a reasoning step before revealing the solution.

### Grading and illustrations

Word answers use case-insensitive matching and ignore leading articles. Add `"matchMode": "caseSensitive"` when capitalization conveys meaning, such as `aa` in a pea cross. Use `"matchMode": "quantity"` for signed measurements and case-sensitive unit symbols. Decimal forms and superscript powers are normalized. The shared `quizzes/units.json` table converts compatible units. For example, `6 m/s`, `600 cm/s`, and `21.6 km/h` all match a key of `6 m/s`. List additional accepted spellings in `acceptedAnswers`. Include a bare number when the prompt supplies the unit and you want to accept it.

Set `diagram` to `electric-field` or `pea-cross` to show a bundled illustration with a text description. To respond to a particular misconception, attach a `followUps` array to a multiple-choice question. Each entry specifies the zero-based wrong `choice`, targeted `feedback`, and the `questionId` of another multiple-choice item in the same book. An optional `reflection` asks the learner to explain their reasoning before uncovering the worked answer. Follow-ups are unscored. See `phys_29` and `gen_52` for examples.

### Perfect scores through topic recovery

Each bundled chapter starts with its original 15 questions. A mistake adds a requirement to answer **two extra questions correctly on the same chapter topic**. Recovery questions appear after the main questions, drawn from the chapter's separate pool of 45. A wrong recovery answer adds two more required correct answers; it does not remove a previous correct answer. Correct main answers and answers on other topics do not satisfy recovery requirements. Fresh recovery questions are used before recycling the least-used questions if a topic's pool runs out.

When all recovery requirements are met, missed main questions earn full credit: the chapter can finish at **15/15 (100%)**. The result still shows the original mistakes, the number of recovery answers, and the actual count of correct responses. **Hints never reduce the score or add recovery questions.** The answer log, current recovery question and open hint are saved for resuming, including offline.

To author a recovery pool, add a nonempty `topic` to related main questions, and mark additional questions with `"recovery": true` plus the same `chapter` and `topic`. Reserved questions stay out of initial chapter quizzes and fresh Quick Mix selections. Imported quizzes without recovery pools keep ordinary scoring. Dedicated missed-question practice and optional misconception follow-ups remain unscored toward chapter bests.

The authored situations and worked numeric examples live in `tools/generate_recovery.py`. To rebuild the bundled pools:

```bash
python3 tools/generate_recovery.py
python3 tools/quiz_creator.py refresh-catalog
python3 tools/quiz_creator.py validate-all
node --test tests/quiz-rules.test.cjs
```

The generator preserves all main question IDs and produces deterministic recovery IDs. Supporting references for the science include [NHGRI's genetics glossary](https://www.genome.gov/genetics-glossary), [NCBI's molecular biology glossary](https://www.ncbi.nlm.nih.gov/books/NBK21052/), and [OpenStax's treatment of induction and generators](https://openstax.org/books/college-physics-2e/pages/23-5-electric-generators).

For the optional browser checks, run `python3 serve.py`, install Playwright outside the repository with `npm install --prefix /tmp/sciquiz-browser-check playwright`, then run `NODE_PATH=/tmp/sciquiz-browser-check/node_modules node tests/recovery.browser.cjs`. These checks use installed Chrome and exercise hints, recovery mistakes, reloads, retakes, older saved runs and offline completion. `QUIZ_URL` can select another local port.

---

### Option A: Use the CLI Tool (`tools/quiz_creator.py`)

You can write questions in a simple Markdown text file:

```markdown
# Title: Astronomy and Space
# Description: Solar system, stars, and galaxies
# Icon: 🪐

---
Q: Which planet is known as the Red Planet?
* Mars
- Venus
- Jupiter
- Saturn
Hint: Fourth rock from the Sun.
Exp: Mars appears red due to iron oxide rust covering its surface!
Chapter: The Solar System

---
Q: A star collapses into a region of space where gravity is so strong that even light cannot escape: a [black hole].
Hint: Einstein's General Relativity predicted these.
Exp: Inside the event horizon of a black hole, the escape velocity exceeds the speed of light.
Chapter: Stellar Evolution
```

Convert and register it into the app in one command:
```bash
python3 tools/quiz_creator.py convert my_notes.md --register
```

Validate all quizzes and run the browser/CLI grading regression checks:
```bash
python3 tools/quiz_creator.py validate-all
node --test tests/quiz-rules.test.cjs
```

Test a quiz interactively in the terminal:
```bash
python3 tools/quiz_creator.py test quizzes/physics.json
```

---

### Option B: Add Directly Inside the iPad Web App
1. On the iPad, open SciQuiz.
2. Tap **"➕ Add or Import New Quiz"**.
3. Either tap to select a `.json` quiz file, or paste your JSON directly into the text box.
4. Tap **Import**: the quiz is saved into the iPad's `localStorage` and appears immediately in the Quiz Hub!

---

### Option C: Manual JSON Format
Create a file `quizzes/my_quiz.json`:
```json
{
  "id": "solar_system",
  "title": "The Solar System",
  "subtitle": "Planets, Moons, and Asteroids",
  "author": "Dad",
  "icon": "🪐",
  "color": "#F59E0B",
  "description": "Explore the wonders of our solar neighborhood!",
  "questions": [
    {
      "id": "q1",
      "type": "multiple_choice",
      "chapter": "Inner Planets",
      "question": "Which planet is closest to the Sun?",
      "options": ["Mercury", "Venus", "Earth", "Mars"],
      "answerIndex": 0,
      "hint": "Named after the swift Roman messenger god.",
      "explanation": "Mercury orbits closest to the Sun, completing a year in just 88 Earth days!"
    },
    {
      "id": "q2",
      "type": "short_answer",
      "chapter": "Gas Giants",
      "question": "The largest planet in our solar system is _______.",
      "acceptedAnswers": ["Jupiter"],
      "hint": "Famous for its Great Red Spot storm.",
      "explanation": "Jupiter has more mass than all other solar system planets combined!"
    }
  ]
}
```
Register the book in `quizzes/index.json`, run `python3 tools/quiz_creator.py refresh-catalog`, and add its JSON path to the service worker precache so the book opens offline on first use.

---

## 🏆 Features for Young Learners (< 13 Years Old)
- **Big Touch Targets**: Designed for thumbs and fingers on 10.2", 10.9", 11", and 12.9" iPads.
- **Immediate Feedback**: Instant visual confirmation and friendly explanations after every answer.
- **Streak Counter**: Animated flame badge encourages streaks of correct answers.
- **Review Missed Questions**: After a quiz, compare your answers with the explanations and practice up to five missed questions. Misses are due again after one day. Later Quick Mix rounds prioritize up to three due items. Correct answers on due reviews move to three days, then seven days, then leave the review list.
- **Audio Toggle**: Easy mute/unmute button in the top bar.
- **Best Scores Saved**: Keeps track of highest score and completion date for every quiz.
- **Recoverable Perfect Scores**: Two correct topic recovery answers per mistake can restore full credit, with free hints throughout.

Quiz progress is saved on this device. Tap a book to resume its most recent unfinished chapter, Quick Mix, or practice round at the same question, with your answers and feedback restored. Between chapters, tapping the book starts the first unfinished chapter in book order. Use **All chapters** to pick a different chapter. Each book card shows completed and mastered chapters. A chapter is mastered at 80% or higher. Review rounds and optional follow-ups do not change chapter best scores.

The home screen footer shows **Last synced online** (the last successful download or server check with a complete offline cache) and **Software last updated** (the release date of the software currently loaded). Dates include the device's local time zone and remain visible offline. A failed connection never advances the sync time. Opening or returning to the app online checks for software updates; a downloaded update reloads the home screen automatically. During a quiz it waits until you return home, preserving saved progress. An installation running a version from before this automatic-reload feature may need to be reopened once after the new version downloads.

For every future release, update both `release.json` (a new version and UTC release timestamp) and the matching `CACHE_NAME` in `sw.js`. Keep `release.json` in the precache. Verify update behavior with `NODE_PATH=/tmp/sciquiz-browser-check/node_modules node tests/updates.browser.cjs`; the test starts its own local server under `/offline_quiz/` and simulates online, offline, failed sync and software upgrades.
