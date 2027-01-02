from .common import *

@router.get("/export/obsidian")
def export_obsidian(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """A vault folder: one Markdown note per topic plus an index note."""
    now = utcnow()
    lang = _lang(current)
    tr = translator(current)
    states = _states(db, current, now)
    sec = _SECTION[lang]
    files: dict[str, str] = {}
    index_lines = ["---", "tags:", "  - astra", "---", "", "# Astra", ""]
    has_topics = False
    for subject in _tree(db, current, tr):
        folder = _clean(subject["title"])
        index_lines += [f"## {subject['title']}", ""]
        for number, topic in enumerate(subject["topics"], start=1):
            has_topics = True
            base = f"{number:02d} {_clean(topic['title'])}"
            path = f"Astra/{folder}/{base}.md"
            files[path] = _topic_markdown(subject["title"], topic, states, lang, frontmatter=True)
            count = len(_topic_skills(topic))
            index_lines.append(f"- [[{base}|{_clean(topic['title'])}]] · {sec['skills'].lower()}: {count}")
        index_lines.append("")
    if not has_topics:
        index_lines += ["Add subjects in Astra to get notes here." if lang == "en" else "Добавь предметы в Astra, чтобы здесь появились заметки.", ""]
    files["Astra/Astra.md"] = "\n".join(index_lines).rstrip() + "\n"
    return _zip_response(files, "astra-obsidian.zip")


@router.get("/export/notion")
def export_notion(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Notion import: Markdown pages for topics and a CSV table of skills."""
    now = utcnow()
    lang = _lang(current)
    tr = translator(current)
    states = _states(db, current, now)
    sec = _SECTION[lang]
    labels = _STATUS[lang]
    files: dict[str, str] = {}
    table = io.StringIO()
    writer = csv.writer(table, lineterminator="\n")
    header = (
        ["Subject", "Topic", "Skill", "Status", "Estimate", "Attempts"]
        if lang == "en"
        else ["Предмет", "Тема", "Навык", "Статус", "Оценка", "Попыток"]
    )
    writer.writerow(header)
    for subject in _tree(db, current, tr):
        for topic in subject["topics"]:
            markdown = _topic_markdown(subject["title"], topic, states, lang, frontmatter=False)
            path = f"Astra Notion/{_clean(subject['title'])} — {_clean(topic['title'])}.md"
            files[path] = markdown
            for concept in topic["concepts"]:
                for group in concept["groups"]:
                    for skill in group["skills"]:
                        state = states.get(skill["id"])
                        writer.writerow(
                            [
                                subject["title"],
                                topic["title"],
                                skill["title"],
                                labels[state["status"]] if state else labels["UNASSESSED"],
                                f"{round(state['mastery'] * 100)}%" if state and state["mastery"] is not None else "",
                                state["attempts"] if state else 0,
                            ]
                        )
    files[f"Astra Notion/{sec['skills']}.csv"] = "\ufeff" + table.getvalue()
    return _zip_response(files, "astra-notion.zip")


@router.get("/export/anki")
def export_anki(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Flashcards as tab-separated text for Anki (File > Import)."""
    tr = translator(current)
    # Verified tasks plus the learner's own tasks. Tasks of other learners stay private.
    questions = list(
        db.execute(select(Question).where(AVAILABLE_FILTER(current)).order_by(Question.id)).scalars()
    )
    lines = ["#separator:tab", "#html:true", "#tags column:3", "#columns:Front\tBack\tTags"]

    ids = [q.id for q in questions]
    mapping_rows = db.execute(
        select(QuestionSkill.question_id, Topic.slug, Topic.title, Skill.slug, Skill.title)
        .join(Skill, Skill.id == QuestionSkill.skill_id)
        .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
        .join(Concept, Concept.id == SkillGroup.concept_id)
        .join(Topic, Topic.id == Concept.topic_id)
        .join(Subject, Subject.id == Topic.subject_id)
        .where(QuestionSkill.question_id.in_(ids), accessible_subject_filter(current.id))
        .order_by(QuestionSkill.is_primary.desc(), QuestionSkill.weight.desc())
    ).all()
    tags_by_question: dict[int, list[str]] = {}
    for qid, topic_slug, topic_title, skill_slug, skill_title in mapping_rows:
        tags = tags_by_question.setdefault(qid, ["astra"])
        topic_tag = _tag(topic_slug or topic_title)
        if topic_tag not in tags:
            tags.append(topic_tag)
        if len(tags) < 3:
            skill_tag = _tag(skill_slug or skill_title)
            if skill_tag not in tags:
                tags.append(skill_tag)

    for question in questions:
        tags = tags_by_question.get(question.id)
        if not tags:
            continue
        loc = tr.question(question)
        prompt = (loc["prompt"] or "").replace("\t", " ").strip()
        answer = correct_answer_text(question, tr).strip()
        explanation = (loc.get("explanation") or "").strip()
        back_parts = [f"<b>{html.escape(answer)}</b>"] if answer else []
        if explanation:
            back_parts.append(html.escape(explanation).replace("\n", "<br>"))
        if not prompt or not back_parts:
            continue
        front = html.escape(prompt).replace("\n", "<br>")
        back = "<br><br>".join(back_parts)
        lines.append(f"{front}\t{back}\t{' '.join(tags)}")
    return _file("\n".join(lines) + "\n", "astra-anki.txt", "text/tab-separated-values; charset=utf-8")


def _ics_escape(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\r", "\\n")
        .replace("\n", "\\n")
    )


def _fold(line: str) -> str:
    """Split a line into 75-octet chunks, as RFC 5545 asks for calendar files."""
    parts: list[str] = []
    current = ""
    size = 0
    for char in line:
        width = len(char.encode("utf-8"))
        if size + width > 75:
            parts.append(current)
            current, size = " ", 1
        current += char
        size += width
    parts.append(current)
    return "\r\n".join(parts)


def _ics_event(uid: str, day: date, summary: str, description: str, stamp: str) -> list[str]:
    return [
        "BEGIN:VEVENT",
        f"UID:{uid}",
        f"DTSTAMP:{stamp}",
        f"DTSTART;VALUE=DATE:{day.strftime('%Y%m%d')}",
        f"DTEND;VALUE=DATE:{(day + timedelta(days=1)).strftime('%Y%m%d')}",
        f"SUMMARY:{_ics_escape(summary)}",
        f"DESCRIPTION:{_ics_escape(description)}",
        "END:VEVENT",
    ]


@router.get("/export/google-calendar")
def export_google_calendar(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """iCalendar file with skill reviews and goal dates for Google Calendar."""
    now = utcnow()
    today = as_utc(now).date()
    horizon = today + timedelta(days=90)
    stamp = as_utc(now).strftime("%Y%m%dT%H%M%SZ")
    lang = _lang(current)
    tr = translator(current)
    app_url = (settings.app_url or "").rstrip("/")

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Astra//Study Plan//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Astra",
    ]

    review_rows = db.execute(
        select(ReviewItem, Skill, Topic)
        .join(Skill, Skill.id == ReviewItem.skill_id)
        .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
        .join(Concept, Concept.id == SkillGroup.concept_id)
        .join(Topic, Topic.id == Concept.topic_id)
        .join(Subject, Subject.id == Topic.subject_id)
        .where(ReviewItem.user_id == current.id, accessible_subject_filter(current.id))
        .order_by(ReviewItem.due_at, ReviewItem.id)
    ).all()
    added = 0
    for review, skill, topic in review_rows:
        if added >= 80:
            break
        due = as_utc(review.due_at).date()
        if due > horizon:
            continue
        start = max(due, today)
        skill_title = tr.skill_title(skill)
        topic_title = tr.topic_title(topic)
        summary = (
            f'Astra: review "{skill_title}"' if lang == "en" else f"Astra: повторить «{skill_title}»"
        )
        description = f"{topic_title}"
        if app_url:
            description += f"\n{app_url}/learn?skill={skill.id}"
        lines += _ics_event(f"astra-review-{review.id}@astra", start, summary, description, stamp)
        added += 1

    goals = db.execute(
        select(Goal).where(Goal.user_id == current.id, Goal.status == "active").order_by(Goal.id)
    ).scalars()
    for goal in goals:
        target = goal.target_date
        if target is None or target < today or target > horizon:
            continue
        summary = f'Astra: goal — {goal.title}' if lang == "en" else f"Astra: цель — {goal.title}"
        description = f"{app_url}/planner" if app_url else "Astra"
        lines += _ics_event(f"astra-goal-{goal.id}@astra", target, summary, description, stamp)

    lines.append("END:VCALENDAR")
    body = "".join(_fold(line) + "\r\n" for line in lines)
    return _file(body, "astra-calendar.ics", "text/calendar; charset=utf-8")


