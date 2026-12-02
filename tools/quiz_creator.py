#!/usr/bin/env python3
"""
Quiz Creator and Validator CLI for the Offline Quiz App.

Features:
  - Validate quiz JSON files against schema & structure rules.
  - Convert human-friendly Markdown/Text quiz notes into valid quiz JSON.
  - Register new quizzes into quizzes/index.json automatically.
  - Interactive test runner to preview quizzes in terminal.

Usage:
  python3 tools/quiz_creator.py validate quizzes/physics.json
  python3 tools/quiz_creator.py validate-all
  python3 tools/quiz_creator.py convert sample_notes.md -o quizzes/astronomy.json
  python3 tools/quiz_creator.py test quizzes/genetics.json
"""

import sys
import os
import json
import re
import argparse
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
QUIZZES_DIR = BASE_DIR / "quizzes"
INDEX_FILE = QUIZZES_DIR / "index.json"

def load_units():
    entries = json.loads((QUIZZES_DIR / "units.json").read_text())
    return {unit: (entry["dimension"], entry["factor"]) for entry in entries for unit in entry["units"]}


UNIT_TABLE = load_units()


def normalize_text(text: str, mode: str = "text"):
    value = ' '.join(text.strip().split())
    if mode == "caseSensitive":
        return value
    superscripts = str.maketrans("⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹", "-+0123456789")
    value = re.sub(r'[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+', lambda m: '^' + m[0].translate(superscripts), value)
    value = value.replace('−', '-').replace('–', '-')
    if mode == "quantity":
        match = re.fullmatch(r'([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(.*)', value)
        if match:
            unit = re.sub(r'\s*([/·^])\s*', r'\1', match[2])
            written = unit.lower()
            if written in UNIT_TABLE and re.fullmatch(r'[a-z]{3,}(?: [a-z]{2,})*', written):
                unit = written
            number = float(match[1])
            if unit in UNIT_TABLE:
                dimension, factor = UNIT_TABLE[unit]
                return "quantity", dimension, float(f"{number * factor:.13g}")
            return "literal", unit, number
        value = re.sub(r'^(the|a|an)\s+', '', value, flags=re.I)
        return value.lower() if re.fullmatch(r'[a-zA-Z ]{3,}', value) else value
    value = re.sub(r'^(the|a|an)\s+', '', value.lower())
    if re.search(r'\d', value):
        return re.sub(r'\s*([:/%.])\s*', r'\1', value)
    return ' '.join(re.sub(r'[^\w\s^-]|_', ' ', value).split())


def matches_answer(question, user_input):
    mode = question.get("matchMode", "text")
    value = normalize_text(user_input, mode)
    if not value:
        return False
    for answer in question["acceptedAnswers"]:
        symbol = (mode == "quantity" and re.fullmatch(r"[A-Za-zΩµμ]+", answer)
                  and (len(answer) <= 2 or re.search(r"[A-Z]", answer)))
        if symbol:
            if user_input.strip() == answer:
                return True
        elif value == normalize_text(answer, mode):
            return True
    return False


def validate_quiz(data: dict, filename: str = "") -> tuple[bool, list[str]]:
    def text(value):
        return isinstance(value, str) and bool(value.strip())

    if not isinstance(data, dict):
        return False, ["The quiz must be an object."]
    errors = [f"Add a nonempty {key}." for key in ("id", "title", "description") if not text(data.get(key))]
    for key in ("subtitle", "author", "icon", "color"):
        if key in data and not isinstance(data[key], str):
            errors.append(f"Use text for {key}.")
    questions = data.get("questions")
    if not isinstance(questions, list) or not questions:
        return False, errors + ["Add at least one question."]
    targets = {q["id"] for q in questions if isinstance(q, dict) and text(q.get("id")) and q.get("type") == "multiple_choice"}
    seen = set()
    for index, q in enumerate(questions, 1):
        label = f"Question {index}"
        if not isinstance(q, dict):
            errors.append(f"{label} must be an object.")
            continue
        if not text(q.get("id")) or q["id"] in seen:
            errors.append(f"{label} needs a unique, nonempty ID.")
        else:
            seen.add(q["id"])
        for key in ("question", "explanation"):
            if not text(q.get(key)):
                errors.append(f"{label} needs {key} text.")
        for key in ("hint", "chapter"):
            if key in q and not isinstance(q[key], str):
                errors.append(f"{label} needs text for {key}.")
        if "topic" in q and not text(q["topic"]):
            errors.append(f"{label} needs a nonempty topic.")
        if "recovery" in q and type(q["recovery"]) is not bool:
            errors.append(f"{label} needs a boolean recovery flag.")
        if q.get("recovery") and (not text(q.get("chapter")) or not text(q.get("topic"))):
            errors.append(f"{label} needs a chapter and topic for recovery.")
        if "diagram" in q and q["diagram"] not in ("electric-field", "pea-cross"):
            errors.append(f"{label} uses an unknown diagram.")
        options = q.get("options")
        count = len(options) if isinstance(options, list) else 0
        if q.get("type") == "multiple_choice":
            if count < 2 or not all(map(text, options)):
                errors.append(f"{label} needs at least two nonempty choices.")
            answer = q.get("answerIndex")
            if type(answer) is not int or not 0 <= answer < count:
                errors.append(f"{label} needs a correct option within its choices.")
        elif q.get("type") == "short_answer":
            answers = q.get("acceptedAnswers")
            if not isinstance(answers, list) or not answers or not all(map(text, answers)):
                errors.append(f"{label} needs at least one nonempty accepted answer.")
        else:
            errors.append(f"{label} needs a supported question type.")
        if "matchMode" in q and (q.get("type") != "short_answer" or q["matchMode"] not in ("text", "caseSensitive", "quantity")):
            errors.append(f"{label} has an invalid matchMode.")
        if "followUps" in q:
            if q.get("type") != "multiple_choice" or not isinstance(q["followUps"], list):
                errors.append(f"{label} needs a list of multiple-choice follow-ups.")
                continue
            choices = set()
            for f in q["followUps"]:
                choice = f.get("choice") if isinstance(f, dict) else None
                if (type(choice) is not int or not 0 <= choice < count or choice in choices
                        or choice == q.get("answerIndex") or not text(f.get("feedback"))
                        or ("reflection" in f and not text(f["reflection"]))
                        or not text(f.get("questionId")) or f["questionId"] not in targets or f["questionId"] == q.get("id")):
                    errors.append(f"{label} has an invalid follow-up.")
                else:
                    choices.add(choice)
    core_topics = {(q.get("chapter"), q.get("topic")) for q in questions
                   if isinstance(q, dict) and not q.get("recovery")
                   and text(q.get("chapter")) and text(q.get("topic"))}
    for index, q in enumerate(questions, 1):
        if isinstance(q, dict) and q.get("recovery") and text(q.get("chapter")) and text(q.get("topic")):
            if (q["chapter"], q["topic"]) not in core_topics:
                errors.append(f"Question {index} needs a main question with the same chapter and topic.")
    return not errors, errors


def cmd_validate(args):
    path = Path(args.file)
    if not path.is_file():
        print(f"❌ Error: File not found: {path}")
        sys.exit(1)
        
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except json.JSONDecodeError as e:
        print(f"❌ JSON Syntax Error in {path}: {e}")
        sys.exit(1)
        
    valid, errors = validate_quiz(data, str(path))
    if valid:
        print(f"✅ [VALID] {path.name}: {len(data['questions'])} questions (Title: '{data.get('title')}')")
    else:
        print(f"❌ [INVALID] {path.name} found {len(errors)} error(s):")
        for err in errors:
            print(f"   • {err}")
        sys.exit(1)

def catalog_counts(book):
    return {"questionCount": len(book["questions"]),
            "coreQuestionCount": sum(not q.get("recovery", False) for q in book["questions"]),
            "recoveryQuestionCount": sum(q.get("recovery", False) for q in book["questions"]),
            "chapters": list(dict.fromkeys(q.get("chapter") or "General" for q in book["questions"]))}


def refresh_catalog(args):
    catalog = json.loads(INDEX_FILE.read_text())
    for entry in catalog["quizzes"]:
        entry.update(catalog_counts(json.loads((BASE_DIR / entry["file"]).read_text())))
    INDEX_FILE.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n")
    print("Updated question counts and chapter lists.")


def cmd_validate_all(args):
    has_errors = False
    count = 0
    for p in sorted(QUIZZES_DIR.glob("*.json")):
        if p.name in ["schema.json", "index.json", "units.json"]:
            continue
        count += 1
        with open(p, "r", encoding="utf-8") as f:
            try:
                data = json.load(f)
                valid, errors = validate_quiz(data, str(p))
                if valid:
                    mc = sum(1 for q in data['questions'] if q['type'] == 'multiple_choice')
                    sa = sum(1 for q in data['questions'] if q['type'] == 'short_answer')
                    print(f"✅ {p.name:<18} | {len(data['questions']):>2} Qs ({mc} MC, {sa} Short Answer) | {data.get('title')}")
                else:
                    has_errors = True
                    print(f"❌ {p.name} INVALID:")
                    for err in errors:
                        print(f"   • {err}")
            except Exception as e:
                has_errors = True
                print(f"❌ {p.name}: {e}")
                
    for entry in json.loads(INDEX_FILE.read_text())["quizzes"]:
        expected = catalog_counts(json.loads((BASE_DIR / entry["file"]).read_text()))
        if any(entry.get(k) != v for k, v in expected.items()):
            print(f"Stale catalog entry for {entry['id']}. Run refresh-catalog.")
            has_errors = True
    if has_errors:
        sys.exit(1)
    else:
        print(f"\nAll {count} quiz files validated successfully!")

def parse_markdown_notes(content: str, default_id: str, default_title: str) -> dict:
    """
    Parses simple markdown note format into structured quiz JSON.
    Example Markdown:
    
    # Title: Intro to Cells
    # Description: Quick quiz about plant and animal cells
    # Icon: 🔬
    
    ---
    Q: Which organelle is called the powerhouse of the cell?
    * Mitochondria
    - Nucleus
    - Chloroplast
    - Ribosome
    Hint: It generates ATP energy!
    Exp: Mitochondria generate most of the chemical energy needed by cellular processes.
    Chapter: Cell Biology
    
    ---
    Q: In plant cells, photosynthesis takes place in the [chloroplast | chloroplasts].
    Hint: Contains green chlorophyll.
    Exp: Chloroplasts absorb sunlight and use it to produce sugars.
    Chapter: Photosynthesis
    """
    lines = content.splitlines()
    title = default_title
    desc = "A fun offline interactive quiz"
    icon = "📚"
    color = "#4F46E5"
    questions = []
    
    current_q = None
    q_index = 1
    
    def finalize_question():
        nonlocal current_q, q_index
        if not current_q:
            return
            
        # Determine question type
        if "acceptedAnswers" in current_q and current_q["acceptedAnswers"]:
            current_q["type"] = "short_answer"
        elif "options" in current_q and len(current_q["options"]) >= 2:
            current_q["type"] = "multiple_choice"
            if "answerIndex" not in current_q:
                current_q["answerIndex"] = 0
        else:
            # Skip incomplete
            current_q = None
            return

        if not current_q.get("explanation"):
            current_q["explanation"] = "Great job!"
        if not current_q.get("id"):
            current_q["id"] = f"q_{q_index:02d}"
            
        questions.append(current_q)
        q_index += 1
        current_q = None

    for raw_line in lines:
        line = raw_line.strip()
        if not line:
            continue
            
        if line.startswith("# Title:"):
            title = line.split(":", 1)[1].strip()
            continue
        elif line.startswith("# Description:"):
            desc = line.split(":", 1)[1].strip()
            continue
        elif line.startswith("# Icon:"):
            icon = line.split(":", 1)[1].strip()
            continue
        elif line.startswith("# Color:"):
            color = line.split(":", 1)[1].strip()
            continue

        if line == "---" or line.startswith("==="):
            finalize_question()
            continue

        # Question prompt
        if line.startswith("Q:") or line.startswith("Question:"):
            finalize_question()
            q_text = line.split(":", 1)[1].strip()
            current_q = {
                "question": q_text,
                "hint": "",
                "explanation": "",
                "chapter": "General"
            }
            # Check for bracketed fill-in-the-blank format: "Force equals [mass] times [acceleration]"
            brackets = re.findall(r'\[(.*?)\]', q_text)
            if brackets:
                # Fill in the blank
                blank_text = re.sub(r'\[(.*?)\]', '_______', q_text)
                current_q["question"] = blank_text
                current_q["acceptedAnswers"] = []
                for b in brackets:
                    variants = [v.strip() for v in b.split("|")]
                    current_q["acceptedAnswers"].extend(variants)
            continue

        if current_q is not None:
            if line.startswith("*"): # Correct choice in multiple choice
                choice_text = line[1:].strip()
                current_q.setdefault("options", [])
                current_q["answerIndex"] = len(current_q["options"])
                current_q["options"].append(choice_text)
            elif line.startswith("-") or line.startswith("•"): # Incorrect choice
                choice_text = line[1:].strip()
                current_q.setdefault("options", [])
                current_q["options"].append(choice_text)
            elif line.lower().startswith("hint:"):
                current_q["hint"] = line.split(":", 1)[1].strip()
            elif line.lower().startswith("exp:") or line.lower().startswith("explanation:"):
                current_q["explanation"] = line.split(":", 1)[1].strip()
            elif line.lower().startswith("chapter:"):
                current_q["chapter"] = line.split(":", 1)[1].strip()
            elif line.lower().startswith("ans:") or line.lower().startswith("answer:"):
                ans_str = line.split(":", 1)[1].strip()
                current_q.setdefault("acceptedAnswers", [])
                for a in ans_str.split("|"):
                    current_q["acceptedAnswers"].append(a.strip())

    finalize_question()

    return {
        "id": default_id,
        "title": title,
        "subtitle": "Interactive offline quiz",
        "author": "Custom Quiz",
        "icon": icon,
        "color": color,
        "description": desc,
        "questions": questions
    }

def cmd_convert(args):
    in_path = Path(args.input)
    if not in_path.is_file():
        print(f"❌ Input file not found: {in_path}")
        sys.exit(1)

    with open(in_path, "r", encoding="utf-8") as f:
        content = f.read()

    default_id = in_path.stem.lower().replace(" ", "_")
    quiz = parse_markdown_notes(content, default_id, in_path.stem.title())
    
    out_path = Path(args.output) if args.output else QUIZZES_DIR / f"{default_id}.json"
    valid, errors = validate_quiz(quiz, str(out_path))
    if not valid:
        print("❌ Warning: Generated quiz has validation issues:")
        for err in errors:
            print(f"   • {err}")
            
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(quiz, f, indent=2, ensure_ascii=False)
        
    print(f"🎉 Created quiz: {out_path} ({len(quiz['questions'])} questions)")

    # Optionally register into index.json
    if args.register:
        register_quiz(out_path, quiz)

def register_quiz(quiz_path: Path, quiz_data: dict):
    if not INDEX_FILE.exists():
        index_data = {"version": "1.0.0", "quizzes": []}
    else:
        with open(INDEX_FILE, "r", encoding="utf-8") as f:
            index_data = json.load(f)

    rel_file = f"quizzes/{quiz_path.name}"
    # Remove existing entry if any
    index_data["quizzes"] = [q for q in index_data["quizzes"] if q.get("id") != quiz_data["id"]]
    index_data["quizzes"].append({
        "id": quiz_data["id"],
        "file": rel_file,
        "title": quiz_data["title"],
        "subtitle": quiz_data.get("subtitle", ""),
        "author": quiz_data.get("author", "Custom"),
        "icon": quiz_data.get("icon", "📖"),
        "color": quiz_data.get("color", "#4F46E5"),
        **catalog_counts(quiz_data),
        "book": quiz_data.get("title")
    })

    with open(INDEX_FILE, "w", encoding="utf-8") as f:
        json.dump(index_data, f, indent=2)
    print(f"📌 Registered into {INDEX_FILE.name}!")

def cmd_test(args):
    path = Path(args.file)
    with open(path, "r", encoding="utf-8") as f:
        quiz = json.load(f)

    print("\n" + "="*50)
    print(f"🧠 TESTING QUIZ: {quiz['title']}")
    print(f"📖 {quiz['description']}")
    print("="*50 + "\n")

    score = 0
    total = len(quiz["questions"])

    for i, q in enumerate(quiz["questions"]):
        print(f"\nQuestion {i+1}/{total} [{q.get('chapter', 'General')}]:")
        print(f"❓ {q['question']}")
        if q.get("diagram") == "pea-cross":
            print("       A    a\n  A   AA   Aa\n  a   Aa   aa")
        elif q.get("diagram") == "electric-field":
            print("Equal-width regions with parallel rightward arrows. The arrows in A are spaced farther apart than in B.")

        if q["type"] == "multiple_choice":
            for idx, opt in enumerate(q["options"]):
                print(f"   [{idx+1}] {opt}")
            try:
                user_input = input("👉 Enter choice (1-4, or 'h' for hint, 'q' to quit): ").strip()
            except (KeyboardInterrupt, EOFError):
                break
            if user_input.lower() == 'q':
                break
            if user_input.lower() == 'h':
                print(f"💡 Hint: {q.get('hint', 'No hint available')}")
                try:
                    user_input = input("👉 Enter choice (1-4): ").strip()
                except (KeyboardInterrupt, EOFError):
                    break
            try:
                ans_idx = int(user_input) - 1
                if ans_idx == q["answerIndex"]:
                    print("✨ CORRECT! 🎉")
                    score += 1
                else:
                    correct_opt = q["options"][q["answerIndex"]]
                    print(f"❌ INCORRECT. Correct answer was: [{q['answerIndex']+1}] {correct_opt}")
            except ValueError:
                print("Invalid input.")

        elif q["type"] == "short_answer":
            try:
                user_ans = input("👉 Fill in the blank (or 'h' for hint, 'q' to quit): ").strip()
            except (KeyboardInterrupt, EOFError):
                break
            if user_ans.lower() == 'q':
                break
            if user_ans.lower() == 'h':
                print(f"💡 Hint: {q.get('hint', 'No hint available')}")
                try:
                    user_ans = input("👉 Fill in the blank: ").strip()
                except (KeyboardInterrupt, EOFError):
                    break

            if matches_answer(q, user_ans):
                print("✨ CORRECT! 🎉")
                score += 1
            else:
                print(f"❌ INCORRECT. Expected: {', '.join(q['acceptedAnswers'])}")

        print(f"💬 Explanation: {q['explanation']}\n")

    print("="*50)
    print(f"🏁 Final Score: {score}/{total} ({round((score/total)*100 if total else 0)}%)")
    print("="*50 + "\n")

def main():
    parser = argparse.ArgumentParser(description="Quiz Framework Creator and Validator")
    subparsers = parser.add_subparsers(dest="command", required=True)

    val_parser = subparsers.add_parser("validate", help="Validate a quiz JSON file")
    val_parser.add_argument("file", help="Path to quiz JSON file")
    val_parser.set_defaults(func=cmd_validate)

    val_all_parser = subparsers.add_parser("validate-all", help="Validate all quizzes in quizzes/")
    val_all_parser.set_defaults(func=cmd_validate_all)

    conv_parser = subparsers.add_parser("convert", help="Convert markdown notes into quiz JSON")
    conv_parser.add_argument("input", help="Path to markdown/text notes")
    conv_parser.add_argument("-o", "--output", help="Output JSON path")
    conv_parser.add_argument("--register", action="store_true", help="Add to quizzes/index.json registry")
    conv_parser.set_defaults(func=cmd_convert)

    subparsers.add_parser('refresh-catalog', help='Refresh book counts and chapters').set_defaults(func=refresh_catalog)

    test_parser = subparsers.add_parser("test", help="Test quiz interactively in terminal")
    test_parser.add_argument("file", help="Path to quiz JSON file")
    test_parser.set_defaults(func=cmd_test)

    args = parser.parse_args()
    args.func(args)

if __name__ == "__main__":
    main()
