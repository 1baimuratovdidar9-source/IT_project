"""Astra engines: knowledge estimation, error intelligence, adaptive selection and analytics."""
import json
import math
import random
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from .db import now_iso

MONTHS_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"]

CLUSTER_LABELS = {
    "numbers": "Числа и вычисления",
    "algebra": "Алгебра",
    "functions": "Функции",
    "geometry": "Геометрия",
}

ERROR_TYPES = {
    "conceptual": {"label": "Непонимание концепции", "short": "Концепция",
                   "description": "Неверно понята сама идея или правило.", "color": "#FF6B6B"},
    "procedural": {"label": "Ошибка в алгоритме", "short": "Алгоритм",
                   "description": "Идея понятна, но нарушен порядок шагов.", "color": "#F5A623"},
    "calculation": {"label": "Ошибка вычислений", "short": "Вычисления",
                    "description": "Ход решения верный, но в вычислениях ошибка.", "color": "#6EA8FF"},
    "attention": {"label": "Невнимательность", "short": "Внимание",
                  "description": "Пропущена деталь или условие.", "color": "#B794F6"},
    "misinterpretation": {"label": "Неверное понимание условия", "short": "Условие",
                          "description": "Задача понята не так, как задумано.", "color": "#4FD1C5"},
    "knowledge_gap": {"label": "Пробел в основе", "short": "Пробел в основе",
                      "description": "Не хватает знаний из предыдущих тем.", "color": "#FF8A5B"},
}

REASON_OPTIONS = [
    {"code": "procedural", "label": "Нарушил порядок шагов или перепутал правило применения",
     "example": "Например, не так раскрыл скобки или перепутал формулу."},
    {"code": "conceptual", "label": "Не понял идею или правило",
     "example": "Например, не понимаю, зачем нужен дискриминант."},
    {"code": "calculation", "label": "Ошибся в вычислениях",
     "example": "Например, неверно посчитал 15 − 7."},
    {"code": "attention", "label": "Не заметил важную деталь в условии",
     "example": "Например, пропустил «на 2 см больше»."},
    {"code": "misinterpretation", "label": "Понял условие не так",
     "example": "Например, искал не ту величину."},
    {"code": "knowledge_gap", "label": "Не хватило знаний из прошлых тем",
     "example": "Например, забыл, как работать с дробями."},
]

STATUS_META = {
    "mastered": {"label": "Освоено", "color": "#7BE495"},
    "developing": {"label": "Развивается", "color": "#6EA8FF"},
    "unstable": {"label": "Нестабильно", "color": "#F5C451"},
    "gap": {"label": "Пробел", "color": "#FF6B6B"},
    "unknown": {"label": "Не проверено", "color": "#6B7280"},
}

RATING_LABELS = {0: "Не знаю", 1: "Слабо", 2: "Средне", 3: "Уверенно"}


# --------------------------------------------------------------------------- helpers

def _dt(value):
    if not value:
        return None
    try:
        d = datetime.fromisoformat(value)
        if d.tzinfo is None:
            d = d.replace(tzinfo=timezone.utc)
        return d
    except ValueError:
        return None


def _now():
    return datetime.now(timezone.utc)


def pct(x):
    return f"{round((x or 0) * 100)}%"


def status_of(mastery, confidence, attempts):
    if attempts <= 0:
        return "unknown"
    if mastery >= 0.8 and confidence >= 0.65:
        return "mastered"
    if mastery >= 0.6:
        return "developing"
    if mastery >= 0.4:
        return "unstable"
    return "gap"


def confidence_of(n):
    return min(0.95, 1 - 0.75 ** n)


def load_topics(conn):
    topics = [dict(r) for r in conn.execute("SELECT * FROM topics ORDER BY order_index, id")]
    edges = [dict(r) for r in conn.execute("SELECT * FROM topic_edges")]
    for t in topics:
        t["prereqs"] = [e["from_topic_id"] for e in edges if e["to_topic_id"] == t["id"]]
        t["dependents"] = [e["to_topic_id"] for e in edges if e["from_topic_id"] == t["id"]]
    return topics, edges


def load_states(conn, user_id, topics=None):
    if topics is None:
        topics, _ = load_topics(conn)
    rows = {r["topic_id"]: dict(r) for r in conn.execute("SELECT * FROM knowledge WHERE user_id=?", (user_id,))}
    now = _now()
    out = {}
    for t in topics:
        r = rows.get(t["id"])
        if not r:
            out[t["id"]] = {
                "topic_id": t["id"], "mastery": 0.3, "confidence": 0.0, "stability": 0.0,
                "attempts": 0, "correct": 0, "last_reviewed": None, "next_review": None,
                "started": False, "due": False, "status": "unknown",
            }
        else:
            started = r["attempts"] > 0
            nxt = _dt(r["next_review"])
            st = {
                "topic_id": t["id"], "mastery": r["mastery"], "confidence": r["confidence"],
                "stability": r["stability"], "attempts": r["attempts"], "correct": r["correct"],
                "last_reviewed": r["last_reviewed"], "next_review": r["next_review"],
                "started": started, "due": bool(started and nxt and nxt <= now),
            }
            st["status"] = status_of(st["mastery"], st["confidence"], st["attempts"])
            out[t["id"]] = st
    return out


def score_from_states(states):
    started = [s for s in states.values() if s["started"]]
    if not started:
        return 0
    w = sum(s["confidence"] for s in started)
    if w <= 0:
        return 0
    return round(100 * sum(s["mastery"] * s["confidence"] for s in started) / w)


def rating_value(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return 0


# --------------------------------------------------------------------------- answers & errors

def parse_number(value):
    if value is None:
        return None
    s = str(value).strip().replace("−", "-").replace("–", "-").replace(",", ".").replace(" ", "")
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def check_answer(question, answer):
    if question["kind"] == "choice":
        return str(answer).strip() == str(question["answer"]).strip()
    a = parse_number(answer)
    b = parse_number(question["answer"])
    if a is None or b is None:
        return False
    return abs(a - b) <= max(0.011, abs(b) * 0.0005) + 1e-9


def match_misconception(question, answer):
    try:
        items = json.loads(question["misconceptions"] or "[]")
    except (TypeError, ValueError):
        items = []
    for m in items:
        if question["kind"] == "choice":
            matched = str(answer).strip() == str(m["answer"]).strip()
        else:
            a, b = parse_number(answer), parse_number(m["answer"])
            matched = a is not None and b is not None and abs(a - b) <= max(0.011, abs(b) * 0.0005) + 1e-9
        if matched:
            return {"error_type": m.get("type") or "procedural", "note": m.get("note")}
    return None


def infer_error_type(time_spent, hints_used):
    if hints_used and hints_used > 0:
        return "procedural"
    if time_spent is not None and 0 < time_spent < 7:
        return "attention"
    return "procedural"


# --------------------------------------------------------------------------- knowledge engine

def ensure_knowledge(conn, user_id, topic_id):
    row = conn.execute("SELECT * FROM knowledge WHERE user_id=? AND topic_id=?", (user_id, topic_id)).fetchone()
    if row:
        return dict(row)
    ts = now_iso()
    conn.execute(
        """INSERT INTO knowledge(user_id, topic_id, mastery, confidence, stability, attempts, correct,
           last_reviewed, next_review, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (user_id, topic_id, 0.3, 0.0, 0.0, 0, 0, None, None, ts),
    )
    return dict(conn.execute("SELECT * FROM knowledge WHERE user_id=? AND topic_id=?", (user_id, topic_id)).fetchone())


def update_knowledge(conn, user_id, topic_id, is_correct, difficulty, kind, hints_used, time_spent):
    """Bayesian Knowledge Tracing step + difficulty adjustment + spaced repetition scheduling."""
    k = ensure_knowledge(conn, user_id, topic_id)
    now = _now()
    prior = max(0.02, min(0.98, k["mastery"]))
    slip = 0.10
    guess = 0.20 if kind == "choice" else 0.08

    if is_correct:
        bkt = (prior * (1 - slip)) / (prior * (1 - slip) + (1 - prior) * guess)
    else:
        bkt = (prior * slip) / (prior * slip + (1 - prior) * (1 - guess))

    if is_correct:
        strength = 0.55 if hints_used else 1.0
        if not hints_used and time_spent and time_spent < 5 and difficulty >= 3:
            strength *= 0.8
        new_mastery = prior + (bkt - prior) * 0.6 * strength
        new_mastery += 0.035 * ((difficulty - 3) / 2.0) * strength
        new_mastery += 0.03 * (1 - new_mastery)
    else:
        new_mastery = prior + (bkt - prior) * 0.55
        if difficulty <= 2:
            new_mastery -= 0.03

    new_mastery = max(0.02, min(0.97, new_mastery))

    attempts = k["attempts"] + 1
    correct = k["correct"] + (1 if is_correct else 0)
    confidence = confidence_of(attempts)

    stab = k["stability"] or 0.0
    if is_correct:
        if stab <= 0:
            new_stab = 1 + 2 * new_mastery
        else:
            new_stab = min(60.0, stab * (1.7 + 0.6 * new_mastery))
        next_review = now + timedelta(days=new_stab)
    else:
        new_stab = max(0.5, stab * 0.35)
        next_review = now + timedelta(hours=12)

    conn.execute(
        """UPDATE knowledge SET mastery=?, confidence=?, stability=?, attempts=?, correct=?,
           last_reviewed=?, next_review=?, updated_at=? WHERE user_id=? AND topic_id=?""",
        (new_mastery, confidence, new_stab, attempts, correct, now.isoformat(timespec="seconds"),
         next_review.isoformat(timespec="seconds"), now.isoformat(timespec="seconds"), user_id, topic_id),
    )
    status = status_of(new_mastery, confidence, attempts)
    return {
        "mastery": new_mastery, "mastery_before": k["mastery"], "confidence": confidence,
        "attempts": attempts, "correct": correct, "status": status, "stability": new_stab,
        "next_review": next_review.isoformat(timespec="seconds"), "started": True,
        "last_reviewed": now.isoformat(timespec="seconds"), "due": False, "topic_id": topic_id,
    }


def update_snapshot(conn, user_id):
    topics, _ = load_topics(conn)
    states = load_states(conn, user_id, topics)
    score = score_from_states(states)
    mastered = sum(1 for s in states.values() if s["status"] == "mastered")
    attempts = conn.execute("SELECT COUNT(*) c FROM attempts WHERE user_id=?", (user_id,)).fetchone()["c"]
    today = _now().date().isoformat()
    conn.execute(
        """INSERT INTO snapshots(user_id, date, score, mastered, attempts) VALUES (?,?,?,?,?)
           ON CONFLICT(user_id, date) DO UPDATE SET score=excluded.score, mastered=excluded.mastered, attempts=excluded.attempts""",
        (user_id, today, score, mastered, attempts),
    )
    return score


# --------------------------------------------------------------------------- question payloads

def public_question(conn, question_id):
    row = conn.execute(
        """SELECT q.*, t.title AS topic_title, t.short_title AS topic_short, t.cluster AS topic_cluster
           FROM questions q JOIN topics t ON t.id = q.topic_id WHERE q.id=?""", (question_id,)
    ).fetchone()
    if not row:
        return None
    try:
        options = json.loads(row["options"] or "[]")
    except ValueError:
        options = []
    return {
        "id": row["id"], "prompt": row["prompt"], "kind": row["kind"], "options": options,
        "difficulty": row["difficulty"], "hint": row["hint"],
        "is_transfer": bool(row["is_transfer"]), "is_challenge": bool(row["is_challenge"]),
        "topic": {"id": row["topic_id"], "title": row["topic_title"], "short": row["topic_short"],
                  "cluster": row["topic_cluster"]},
    }


def accuracy_split(conn, user_id, topic_id):
    rows = conn.execute(
        """SELECT a.is_correct, q.is_transfer, q.is_challenge FROM attempts a
           JOIN questions q ON q.id = a.question_id WHERE a.user_id=? AND a.topic_id=?""",
        (user_id, topic_id),
    ).fetchall()
    out = {"std_n": 0, "std_c": 0, "tr_n": 0, "tr_c": 0, "ch_n": 0, "ch_c": 0}
    for r in rows:
        if r["is_transfer"]:
            out["tr_n"] += 1
            out["tr_c"] += r["is_correct"]
        else:
            out["std_n"] += 1
            out["std_c"] += r["is_correct"]
        if r["is_challenge"]:
            out["ch_n"] += 1
            out["ch_c"] += r["is_correct"]
    return out


def topic_error_counts(conn, user_id, topic_id):
    rows = conn.execute(
        """SELECT COALESCE(error_type, 'procedural') AS et, COUNT(*) AS c FROM attempts
           WHERE user_id=? AND topic_id=? AND is_correct=0 GROUP BY et ORDER BY c DESC""",
        (user_id, topic_id),
    ).fetchall()
    return [{"code": r["et"], "label": ERROR_TYPES.get(r["et"], ERROR_TYPES["procedural"])["label"],
             "count": r["c"]} for r in rows]


def blind_spot_for(conn, user_id, topic, state, rating=None):
    if not state["started"]:
        return None
    acc = accuracy_split(conn, user_id, topic["id"])
    if acc["std_n"] >= 3 and acc["tr_n"] >= 2:
        std_acc = acc["std_c"] / acc["std_n"]
        tr_acc = acc["tr_c"] / acc["tr_n"]
        if std_acc >= 0.72 and tr_acc <= 0.5:
            return {
                "kind": "transfer", "topic_id": topic["id"], "title": topic["title"],
                "std_accuracy": round(std_acc, 2), "transfer_accuracy": round(tr_acc, 2),
                "message": f"Ты хорошо решаешь стандартные задачи по теме «{topic['title']}» ({pct(std_acc)}), "
                           f"но в нестандартных условиях результат ниже ({pct(tr_acc)}).",
            }
    if rating is not None and rating_value(rating) >= 3 and state["mastery"] < 0.62 and state["attempts"] >= 3:
        return {
            "kind": "overconfidence", "topic_id": topic["id"], "title": topic["title"],
            "self_rating": rating_value(rating), "mastery": round(state["mastery"], 2),
            "message": f"Ты оцениваешь знание темы «{topic['title']}» как уверенное, "
                       f"но задания пока дают {pct(state['mastery'])}. Стоит проверить себя.",
        }
    return None


def all_blind_spots(conn, user_id, topics, states, ratings=None):
    if ratings is None:
        ratings = {r["topic_id"]: r["value"] for r in
                   conn.execute("SELECT topic_id, value FROM user_ratings WHERE user_id=?", (user_id,))}
    spots = []
    for t in topics:
        spot = blind_spot_for(conn, user_id, t, states[t["id"]], ratings.get(t["id"]))
        if spot:
            spots.append(spot)
    return spots


# --------------------------------------------------------------------------- attempt processing

def mark_session_completed(conn, user_id, session_id, question_id):
    row = conn.execute("SELECT * FROM session_plans WHERE id=? AND user_id=?", (session_id, user_id)).fetchone()
    if not row:
        return
    try:
        completed = json.loads(row["completed"] or "[]")
    except ValueError:
        completed = []
    if question_id not in completed:
        completed.append(question_id)
    conn.execute("UPDATE session_plans SET completed=? WHERE id=?", (json.dumps(completed), session_id))


def process_attempt(conn, user_id, question_id, answer, time_spent=0, hints_used=0, mode="practice", session_id=None):
    qrow = conn.execute(
        """SELECT q.*, t.title AS topic_title, t.short_title AS topic_short, t.cluster AS topic_cluster
           FROM questions q JOIN topics t ON t.id=q.topic_id WHERE q.id=?""", (question_id,)
    ).fetchone()
    if not qrow:
        raise ValueError("question_not_found")
    qrow = dict(qrow)
    topic_id = qrow["topic_id"]
    is_correct = check_answer(qrow, answer)
    before = ensure_knowledge(conn, user_id, topic_id)

    suggested = None
    explanation_note = None
    if not is_correct:
        suggested = match_misconception(qrow, answer)
        if suggested:
            explanation_note = suggested.get("note")
        else:
            suggested = {"error_type": infer_error_type(time_spent, hints_used), "note": None}

    now = _now().isoformat(timespec="seconds")
    cur = conn.execute(
        """INSERT INTO attempts(user_id, question_id, topic_id, is_correct, answer_given, time_spent, hints_used,
           error_type, user_explanation, mode, session_id, mastery_before, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (user_id, question_id, topic_id, int(is_correct), str(answer), float(time_spent or 0), int(hints_used or 0),
         suggested["error_type"] if suggested else None, None, mode, session_id, before["mastery"], now),
    )
    attempt_id = cur.lastrowid

    after = update_knowledge(conn, user_id, topic_id, is_correct, qrow["difficulty"], qrow["kind"],
                             int(hints_used or 0), float(time_spent or 0))

    if mode == "session" and session_id:
        mark_session_completed(conn, user_id, session_id, question_id)

    update_snapshot(conn, user_id)
    conn.commit()

    topic_meta = {"id": topic_id, "title": qrow["topic_title"], "short": qrow["topic_short"], "cluster": qrow["topic_cluster"]}
    resp = {
        "attempt_id": attempt_id, "question_id": question_id, "is_correct": is_correct, "answer_given": str(answer),
        "topic": topic_meta,
        "mastery_before": round(after["mastery_before"], 3), "mastery_after": round(after["mastery"], 3),
        "mastery_delta": round(after["mastery"] - after["mastery_before"], 3),
        "status": after["status"], "status_label": STATUS_META[after["status"]]["label"],
        "needs_reason": not is_correct, "suggested_error_type": suggested["error_type"] if suggested else None,
        "suggested_note": explanation_note, "reason_options": REASON_OPTIONS if not is_correct else [],
        "error_type": None if is_correct else suggested["error_type"],
        "error_label": None if is_correct else ERROR_TYPES.get(suggested["error_type"], ERROR_TYPES["procedural"])["label"],
    }
    if is_correct:
        resp["correct_answer"] = qrow["answer"]
        resp["explanation"] = qrow["explanation"]
        resp["hypothesis"] = None
        resp["next_review"] = after["next_review"]
    return resp


def diagnose_attempt(conn, user_id, attempt_id, reason_code=None, explanation=None):
    a = conn.execute(
        """SELECT a.*, q.prompt, q.answer AS correct_answer, q.explanation AS correct_explanation,
                  q.misconceptions, t.title AS topic_title
           FROM attempts a JOIN questions q ON q.id=a.question_id JOIN topics t ON t.id=a.topic_id
           WHERE a.id=? AND a.user_id=?""", (attempt_id, user_id)
    ).fetchone()
    if not a:
        raise ValueError("attempt_not_found")
    a = dict(a)
    if a["is_correct"]:
        return {"attempt_id": attempt_id, "already_correct": True}
    error_type = reason_code if reason_code in ERROR_TYPES else (a["error_type"] or "procedural")
    if explanation is not None:
        explanation = str(explanation).strip()[:600] or None
    conn.execute("UPDATE attempts SET error_type=?, user_explanation=? WHERE id=?",
                 (error_type, explanation, attempt_id))

    misconception = match_misconception({"kind": "numeric" if parse_number(a["correct_answer"]) is not None else "choice",
                                         "misconceptions": a["misconceptions"]}, a["answer_given"])
    # match_misconception only needs the kind + misconceptions; recompute with the real kind stored on the question
    q_kind = conn.execute("SELECT kind FROM questions WHERE id=?", (a["question_id"],)).fetchone()["kind"]
    misconception = match_misconception({"kind": q_kind, "misconceptions": a["misconceptions"]}, a["answer_given"])

    hypothesis = None
    if error_type in ("conceptual", "procedural", "knowledge_gap"):
        hypothesis = build_hypothesis(conn, user_id, a["topic_id"], a["topic_title"], error_type)

    conn.commit()
    k = conn.execute("SELECT * FROM knowledge WHERE user_id=? AND topic_id=?", (user_id, a["topic_id"])).fetchone()
    return {
        "attempt_id": attempt_id, "error_type": error_type, "error_label": ERROR_TYPES[error_type]["label"],
        "correct_answer": a["correct_answer"], "explanation": a["correct_explanation"],
        "misconception_note": misconception["note"] if misconception else None,
        "hypothesis": hypothesis,
        "mastery_after": round(k["mastery"], 3) if k else a["mastery_before"],
        "status": status_of(k["mastery"], k["confidence"], k["attempts"]) if k else "unknown",
        "status_label": STATUS_META[status_of(k["mastery"], k["confidence"], k["attempts"]) if k else "unknown"]["label"],
        "next_review": k["next_review"] if k else None,
    }


def build_hypothesis(conn, user_id, topic_id, topic_title, error_type):
    topics, _ = load_topics(conn)
    tby = {t["id"]: t for t in topics}
    pre = tby.get(topic_id, {}).get("prereqs", [])
    if not pre:
        return None
    states = load_states(conn, user_id, topics)
    cands = []
    for pid in pre:
        st = states[pid]
        if st["mastery"] < 0.62:
            cands.append((st["mastery"] - 0.15 * st["confidence"], pid, st))
    if not cands:
        return None
    cands.sort(key=lambda x: x[0])
    _, pid, st = cands[0]
    p = tby[pid]
    strength = "высокая" if (st["started"] and st["mastery"] < 0.45) else "средняя"
    if st["started"]:
        detail = f"Сейчас уровень темы «{p['title']}» — {pct(st['mastery'])}."
    else:
        detail = f"Тема «{p['title']}» ещё не проверялась."
    return {
        "topic_id": pid, "topic_title": p["title"], "topic_short": p["short_title"],
        "mastery": round(st["mastery"], 2), "attempts": st["attempts"], "strength": strength,
        "message": f"Возможно, причина не в теме «{topic_title}», а в основе — «{p['title']}». {detail} "
                   f"Стоит проверить эту гипотезу небольшим диагностическим заданием.",
    }


# --------------------------------------------------------------------------- adaptive engine

def target_difficulty(mastery, started=True):
    if not started or mastery < 0.32:
        return 1
    if mastery < 0.56:
        return 2
    if mastery < 0.78:
        return 3
    return 4


def pick_question(conn, user_id, topic_id, exclude=(), target=None, prefer=None):
    qs = [dict(r) for r in conn.execute("SELECT * FROM questions WHERE topic_id=? ORDER BY id", (topic_id,))]
    qs = [x for x in qs if x["id"] not in exclude]
    if not qs:
        return None
    recent = {r["question_id"] for r in conn.execute(
        "SELECT question_id FROM attempts WHERE user_id=? ORDER BY id DESC LIMIT 14", (user_id,))}
    history = {}
    for r in conn.execute("SELECT question_id, is_correct FROM attempts WHERE user_id=? ORDER BY id", (user_id,)):
        history[r["question_id"]] = r["is_correct"]
    if target is None:
        target = 2

    scored = []
    for x in qs:
        score = -abs(x["difficulty"] - target) * 2.2
        if prefer == "review":
            score -= x["is_challenge"] * 4 + x["is_transfer"] * 1.5
        elif prefer == "transfer":
            score += 9 * x["is_transfer"] + 3 * x["is_challenge"]
        elif prefer == "challenge":
            score += 9 * x["is_challenge"] + 2 * x["is_transfer"]
        elif prefer == "new":
            score -= x["is_challenge"] * 5 + x["is_transfer"] * 2
            if x["difficulty"] <= 2:
                score += 2
        elif prefer == "weak":
            score -= x["is_challenge"] * 3
        if x["id"] in recent:
            score -= 6
        last = history.get(x["id"])
        if last is not None:
            score += -3 if last else 1.5
        score += random.random() * 1.5
        scored.append((score, x))
    scored.sort(key=lambda pair: -pair[0])
    return scored[0][1]


def _days_since(value):
    d = _dt(value)
    if not d:
        return 0
    return max(0, (_now() - d).days)


def _describe_practice(topic, st, reason_code, barrier_title=None):
    m = st["mastery"] if st["started"] else 0.3
    if reason_code == "hypothesis":
        return f"Проверим гипотезу: небольшая проверка темы «{topic['title']}» покажет, где на самом деле пробел."
    if reason_code == "review":
        return f"Пора повторить тему «{topic['title']}»: интервал повторения истёк."
    if reason_code == "transfer":
        return f"Проверка переноса: нестандартная задача по теме «{topic['title']}»."
    if reason_code == "challenge":
        return f"Проверим границы: сложная задача по теме «{topic['title']}»."
    if reason_code == "new":
        return f"Новый шаг: тема «{topic['title']}»."
    if reason_code == "weak":
        if barrier_title:
            return f"Пробел в основе мешает теме «{barrier_title}». Вернёмся к «{topic['title']}»."
        return f"Слабое место: тема «{topic['title']}» — {pct(m)}. Подберём задание, чтобы укрепить базу."
    # auto
    if not st["started"]:
        return f"Новый шаг: тема «{topic['title']}»."
    if st["due"]:
        return f"Пора повторить тему «{topic['title']}»: интервал повторения истёк."
    if st["mastery"] < 0.7:
        return f"Слабое место: тема «{topic['title']}» — {pct(m)}. Подберём задание, чтобы укрепить базу."
    return f"Практика по теме «{topic['title']}». Сложность подобрана под твой уровень."


def practice_for_topic(conn, user_id, topic_id, reason_code=None, exclude=()):
    topics, _ = load_topics(conn)
    tby = {t["id"]: t for t in topics}
    topic = tby.get(topic_id)
    if not topic:
        return None
    states = load_states(conn, user_id, topics)
    st = states[topic_id]
    mastery = st["mastery"] if st["started"] else 0.3
    target = target_difficulty(mastery, st["started"])
    prefer = None
    if reason_code == "review":
        prefer, target = "review", max(1, target - 1) if st["started"] else 1
    elif reason_code == "hypothesis":
        prefer, target = "review", 1 if mastery < 0.55 else 2
    elif reason_code == "transfer":
        prefer = "transfer"
    elif reason_code == "challenge":
        prefer = "challenge"
    elif reason_code == "new":
        prefer, target = "new", 1
    elif reason_code == "weak":
        prefer = "weak"
    else:
        if not st["started"]:
            prefer, target = "new", 1
        else:
            acc = accuracy_split(conn, user_id, topic_id)
            if acc["std_n"] >= 2 and acc["std_c"] / acc["std_n"] >= 0.75 and mastery >= 0.6:
                prefer = "transfer"
            elif mastery < 0.7:
                prefer = "weak"
            elif mastery >= 0.8:
                prefer = "challenge"
            else:
                prefer = "review"
    qrow = pick_question(conn, user_id, topic_id, exclude=exclude, target=target, prefer=prefer)
    if qrow is None:
        qrow = pick_question(conn, user_id, topic_id, exclude=(), target=target, prefer=None)
    if qrow is None:
        return None
    reason = _describe_practice(topic, st, reason_code)
    return {"question": public_question(conn, qrow["id"]), "reason": reason,
            "reason_code": reason_code or "practice", "topic_id": topic_id}


def choose_adaptive(conn, user_id, exclude=()):
    topics, _ = load_topics(conn)
    states = load_states(conn, user_id, topics)
    tby = {t["id"]: t for t in topics}
    started = [t for t in topics if states[t["id"]]["started"]]

    # 1. Due reviews, the most valuable (highest mastery) first.
    due = [t for t in started if states[t["id"]]["due"] and states[t["id"]]["status"] != "gap"]
    due.sort(key=lambda t: -states[t["id"]]["mastery"])
    if due:
        return practice_for_topic(conn, user_id, due[0]["id"], "review", exclude)

    # 2. Weak prerequisite that blocks an attempted dependent topic.
    for t in sorted(started, key=lambda x: states[x["id"]]["mastery"]):
        if states[t["id"]]["mastery"] >= 0.72:
            continue
        for pid in t["prereqs"]:
            if states[pid]["mastery"] < 0.55:
                res = practice_for_topic(conn, user_id, pid, "weak", exclude)
                if res:
                    res["reason"] = _describe_practice(tby[pid], states[pid], "weak", barrier_title=t["title"])
                    return res
        break

    # 3. Weakest started topic.
    weak = sorted(started, key=lambda t: states[t["id"]]["mastery"])
    if weak and states[weak[0]["id"]]["mastery"] < 0.75:
        return practice_for_topic(conn, user_id, weak[0]["id"], "weak", exclude)

    # 4. Front topic.
    front = frontier_topics(topics, states)
    if front:
        return practice_for_topic(conn, user_id, front[0]["id"], "new", exclude)

    # 5. Mastered topic: challenge or transfer.
    mastered = sorted(started, key=lambda t: -states[t["id"]]["mastery"])
    if mastered:
        return practice_for_topic(conn, user_id, mastered[0]["id"], "challenge", exclude)
    if topics:
        return practice_for_topic(conn, user_id, topics[0]["id"], "new", exclude)
    return None


def frontier_topics(topics, states, min_mastery=0.55):
    front = [t for t in topics if not states[t["id"]]["started"]
             and all(states[p]["started"] and states[p]["mastery"] >= min_mastery for p in t["prereqs"])]
    if front:
        return front
    return [t for t in topics if not states[t["id"]]["started"]
            and (not t["prereqs"] or all(states[p]["started"] and states[p]["mastery"] >= 0.35 for p in t["prereqs"]))]


# --------------------------------------------------------------------------- daily session

PHASE_MINUTES = {"review": 2, "weak": 2, "new": 2, "check": 2}


def create_session_plan(conn, user_id):
    topics, _ = load_topics(conn)
    states = load_states(conn, user_id, topics)
    tby = {t["id"]: t for t in topics}
    used, items, used_topics = set(), [], set()
    now = _now()

    def add(topic, phase, code, reason, prefer=None, target=None):
        if len(items) >= 6:
            return False
        st = states[topic["id"]]
        if target is None:
            target = target_difficulty(st["mastery"], st["started"])
        qrow = pick_question(conn, user_id, topic["id"], exclude=used, target=target, prefer=prefer)
        if qrow is None:
            return False
        used.add(qrow["id"])
        used_topics.add(topic["id"])
        items.append({
            "question_id": qrow["id"], "topic_id": topic["id"], "topic_title": topic["title"],
            "phase": phase, "phase_label": {"review": "Разминка", "weak": "Слабые места",
                                            "new": "Новый шаг", "check": "Проверка"}[phase],
            "code": code, "reason": reason, "minutes": PHASE_MINUTES[phase],
        })
        return True

    # 1. Review: due topics first, otherwise the stalest mastered topic.
    due = [t for t in topics if states[t["id"]]["started"] and states[t["id"]]["due"]
           and states[t["id"]]["status"] != "gap"]
    due.sort(key=lambda t: -states[t["id"]]["mastery"])
    for t in due[:2]:
        add(t, "review", "review",
            f"Пора повторить тему «{t['title']}»: интервал повторения истёк. Повторение защищает знание от забывания.",
            prefer="review")
    if not any(i["phase"] == "review" for i in items):
        stale = sorted([t for t in topics if states[t["id"]]["started"]
                        and states[t["id"]]["status"] in ("mastered", "developing")],
                       key=lambda t: states[t["id"]]["last_reviewed"] or "")[:1]
        for t in stale:
            add(t, "review", "review",
                f"Разминка: вернёмся к теме «{t['title']}», чтобы знание осталось устойчивым.", prefer="review")

    # 2. Weak spots.
    weak = sorted([t for t in topics if states[t["id"]]["started"] and states[t["id"]]["mastery"] < 0.72
                   and t["id"] not in used_topics], key=lambda t: states[t["id"]]["mastery"])
    extra = sorted([t for t in topics if states[t["id"]]["started"] and states[t["id"]]["mastery"] < 0.78
                    and t["id"] not in used_topics and t not in weak], key=lambda t: states[t["id"]]["mastery"])
    for t in weak + extra:
        if sum(1 for i in items if i["phase"] == "weak") >= 2:
            break
        st = states[t["id"]]
        add(t, "weak", "weak",
            f"Слабое место: тема «{t['title']}» — {pct(st['mastery'])}. Задание подобрано под твой уровень.",
            prefer="weak")

    # 3. New step (frontier topics).
    front = frontier_topics(topics, states)
    for t in front[:2]:
        if sum(1 for i in items if i["phase"] == "new") >= 2:
            break
        ready = [tby[p]["title"] for p in t["prereqs"] if states[p]["started"]]
        suffix = f" Основа готова: {', '.join('«' + r + '»' for r in ready[:2])}." if ready else " Это базовая тема."
        add(t, "new", "new", f"Новый шаг: тема «{t['title']}».{suffix}", prefer="new", target=1)

    # 4. Check: a non-standard or challenge task on a topic from this session.
    check_pool = [t for t in topics if t["id"] in used_topics] or [t for t in topics if states[t["id"]]["started"]]
    check_pool.sort(key=lambda t: -states[t["id"]]["mastery"])
    for t in check_pool[:2]:
        st = states[t["id"]]
        prefer = "transfer" if st["mastery"] >= 0.55 else "weak"
        reason = ("Проверка: применим знания в нестандартной задаче. Так мы проверим, что знание работает "
                  "за пределами привычного шаблона.")
        if add(t, "check", "transfer" if prefer == "transfer" else "check", reason, prefer=prefer):
            break

    # 5. Fill up to six items.
    guard = 0
    while len(items) < 6 and guard < 12:
        guard += 1
        pool = [t for t in topics if states[t["id"]]["started"] and t["id"] not in used_topics]
        pool.sort(key=lambda t: states[t["id"]]["mastery"])
        added = False
        for t in pool[:3]:
            if add(t, "weak", "weak",
                   f"Дополнительная практика: тема «{t['title']}» — {pct(states[t['id']]['mastery'])}.",
                   prefer="weak"):
                added = True
                break
        if not added:
            for t in frontier_topics(topics, states) + topics:
                if t["id"] in used_topics:
                    continue
                code = "new" if not states[t["id"]]["started"] else "review"
                if add(t, code, code, _describe_practice(t, states[t["id"]], code),
                       prefer="new" if code == "new" else "review"):
                    added = True
                    break
        if not added:
            break

    today = now.date().isoformat()
    cur = conn.execute(
        "INSERT INTO session_plans(user_id, date, items, completed, created_at) VALUES (?,?,?,?,?)",
        (user_id, today, json.dumps(items, ensure_ascii=False), "[]", now.isoformat(timespec="seconds")),
    )
    conn.commit()
    return cur.lastrowid


def new_session_plan(conn, user_id):
    conn.execute("UPDATE session_plans SET completed='[]' WHERE user_id=? AND completed='[]'", (user_id,))
    return create_session_plan(conn, user_id)


def get_session(conn, user_id):
    today = _now().date().isoformat()
    row = conn.execute("SELECT * FROM session_plans WHERE user_id=? ORDER BY id DESC LIMIT 1", (user_id,)).fetchone()
    if not row or row["date"] != today:
        plan_id = create_session_plan(conn, user_id)
        row = conn.execute("SELECT * FROM session_plans WHERE id=?", (plan_id,)).fetchone()
    return serialize_session(conn, row)


def serialize_session(conn, row):
    try:
        items = json.loads(row["items"] or "[]")
        completed = json.loads(row["completed"] or "[]")
    except ValueError:
        items, completed = [], []
    out_items = []
    for it in items:
        q = public_question(conn, it["question_id"])
        if not q:
            continue
        out_items.append({**it, "question": q, "done": it["question_id"] in completed})
    done = sum(1 for i in out_items if i["done"])
    return {
        "plan": {"id": row["id"], "date": row["date"], "items": out_items, "completed": completed,
                 "created_at": row["created_at"], "finished": bool(out_items) and done >= len(out_items)},
        "progress": {"done": done, "total": len(out_items)},
    }


# --------------------------------------------------------------------------- diagnostic

def diagnostic_questions(conn):
    from .seed_data import DIAGNOSTIC_KEYS
    out = []
    for slug, prefix in DIAGNOSTIC_KEYS:
        row = conn.execute(
            """SELECT q.id FROM questions q JOIN topics t ON t.id=q.topic_id
               WHERE t.slug=? AND q.prompt LIKE ? ORDER BY q.id LIMIT 1""", (slug, prefix + "%")
        ).fetchone()
        if row:
            out.append(public_question(conn, row["id"]))
    return out


def diagnostic_summary(conn, user_id):
    topics, _ = load_topics(conn)
    states = load_states(conn, user_id, topics)
    levels = []
    for t in topics:
        st = states[t["id"]]
        if st["started"]:
            levels.append({"topic_id": t["id"], "title": t["title"], "short": t["short_title"],
                           "cluster": t["cluster"], "mastery": round(st["mastery"], 2), "status": st["status"],
                           "status_label": STATUS_META[st["status"]]["label"],
                           "confidence": round(st["confidence"], 2)})
    levels.sort(key=lambda x: -x["mastery"])
    score = score_from_states(states)
    mastered = sum(1 for s in states.values() if s["status"] == "mastered")
    gaps = [l for l in levels if l["status"] in ("gap", "unstable")]
    return {"score": score, "mastered": mastered, "levels": levels, "gaps": gaps,
            "summary": "Профиль знаний построен. Система уже видит сильные темы и пробелы — дальше она будет уточнять картину после каждого задания."}


# --------------------------------------------------------------------------- dashboard

def _streak(conn, user_id):
    dates = {r["d"] for r in conn.execute(
        "SELECT DISTINCT substr(created_at, 1, 10) AS d FROM attempts WHERE user_id=?", (user_id,))}
    if not dates:
        return 0
    today = _now().date()
    cur = today if today.isoformat() in dates else today - timedelta(days=1)
    streak = 0
    while cur.isoformat() in dates:
        streak += 1
        cur -= timedelta(days=1)
    return streak


def recommendations(conn, user_id, topics=None, states=None, limit=3):
    if topics is None:
        topics, _ = load_topics(conn)
    if states is None:
        states = load_states(conn, user_id, topics)
    tby = {t["id"]: t for t in topics}
    recs, seen = [], set()

    def push(kind, code, t, title, reason, cta):
        if t["id"] in seen or len(recs) >= limit:
            return
        seen.add(t["id"])
        recs.append({"id": f"{code}-{t['id']}", "kind": kind, "reason_code": code, "topic_id": t["id"],
                     "topic_title": t["title"], "topic_short": t["short_title"], "title": title,
                     "reason": reason, "cta": cta})

    started = [t for t in topics if states[t["id"]]["started"]]
    donext = [t for t in started if states[t["id"]]["due"] and states[t["id"]]["status"] != "gap"]
    donext.sort(key=lambda t: -states[t["id"]]["mastery"])
    for t in donext[:1]:
        st = states[t["id"]]
        lost = max(1, _days_since(st["next_review"]))
        if st["status"] == "mastered":
            why = (f"Знание подтверждено, но интервал повторения истёк. Без повторения через {lost} дн. "
                   f"оно начнёт забываться.")
        else:
            why = f"Пора освежить тему: с последнего повторения прошло {_days_since(st['last_reviewed'])} дн."
        push("review", "review", t, f"Повторить тему «{t['short_title']}»", why, "Повторить")

    weak = sorted([t for t in started if states[t["id"]]["status"] in ("gap", "unstable", "developing")
                   and states[t["id"]]["mastery"] < 0.78], key=lambda t: states[t["id"]]["mastery"])
    for t in weak:
        if len(recs) >= limit:
            break
        st = states[t["id"]]
        errs = topic_error_counts(conn, user_id, t["id"])
        err_part = f" Чаще всего: {errs[0]['label'].lower()} ({errs[0]['count']})." if errs else ""
        if t["id"] in [x for x in t["prereqs"] if states[x]["mastery"] < 0.55]:
            continue
        weak_base = [p for p in t["prereqs"] if states[p]["mastery"] < 0.55]
        if weak_base and st["mastery"] >= 0.42:
            p = tby[weak_base[0]]
            push("gap", "weak", p, f"Укрепить основу: «{p['short_title']}»",
                 f"Тема «{p['short_title']}» нужна для «{t['short_title']}». Сейчас её уровень — {pct(states[p['mastery']])}.",
                 "Проверить основу")
            continue
        push("weak", "weak", t, f"Закрепить тему «{t['short_title']}»",
             f"Уровень {pct(st['mastery'])} при {st['attempts']} попытках.{err_part}", "Начать практику")

    for t in frontier_topics(topics, states):
        if len(recs) >= limit:
            break
        ready = [tby[p]["title"] for p in t["prereqs"] if states[p]["started"]]
        why = ("Основа готова: " + ", ".join("«" + r + "»" for r in ready[:2]) + ". Можно двигаться дальше.") \
            if ready else "Базовая тема: с неё удобно начать."
        push("new", "new", t, f"Начать тему «{t['short_title']}»", why, "Изучать")

    if not recs:
        for t in sorted(topics, key=lambda t: t["order_index"]):
            push("new", "new", t, f"Начать тему «{t['short_title']}»",
                 "Тема ещё не проверялась. Начнём с диагностического задания.", "Изучать")
    if not recs and started:
        t = max(started, key=lambda t: states[t["id"]]["mastery"])
        push("challenge", "challenge", t, f"Проверить границы: «{t['short_title']}»",
             "Тема освоена. Предлагаем задание со звёздочкой, чтобы проверить применение знаний.", "Принять вызов")
    return recs[:limit]


def dashboard_data(conn, user):
    uid = user["id"]
    topics, _ = load_topics(conn)
    states = load_states(conn, uid, topics)
    tby = {t["id"]: t for t in topics}
    started = [states[t["id"]] for t in topics if states[t["id"]]["started"]]
    score = score_from_states(states)
    today = _now().date()
    prev = conn.execute("SELECT score FROM snapshots WHERE user_id=? AND date<=? ORDER BY date DESC LIMIT 1",
                        (uid, (today - timedelta(days=30)).isoformat())).fetchone()
    if prev is None:
        prev = conn.execute("SELECT score FROM snapshots WHERE user_id=? ORDER BY date ASC LIMIT 1", (uid,)).fetchone()
    delta = round(score - prev["score"]) if prev else 0
    mastered = sum(1 for s in started if s["status"] == "mastered")

    total_row = conn.execute("SELECT COUNT(*) n, COALESCE(SUM(is_correct),0) c, COALESCE(AVG(time_spent),0) t "
                             "FROM attempts WHERE user_id=?", (uid,)).fetchone()
    attempts_total = total_row["n"]
    accuracy = (total_row["c"] / attempts_total) if attempts_total else 0

    clusters = []
    for key in ("algebra", "functions", "geometry", "numbers"):
        ts = [t for t in topics if t["cluster"] == key and states[t["id"]]["started"]]
        if not ts:
            clusters.append({"key": key, "label": CLUSTER_LABELS[key], "mastery": 0, "status": "unknown",
                             "status_label": STATUS_META["unknown"]["label"], "topics": len([t for t in topics if t["cluster"] == key]),
                             "started": 0})
            continue
        w = sum(states[t["id"]]["confidence"] for t in ts) or 1
        m = sum(states[t["id"]]["mastery"] * states[t["id"]]["confidence"] for t in ts) / w
        conf = w / len(ts)
        att = sum(states[t["id"]]["attempts"] for t in ts)
        status = status_of(m, conf, att)
        clusters.append({"key": key, "label": CLUSTER_LABELS[key], "mastery": round(m, 2), "status": status,
                         "status_label": STATUS_META[status]["label"], "topics": len([t for t in topics if t["cluster"] == key]),
                         "started": len(ts)})

    recs = recommendations(conn, uid, topics, states)
    spots = all_blind_spots(conn, uid, topics, states)

    err_rows = conn.execute(
        """SELECT a.id, a.topic_id, a.error_type, a.answer_given, a.created_at, a.user_explanation,
                  q.prompt, q.answer AS correct_answer, q.explanation, t.title AS topic_title
           FROM attempts a JOIN questions q ON q.id=a.question_id JOIN topics t ON t.id=a.topic_id
           WHERE a.user_id=? AND a.is_correct=0 ORDER BY a.id DESC LIMIT 4""", (uid,)
    ).fetchall()
    recent_errors = [{
        "id": r["id"], "topic_id": r["topic_id"], "topic_title": r["topic_title"],
        "error_type": r["error_type"] or "procedural",
        "error_label": ERROR_TYPES.get(r["error_type"] or "procedural", ERROR_TYPES["procedural"])["label"],
        "prompt": r["prompt"], "answer_given": r["answer_given"], "correct_answer": r["correct_answer"],
        "created_at": r["created_at"],
    } for r in err_rows]

    activity = []
    for d in range(13, -1, -1):
        day = today - timedelta(days=d)
        cnt = conn.execute("SELECT COUNT(*) c FROM attempts WHERE user_id=? AND substr(created_at,1,10)=?",
                           (uid, day.isoformat())).fetchone()["c"]
        activity.append({"date": day.isoformat(), "count": cnt})

    avg_time = round(total_row["t"] or 0)
    return {
        "user": {"name": user["name"]},
        "score": score, "delta_month": delta, "mastered": mastered, "topics_total": len(topics),
        "topics_started": len(started), "attempts_total": attempts_total, "accuracy": round(accuracy, 3),
        "avg_time": avg_time, "streak": _streak(conn, uid),
        "due_count": sum(1 for s in started if s["due"]),
        "clusters": clusters, "recommendations": recs,
        "blind_spots": [{"topic_id": s["topic_id"], "title": s["title"], "message": s["message"], "kind": s["kind"]}
                        for s in spots],
        "recent_errors": recent_errors, "activity": activity,
        "has_attempts": attempts_total > 0,
    }


# --------------------------------------------------------------------------- knowledge map

def knowledge_data(conn, user):
    uid = user["id"]
    topics, edges = load_topics(conn)
    states = load_states(conn, uid, topics)
    ratings = {r["topic_id"]: r["value"] for r in conn.execute("SELECT topic_id, value FROM user_ratings WHERE user_id=?", (uid,))}
    spots = all_blind_spots(conn, uid, topics, states, ratings)
    spot_by_topic = {s["topic_id"]: s for s in spots}

    layers = {}
    for t in topics:
        if not t["prereqs"]:
            layers[t["id"]] = 0
        else:
            layers[t["id"]] = 1 + max(layers.get(p, 0) for p in t["prereqs"])

    nodes = []
    for t in topics:
        st = states[t["id"]]
        spot = spot_by_topic.get(t["id"])
        nodes.append({
            "id": t["id"], "slug": t["slug"], "title": t["title"], "short": t["short_title"],
            "cluster": t["cluster"], "description": t["description"], "layer": layers[t["id"]],
            "mastery": round(st["mastery"], 3) if st["started"] else 0, "raw_mastery": round(st["mastery"], 3),
            "confidence": round(st["confidence"], 2), "status": st["status"],
            "status_label": STATUS_META[st["status"]]["label"], "color": STATUS_META[st["status"]]["color"],
            "started": st["started"], "attempts": st["attempts"], "correct": st["correct"],
            "due": st["due"], "next_review": st["next_review"], "last_reviewed": st["last_reviewed"],
            "self_rating": ratings.get(t["id"]), "blind_spot": bool(spot),
        })
    counts = Counter(n["status"] for n in nodes)
    summary = {k: counts.get(k, 0) for k in ("mastered", "developing", "unstable", "gap", "unknown")}
    summary["total"] = len(nodes)
    return {
        "summary": summary, "nodes": nodes,
        "edges": [{"from": e["from_topic_id"], "to": e["to_topic_id"]} for e in edges],
        "blind_spots": spots,
    }


def topic_detail(conn, user, topic_id):
    uid = user["id"]
    topics, _ = load_topics(conn)
    tby = {t["id"]: t for t in topics}
    topic = tby.get(topic_id)
    if not topic:
        return None
    states = load_states(conn, uid, topics)
    st = states[topic_id]
    ratings = {r["topic_id"]: r["value"] for r in conn.execute("SELECT topic_id, value FROM user_ratings WHERE user_id=?", (uid,))}
    rating = ratings.get(topic_id)
    spot = blind_spot_for(conn, uid, topic, st, rating)
    errs = topic_error_counts(conn, uid, topic_id)
    acc = accuracy_split(conn, uid, topic_id)

    recent = conn.execute(
        """SELECT a.id, a.is_correct, a.error_type, a.answer_given, a.created_at, a.time_spent, a.hints_used, q.prompt
           FROM attempts a JOIN questions q ON q.id=a.question_id
           WHERE a.user_id=? AND a.topic_id=? ORDER BY a.id DESC LIMIT 6""", (uid, topic_id)
    ).fetchall()
    recent_attempts = [{
        "id": r["id"], "prompt": r["prompt"], "is_correct": bool(r["is_correct"]),
        "error_type": r["error_type"], "error_label": ERROR_TYPES.get(r["error_type"] or "procedural", {}).get("label") if r["error_type"] else None,
        "answer_given": r["answer_given"], "created_at": r["created_at"], "time_spent": r["time_spent"],
        "hints_used": r["hints_used"],
    } for r in recent]

    reasons = []
    if not st["started"]:
        reasons.append("Тема ещё не проверялась: система пока не знает твой уровень.")
        missing = [tby[p] for p in topic["prereqs"] if states[p]["started"] and states[p]["mastery"] < 0.55]
        if missing:
            reasons.append("Перед началом стоит укрепить основу: " + ", ".join(f"«{m['title']}»" for m in missing) + ".")
    else:
        acc_total = (st["correct"] / st["attempts"]) if st["attempts"] else 0
        reasons.append(f"Верно {st['correct']} из {st['attempts']} заданий ({pct(acc_total)}).")
        if st["status"] == "mastered":
            reasons.append("Знание подтверждено на заданиях разной сложности.")
        elif st["status"] == "developing":
            reasons.append("Тема уже работает, но нужны ещё задания, чтобы знание стало устойчивым.")
        elif st["status"] == "unstable":
            reasons.append("Результаты нестабильны: нужны дополнительные проверки и повторение.")
        else:
            reasons.append("Обнаружен существенный пробел — начни с базовых заданий.")
        reasons.append(f"Уверенность системы в оценке: {pct(st['confidence'])}.")
        if st["due"]:
            reasons.append("Пора повторить: интервал повторения истёк.")
        if acc["tr_n"]:
            reasons.append(f"Нестандартные задачи: верно {acc['tr_c']} из {acc['tr_n']}.")
        if errs:
            reasons.append("Частые ошибки: " + ", ".join(f"{e['label'].lower()} ({e['count']})" for e in errs[:2]) + ".")

    def brief(tid):
        t = tby[tid]
        s = states[tid]
        return {"id": tid, "title": t["title"], "short": t["short_title"],
                "mastery": round(s["mastery"], 3) if s["started"] else 0, "status": s["status"],
                "status_label": STATUS_META[s["status"]]["label"], "color": STATUS_META[s["status"]]["color"]}

    return {
        "id": topic["id"], "slug": topic["slug"], "title": topic["title"], "short": topic["short_title"],
        "cluster": topic["cluster"], "cluster_label": CLUSTER_LABELS[topic["cluster"]],
        "description": topic["description"],
        "mastery": round(st["mastery"], 3) if st["started"] else 0, "raw_mastery": round(st["mastery"], 3),
        "confidence": round(st["confidence"], 2), "status": st["status"], "status_label": STATUS_META[st["status"]]["label"],
        "color": STATUS_META[st["status"]]["color"], "attempts": st["attempts"], "correct": st["correct"],
        "last_reviewed": st["last_reviewed"], "next_review": st["next_review"], "due": st["due"],
        "stability": round(st["stability"], 1), "started": st["started"],
        "self_rating": rating, "self_rating_label": RATING_LABELS.get(rating) if rating is not None else None,
        "blind_spot": spot, "prereqs": [brief(p) for p in topic["prereqs"]],
        "dependents": [brief(d) for d in topic["dependents"]],
        "errors": errs, "recent_attempts": recent_attempts, "reasons": reasons,
        "transfer": {"n": acc["tr_n"], "c": acc["tr_c"]},
    }


# --------------------------------------------------------------------------- mistakes & analytics

def _week_label(start, end):
    if start.month == end.month:
        return f"{start.day}–{end.day} {MONTHS_SHORT[start.month - 1]}"
    return f"{start.day} {MONTHS_SHORT[start.month - 1]} – {end.day} {MONTHS_SHORT[end.month - 1]}"


def errors_data(conn, user):
    uid = user["id"]
    rows = [dict(r) for r in conn.execute(
        """SELECT a.*, q.prompt, q.answer AS correct_answer, q.explanation, q.misconceptions,
                  t.title AS topic_title, t.short_title AS topic_short
           FROM attempts a JOIN questions q ON q.id=a.question_id JOIN topics t ON t.id=a.topic_id
           WHERE a.user_id=? AND a.is_correct=0 ORDER BY a.id DESC""", (uid,)
    )]
    now = _now()
    for r in rows:
        r["_dt"] = _dt(r["created_at"]) or now
        r["error_type"] = r["error_type"] or "procedural"

    total = len(rows)
    type_counts = Counter(r["error_type"] for r in rows)
    by_type = [{
        "code": code, "label": ERROR_TYPES.get(code, ERROR_TYPES["procedural"])["label"],
        "short": ERROR_TYPES.get(code, ERROR_TYPES["procedural"])["short"],
        "color": ERROR_TYPES.get(code, ERROR_TYPES["procedural"])["color"], "count": cnt,
        "share": round(cnt / total, 3) if total else 0,
    } for code, cnt in sorted(type_counts.items(), key=lambda x: -x[1])]

    grouped = defaultdict(list)
    for r in rows:
        grouped[r["topic_id"]].append(r)
    by_topic = []
    for tid, rs in grouped.items():
        recent = [r for r in rs if now - r["_dt"] <= timedelta(days=14)]
        prev = [r for r in rs if timedelta(days=14) < now - r["_dt"] <= timedelta(days=28)]
        tc = Counter(r["error_type"] for r in rs)
        top = tc.most_common(1)[0][0]
        trend = len(recent) - len(prev)
        by_topic.append({
            "topic_id": tid, "title": rs[0]["topic_title"], "short": rs[0]["topic_short"], "count": len(rs),
            "recent": len(recent), "prev": len(prev), "trend": trend,
            "direction": "down" if trend < 0 else ("up" if trend > 0 else "flat"),
            "top_type": top, "top_type_label": ERROR_TYPES.get(top, ERROR_TYPES["procedural"])["label"],
        })
    by_topic.sort(key=lambda x: (-x["count"], -x["recent"]))

    today = now.date()
    monday = today - timedelta(days=today.weekday())
    weeks = []
    for i in range(5, -1, -1):
        start = monday - timedelta(days=7 * i)
        end = start + timedelta(days=6)
        cnt = sum(1 for r in rows if start <= r["_dt"].date() <= end)
        weeks.append({"label": _week_label(start, end), "count": cnt, "start": start.isoformat(), "end": end.isoformat()})

    recent_errors = [{
        "id": r["id"], "question_id": r["question_id"], "prompt": r["prompt"], "topic_id": r["topic_id"],
        "topic_title": r["topic_title"], "error_type": r["error_type"],
        "error_label": ERROR_TYPES.get(r["error_type"], ERROR_TYPES["procedural"])["label"],
        "error_color": ERROR_TYPES.get(r["error_type"], ERROR_TYPES["procedural"])["color"],
        "answer_given": r["answer_given"], "correct_answer": r["correct_answer"],
        "explanation": r["explanation"], "user_explanation": r["user_explanation"],
        "created_at": r["created_at"], "time_spent": r["time_spent"], "hints_used": r["hints_used"],
    } for r in rows[:40]]

    recent_total = sum(1 for r in rows if now - r["_dt"] <= timedelta(days=14))
    prev_total = sum(1 for r in rows if timedelta(days=14) < now - r["_dt"] <= timedelta(days=28))

    return {
        "total": total, "recent_total": recent_total, "prev_total": prev_total,
        "delta": recent_total - prev_total,
        "by_type": by_type, "by_topic": by_topic, "weekly": weeks,
        "recent": recent_errors,
        "improving": [t for t in by_topic if t["direction"] == "down"],
        "worsening": [t for t in by_topic if t["direction"] == "up"],
    }


def analytics_data(conn, user):
    uid = user["id"]
    topics, _ = load_topics(conn)
    states = load_states(conn, uid, topics)
    rows = [dict(r) for r in conn.execute(
        """SELECT a.*, q.is_transfer, q.is_challenge, q.difficulty, t.title AS topic_title
           FROM attempts a JOIN questions q ON q.id=a.question_id JOIN topics t ON t.id=a.topic_id
           WHERE a.user_id=? ORDER BY a.created_at""", (uid,))]
    now = _now()
    today = now.date()
    for r in rows:
        r["_dt"] = _dt(r["created_at"]) or now
        r["_date"] = r["_dt"].date()

    total = len(rows)
    correct = sum(r["is_correct"] for r in rows)
    accuracy = (correct / total) if total else 0
    avg_time = round(sum(r["time_spent"] for r in rows) / total) if total else 0

    daily = []
    for d in range(13, -1, -1):
        day = today - timedelta(days=d)
        day_rows = [r for r in rows if r["_date"] == day]
        c = sum(r["is_correct"] for r in day_rows)
        daily.append({"date": day.isoformat(), "label": day.strftime("%d.%m"), "attempts": len(day_rows),
                      "correct": c, "accuracy": round(c / len(day_rows), 3) if day_rows else None})

    retention_rows = [r for r in rows if r["mastery_before"] >= 0.7]
    retention_n = len(retention_rows)
    retention_rate = (sum(r["is_correct"] for r in retention_rows) / retention_n) if retention_n else None

    standard = [r for r in rows if not r["is_transfer"]]
    transfer = [r for r in rows if r["is_transfer"]]
    transfer_rate = round(sum(r["is_correct"] for r in transfer) / len(transfer), 3) if transfer else None
    standard_rate = round(sum(r["is_correct"] for r in standard) / len(standard), 3) if standard else None
    challenge = [r for r in rows if r["is_challenge"]]
    challenge_rate = round(sum(r["is_correct"] for r in challenge) / len(challenge), 3) if challenge else None

    err_counts = Counter(r["error_type"] or "procedural" for r in rows if not r["is_correct"])
    error_distribution = [{
        "code": code, "label": ERROR_TYPES.get(code, ERROR_TYPES["procedural"])["label"],
        "short": ERROR_TYPES.get(code, ERROR_TYPES["procedural"])["short"],
        "color": ERROR_TYPES.get(code, ERROR_TYPES["procedural"])["color"], "count": cnt,
    } for code, cnt in err_counts.most_common()]

    topic_mastery = []
    for t in topics:
        st = states[t["id"]]
        if st["started"]:
            topic_mastery.append({"topic_id": t["id"], "title": t["title"], "short": t["short_title"],
                                  "mastery": round(st["mastery"], 2), "status": st["status"],
                                  "color": STATUS_META[st["status"]]["color"], "attempts": st["attempts"],
                                  "confidence": round(st["confidence"], 2)})
    topic_mastery.sort(key=lambda x: -x["mastery"])

    spots = all_blind_spots(conn, uid, topics, states)
    insights = []
    if spots:
        insights.append({"kind": "warning", "text": spots[0]["message"]})
    if transfer_rate is not None and standard_rate is not None and standard_rate - transfer_rate >= 0.25:
        insights.append({"kind": "info", "text": f"Стандартные задачи: {pct(standard_rate)}, нестандартные: {pct(transfer_rate)}. "
                                                 f"Потренируй перенос знаний на новые условия."})
    recent_err = sum(1 for r in rows if not r["is_correct"] and now - r["_dt"] <= timedelta(days=14))
    prev_err = sum(1 for r in rows if not r["is_correct"] and timedelta(days=14) < now - r["_dt"] <= timedelta(days=28))
    if prev_err or recent_err:
        if recent_err < prev_err:
            insights.append({"kind": "good", "text": f"Ошибок стало меньше: {prev_err} → {recent_err} за две недели. "
                                                     f"Динамика положительная."})
        elif recent_err > prev_err:
            insights.append({"kind": "warning", "text": f"За последние две недели ошибок больше: {prev_err} → {recent_err}. "
                                                       f"Стоит вернуться к слабым темам."})
    weak = [t for t in topics if states[t["id"]]["started"] and states[t["id"]]["mastery"] < 0.62]
    if weak:
        w = min(weak, key=lambda t: states[t["id"]]["mastery"])
        insights.append({"kind": "info", "text": f"Тема «{w['title']}» требует внимания: {pct(states[w['id']]['mastery'])} при "
                                                 f"{states[w['id']]['attempts']} попытках."})
    due_n = sum(1 for s in states.values() if s["started"] and s["due"])
    if due_n:
        insights.append({"kind": "info", "text": f"{due_n} тем(ы) ждут повторения по расписанию интервального повторения."})

    return {
        "summary": {
            "score": score_from_states(states), "accuracy": round(accuracy, 3), "attempts": total,
            "avg_time": avg_time, "mastered": sum(1 for s in states.values() if s["status"] == "mastered"),
            "retention_rate": round(retention_rate, 3) if retention_rate is not None else None,
            "retention_attempts": retention_n,
            "standard_rate": standard_rate, "transfer_rate": transfer_rate, "challenge_rate": challenge_rate,
            "errors_total": total - correct, "due_count": due_n,
        },
        "daily": daily, "topic_mastery": topic_mastery, "error_distribution": error_distribution,
        "insights": insights,
    }
