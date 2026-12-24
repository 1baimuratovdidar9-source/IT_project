"""SQLite storage for Axiom. Every user answer is stored as a separate event."""
import hashlib
import os
import secrets
import sqlite3
from datetime import datetime, timezone

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.environ.get("AXIOM_DB", os.path.join(BASE_DIR, "axiom.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    theme TEXT NOT NULL DEFAULT 'dark',
    daily_minutes INTEGER NOT NULL DEFAULT 30,
    onboarded INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_tokens (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS topics (
    id INTEGER PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    short_title TEXT NOT NULL,
    cluster TEXT NOT NULL,
    description TEXT NOT NULL,
    order_index INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS topic_edges (
    from_topic_id INTEGER NOT NULL,
    to_topic_id INTEGER NOT NULL,
    PRIMARY KEY (from_topic_id, to_topic_id)
);

CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    topic_id INTEGER NOT NULL,
    prompt TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'numeric',
    options TEXT NOT NULL DEFAULT '[]',
    answer TEXT NOT NULL,
    difficulty INTEGER NOT NULL DEFAULT 1,
    hint TEXT NOT NULL DEFAULT '',
    explanation TEXT NOT NULL DEFAULT '',
    misconceptions TEXT NOT NULL DEFAULT '[]',
    is_transfer INTEGER NOT NULL DEFAULT 0,
    is_challenge INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    topic_id INTEGER NOT NULL,
    is_correct INTEGER NOT NULL,
    answer_given TEXT NOT NULL DEFAULT '',
    time_spent REAL NOT NULL DEFAULT 0,
    hints_used INTEGER NOT NULL DEFAULT 0,
    error_type TEXT,
    user_explanation TEXT,
    mode TEXT NOT NULL DEFAULT 'practice',
    session_id INTEGER,
    mastery_before REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge (
    user_id INTEGER NOT NULL,
    topic_id INTEGER NOT NULL,
    mastery REAL NOT NULL DEFAULT 0.3,
    confidence REAL NOT NULL DEFAULT 0,
    stability REAL NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0,
    last_reviewed TEXT,
    next_review TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, topic_id)
);

CREATE TABLE IF NOT EXISTS user_ratings (
    user_id INTEGER NOT NULL,
    topic_id INTEGER NOT NULL,
    value INTEGER NOT NULL,
    PRIMARY KEY (user_id, topic_id)
);

CREATE TABLE IF NOT EXISTS snapshots (
    user_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    score REAL NOT NULL,
    mastered INTEGER NOT NULL,
    attempts INTEGER NOT NULL,
    PRIMARY KEY (user_id, date)
);

CREATE TABLE IF NOT EXISTS session_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    items TEXT NOT NULL DEFAULT '[]',
    completed TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attempts_user ON attempts(user_id, id);
CREATE INDEX IF NOT EXISTS idx_attempts_user_date ON attempts(user_id, created_at);
"""


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def get_conn():
    conn = sqlite3.connect(DB_PATH, timeout=20)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"{salt}${digest}"


def verify_password(password, stored):
    try:
        salt, _ = stored.split("$", 1)
    except ValueError:
        return False
    return secrets.compare_digest(hash_password(password, salt), stored)


def init_db():
    conn = get_conn()
    conn.executescript(SCHEMA)
    from . import seed_data

    seed_data.seed_all(conn)
    conn.commit()
    conn.close()
