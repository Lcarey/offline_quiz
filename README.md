# SciQuiz — Offline iPad PWA & Quiz Framework

A 100% offline-ready Progressive Web App (PWA) quiz application designed specifically for iPadOS, built for children and students to learn from science books and arbitrary study materials without needing Apple TestFlight, App Store approvals, or an internet connection.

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
├── manifest.json              # PWA manifest (display: standalone, theme colors, icons)
├── sw.js                      # Service Worker caching all assets for offline execution
├── serve.py                   # Local Wi-Fi launcher showing your iPad installation link
├── icons/
│   ├── icon-192.png           # PWA icon (192x192)
│   ├── icon-512.png           # PWA icon (512x512)
│   └── apple-touch-icon.png   # iOS home screen icon (180x180)
├── quizzes/
│   ├── index.json             # Quiz registry catalog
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

### Step 1: Start the Local Server on your Mac
In your terminal, run:
```bash
python3 serve.py
```
This prints the exact local IP URL, for example:
```
👉  http://192.168.1.45:8080/
```

### Step 2: Open Safari on the iPad
1. Connect the iPad to the **same home Wi-Fi network** as your Mac.
2. Open **Safari** on the iPad.
3. Type the URL printed by `serve.py` (e.g., `http://192.168.1.45:8080/`).

### Step 3: Add to Home Screen
1. In Safari, tap the **Share** button (the square with an arrow pointing upward ⬆️).
2. Scroll down and tap **"Add to Home Screen"**.
3. Tap **"Add"** in the top-right corner.

### Step 4: Done! Test 100% Offline
- You will now see the colorful **SciQuiz** icon on your son's iPad home screen.
- Tap it to launch: it opens full-screen like a native app.
- Turn on **Airplane Mode** on the iPad: the app, questions, hints, audio chimes, scoring, and confetti work completely offline!

> **Alternative Free Hosting**: If you don't want to run a local server each time you install on a new device, you can drag and drop this folder to [Cloudflare Pages](https://pages.cloudflare.com/) or [GitHub Pages](https://pages.github.com/) to get a permanent `https://your-name.github.io/offline_quiz` link.

---

## 🧬 Pre-Built Book Quizzes

Two comprehensive, age-appropriate quizzes are pre-loaded in the app, directly based on the books in `books/`:

### 1. *The Cartoon Guide to Physics* (by Larry Gonick & Art Huffman)
- **15 Questions** (8 Multiple Choice, 7 Fill-in-the-Blank)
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
- **15 Questions** (8 Multiple Choice, 7 Fill-in-the-Blank)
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
1. `multiple_choice`: 4 options, `answerIndex` (0 to 3), hint, and explanation.
2. `short_answer`: Fill-in-the-blank question with `acceptedAnswers` array, hint, and explanation.

### Intelligent Matching
The engine uses fuzzy normalization on student responses:
- **Case-insensitive**: `Inertia` == `inertia`
- **Article removal**: `the speed of light` == `speed of light` == `light`
- **Punctuation removal**: `G-G-T-A-C` == `GGTAC`
- **Trimmed spacing**: handles accidental trailing spaces from iPad on-screen keyboards.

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

Validate all quizzes:
```bash
python3 tools/quiz_creator.py validate-all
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
Register it by adding an entry to `quizzes/index.json`.

---

## 🏆 Features for Young Learners (< 13 Years Old)
- **Big Touch Targets**: Designed for thumbs and fingers on 10.2", 10.9", 11", and 12.9" iPads.
- **Immediate Feedback**: Instant visual confirmation and friendly explanations after every answer.
- **Streak Counter**: Animated flame badge encourages streaks of correct answers.
- **Review Missed Questions**: At the end of every quiz, students can review any questions they missed along with the correct answers and book references.
- **Audio Toggle**: Easy mute/unmute button in the top bar.
- **Best Scores Saved**: Keeps track of highest score and completion date for every quiz.
