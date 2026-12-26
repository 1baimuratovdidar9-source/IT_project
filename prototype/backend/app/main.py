"""Astra API — adaptive learning platform."""
import secrets
from contextlib import asynccontextmanager
from typing import List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from . import engine
from .db import get_conn, hash_password, init_db, now_iso, verify_password
from .seed_data import DEMO_EMAIL, RATING_SLUGS


@asynccontextmanager
async def lifespan(app):
    init_db()
    yield


app = FastAPI(title="Astra API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_credentials=False, allow_methods=["*"], allow_headers=["*"],
)


# --------------------------------------------------------------------------- schemas

class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=6, max_length=120)


class LoginIn(BaseModel):
    email: str
    password: str


class ProfileIn(BaseModel):
    name: Optional[str] = Field(default=None, max_length=60)
    theme: Optional[str] = None
    daily_minutes: Optional[int] = Field(default=None, ge=5, le=240)


class RatingItem(BaseModel):
    topic_id: int
    value: int


class RatingsIn(BaseModel):
    ratings: List[RatingItem]


class AttemptIn(BaseModel):
    question_id: int
    answer: str
    time_spent: float = 0
    hints_used: int = 0
    mode: str = "practice"
    session_id: Optional[int] = None


class DiagnoseIn(BaseModel):
    reason_code: Optional[str] = None
    explanation: Optional[str] = None


# --------------------------------------------------------------------------- helpers

def get_db():
    conn = get_conn()
    try:
        yield conn
    finally:
        conn.close()


def public_user(row):
    return {"id": row["id"], "name": row["name"], "email": row["email"], "theme": row["theme"],
            "daily_minutes": row["daily_minutes"], "onboarded": bool(row["onboarded"]),
            "created_at": row["created_at"]}


def get_current_user(authorization: Optional[str] = Header(default=None), conn=Depends(get_db)):
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Требуется вход")
    token = authorization.split(" ", 1)[1].strip()
    row = conn.execute(
        "SELECT u.* FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.token=?", (token,)
    ).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="Сессия недействительна")
    return dict(row)


def issue_token(conn, user_id):
    token = secrets.token_urlsafe(32)
    conn.execute("INSERT INTO auth_tokens(token, user_id, created_at) VALUES (?,?,?)", (token, user_id, now_iso()))
    conn.commit()
    return token


# --------------------------------------------------------------------------- auth

@app.post("/api/auth/register")
def register(body: RegisterIn, conn=Depends(get_db)):
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Укажи корректный email")
    if conn.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
        raise HTTPException(status_code=409, detail="Такой email уже зарегистрирован")
    cur = conn.execute(
        "INSERT INTO users(email, name, password_hash, created_at) VALUES (?,?,?,?)",
        (email, body.name.strip(), hash_password(body.password), now_iso()),
    )
    user_id = cur.lastrowid
    conn.commit()
    token = issue_token(conn, user_id)
    row = conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    return {"token": token, "user": public_user(row)}


@app.post("/api/auth/login")
def login(body: LoginIn, conn=Depends(get_db)):
    email = body.email.strip().lower()
    row = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if not row or not verify_password(body.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Неверный email или пароль")
    token = issue_token(conn, row["id"])
    return {"token": token, "user": public_user(row)}


@app.post("/api/auth/demo")
def demo_login(conn=Depends(get_db)):
    row = conn.execute("SELECT * FROM users WHERE email=?", (DEMO_EMAIL,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Демо-профиль не найден")
    token = issue_token(conn, row["id"])
    return {"token": token, "user": public_user(row)}


@app.get("/api/me")
def me(user=Depends(get_current_user)):
    return {"user": public_user(user)}


@app.patch("/api/me")
def update_me(body: ProfileIn, user=Depends(get_current_user), conn=Depends(get_db)):
    name = user["name"]
    theme = user["theme"]
    daily = user["daily_minutes"]
    if body.name is not None and body.name.strip():
        name = body.name.strip()
    if body.theme in ("dark", "light"):
        theme = body.theme
    if body.daily_minutes is not None:
        daily = body.daily_minutes
    conn.execute("UPDATE users SET name=?, theme=?, daily_minutes=? WHERE id=?", (name, theme, daily, user["id"]))
    conn.commit()
    row = conn.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
    return {"user": public_user(row)}


# --------------------------------------------------------------------------- meta & onboarding

@app.get("/api/meta")
def meta(conn=Depends(get_db)):
    topics, _ = engine.load_topics(conn)
    by_slug = {t["slug"]: t for t in topics}
    return {
        "subjects": [{"slug": "math", "title": "Математика", "topics": len(topics)}],
        "clusters": engine.CLUSTER_LABELS,
        "error_types": [{"code": k, **v} for k, v in engine.ERROR_TYPES.items()],
        "reason_options": engine.REASON_OPTIONS,
        "statuses": engine.STATUS_META,
        "rating_labels": engine.RATING_LABELS,
        "rating_topics": [{"id": by_slug[s]["id"], "title": by_slug[s]["title"], "short": by_slug[s]["short_title"],
                           "cluster": by_slug[s]["cluster"]} for s in RATING_SLUGS if s in by_slug],
    }


@app.post("/api/onboarding/ratings")
def save_ratings(body: RatingsIn, user=Depends(get_current_user), conn=Depends(get_db)):
    for item in body.ratings:
        val = max(0, min(3, int(item.value)))
        conn.execute(
            "INSERT INTO user_ratings(user_id, topic_id, value) VALUES (?,?,?) "
            "ON CONFLICT(user_id, topic_id) DO UPDATE SET value=excluded.value",
            (user["id"], item.topic_id, val),
        )
    conn.commit()
    return {"ok": True, "saved": len(body.ratings)}


@app.get("/api/diagnostic")
def get_diagnostic(conn=Depends(get_db)):
    return {"questions": engine.diagnostic_questions(conn)}


@app.post("/api/diagnostic/complete")
def complete_diagnostic(user=Depends(get_current_user), conn=Depends(get_db)):
    conn.execute("UPDATE users SET onboarded=1 WHERE id=?", (user["id"],))
    engine.update_snapshot(conn, user["id"])
    conn.commit()
    return engine.diagnostic_summary(conn, user["id"])


# --------------------------------------------------------------------------- dashboard & knowledge

@app.get("/api/dashboard")
def dashboard(user=Depends(get_current_user), conn=Depends(get_db)):
    return engine.dashboard_data(conn, user)


@app.get("/api/knowledge")
def knowledge(user=Depends(get_current_user), conn=Depends(get_db)):
    return engine.knowledge_data(conn, user)


@app.get("/api/topics/{topic_id}")
def topic(topic_id: int, user=Depends(get_current_user), conn=Depends(get_db)):
    data = engine.topic_detail(conn, user, topic_id)
    if not data:
        raise HTTPException(status_code=404, detail="Тема не найдена")
    return data


# --------------------------------------------------------------------------- session & practice

@app.get("/api/session/today")
def session_today(user=Depends(get_current_user), conn=Depends(get_db)):
    return engine.get_session(conn, user["id"])


@app.post("/api/session/new")
def session_new(user=Depends(get_current_user), conn=Depends(get_db)):
    head = conn.execute("SELECT * FROM session_plans WHERE user_id=? ORDER BY id DESC LIMIT 1", (user["id"],)).fetchone()
    if head and head["date"] == engine._now().date().isoformat() and not head["completed"]:
        conn.execute("DELETE FROM session_plans WHERE id=?", (head["id"],))
        conn.commit()
    plan_id = engine.create_session_plan(conn, user["id"])
    row = conn.execute("SELECT * FROM session_plans WHERE id=?", (plan_id,)).fetchone()
    return engine.serialize_session(conn, row)


@app.get("/api/practice/next")
def practice_next(topic_id: Optional[int] = None, reason_code: Optional[str] = None,
                  exclude: Optional[str] = Query(default=None),
                  user=Depends(get_current_user), conn=Depends(get_db)):
    ex = set()
    if exclude:
        for part in exclude.split(","):
            if part.strip().isdigit():
                ex.add(int(part))
    if topic_id is not None:
        res = engine.practice_for_topic(conn, user["id"], topic_id, reason_code, exclude=ex)
    else:
        res = engine.choose_adaptive(conn, user["id"], exclude=ex)
    if not res:
        raise HTTPException(status_code=404, detail="Нет доступных заданий")
    return res


# --------------------------------------------------------------------------- attempts

@app.post("/api/attempt")
def attempt(body: AttemptIn, user=Depends(get_current_user), conn=Depends(get_db)):
    mode = body.mode if body.mode in ("practice", "session", "diagnostic") else "practice"
    try:
        resp = engine.process_attempt(
            conn, user["id"], body.question_id, body.answer, body.time_spent, body.hints_used, mode, body.session_id
        )
    except ValueError:
        raise HTTPException(status_code=404, detail="Задание не найдено")
    if mode == "diagnostic" and not resp["is_correct"]:
        diag = engine.diagnose_attempt(conn, user["id"], resp["attempt_id"], None, None)
        resp.update({
            "needs_reason": False, "hypothesis": diag["hypothesis"], "explanation": diag["explanation"],
            "correct_answer": diag["correct_answer"], "misconception_note": diag.get("misconception_note"),
            "error_type": diag["error_type"], "error_label": diag["error_label"],
        })
    return resp


@app.post("/api/attempts/{attempt_id}/diagnose")
def diagnose(attempt_id: int, body: DiagnoseIn, user=Depends(get_current_user), conn=Depends(get_db)):
    try:
        return engine.diagnose_attempt(conn, user["id"], attempt_id, body.reason_code, body.explanation)
    except ValueError:
        raise HTTPException(status_code=404, detail="Попытка не найдена")


# --------------------------------------------------------------------------- analytics

@app.get("/api/errors")
def errors(user=Depends(get_current_user), conn=Depends(get_db)):
    return engine.errors_data(conn, user)


@app.get("/api/analytics")
def analytics(user=Depends(get_current_user), conn=Depends(get_db)):
    return engine.analytics_data(conn, user)


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "astra"}
