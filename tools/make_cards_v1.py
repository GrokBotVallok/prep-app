#!/usr/bin/env python3
"""One-off draft generator for src/data/cards.json (iteration 1).

Reads the local Markdown copies of the 6 docs and writes:
  tools/drafts/cards.draft.json  - draft in the cards.json format
  tools/drafts/cards-review.txt  - plain-text preview for the user's phone
Bullets "- Question? — Answer" become complete cards; bullets without an answer
get answer "" and must be filled in by hand (validateCards rejects empty answers).

Usage:
  python3 tools/make_cards_v1.py [DOCS_DIR]          # generate the draft + preview
  python3 tools/make_cards_v1.py --preview FILE.json  # rebuild the preview from an edited file
"""
import json
import pathlib
import re
import sys

OUT = pathlib.Path(__file__).resolve().parent / "drafts"

TOPICS = [
    ("core-java", "Core Java + Concurrency", "01_Core_Java_Concurrency.md", "Главное, что говорить на собесе"),
    ("spring", "Spring + Архитектура", "02_Spring_Architecture.md", "Главное на собесе"),
    ("databases", "Базы данных", "03_Databases.md", "Дополнительно на собесе"),
    ("algorithms", "Домен и алгоритмы", "04_Domain_Algorithms.md", "Главное на собесе"),
    ("system-design", "Системный дизайн", "05_System_Design.md", "Типичные вопросы на собесе (и короткие ответы)"),
    ("practice", "Практические задачи", "06_Practical_Tasks.md", "Типичные вопросы на практике (и короткие ответы)"),
]


def section_bullets(md: str, heading: str) -> list[str]:
    bullets, inside = [], False
    for line in md.splitlines():
        if line.startswith("## "):
            inside = line[3:].strip() == heading
            continue
        if line.startswith("# "):
            inside = False
        if inside and line.startswith("- "):
            bullets.append(line[2:].strip())
    return bullets


def preview_lines(data: dict) -> list[str]:
    titles = {t["id"]: t["title"] for t in data["topics"]}
    lines, current = [], None
    for c in data["cards"]:
        if c["topic"] != current:
            current = c["topic"]
            lines += ["", f"=== {titles.get(current, current)} ==="]
        lines.append(f"[{c['id']}] В: {c['question']}")
        lines.append(f"    О: {c['answer'] or '(ответ впишу вручную из раздела дока)'}")
    return lines[1:]


def preview(path: pathlib.Path) -> int:
    data = json.loads(path.read_text(encoding="utf-8"))
    OUT.mkdir(exist_ok=True)
    (OUT / "cards-review.txt").write_text("\n".join(preview_lines(data)) + "\n", encoding="utf-8")
    empty = sum(1 for c in data["cards"] if not c["answer"].strip())
    print(f"preview: {len(data['cards'])} cards, {empty} without answers -> {OUT / 'cards-review.txt'}")
    return 0


def main() -> int:
    if len(sys.argv) == 3 and sys.argv[1] == "--preview":
        return preview(pathlib.Path(sys.argv[2]))
    src = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/workspace/transport-review/fixed")
    topics, cards = [], []
    for topic_id, title, filename, heading in TOPICS:
        md = (src / filename).read_text(encoding="utf-8")
        bullets = section_bullets(md, heading)
        if not bullets:
            print(f"ERROR: {filename}: section '{heading}' not found or empty", file=sys.stderr)
            return 2
        topics.append({"id": topic_id, "title": title})
        for n, text in enumerate(bullets, start=1):
            m = re.match(r"^(.*?\?)\s+—\s+(.*)$", text)
            question, answer = (m.group(1), m.group(2)) if m else (text, "")
            cards.append({"id": f"{topic_id}/q{n:02d}", "topic": topic_id, "question": question, "answer": answer})
        print(f"{topic_id}: {len(bullets)} cards, {sum(1 for c in cards if c['topic'] == topic_id and c['answer'])} with answers")
    data = {"version": 1, "topics": topics, "cards": cards}
    OUT.mkdir(exist_ok=True)
    draft = OUT / "cards.draft.json"
    draft.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"total: {len(cards)} cards -> {draft}")
    return preview(draft)


if __name__ == "__main__":
    sys.exit(main())
