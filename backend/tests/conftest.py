"""Pytest fixtures: isolated SQLite database per test and an API test client."""
from __future__ import annotations

import os
import tempfile

os.environ.setdefault("ASTRA_AUTO_CREATE", "false")
os.environ.setdefault("ASTRA_SEED_DEMO", "false")
os.environ.setdefault("ASTRA_USE_COOKIES", "false")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.orm import sessionmaker

from app.core.database import Base, get_db
from app.core.config import settings
from app.core.rate_limit import reset_limits
from app.main import create_app
from app.services.seed import seed_content


def make_engine():
    path = os.path.join(tempfile.mkdtemp(), "test.db")
    from sqlalchemy import create_engine

    engine = create_engine(
        f"sqlite:///{path}", connect_args={"check_same_thread": False}, future=True
    )

    @event.listens_for(engine, "connect")
    def _fk(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


@pytest.fixture(autouse=True)
def _clean_rate_limits():
    reset_limits()
    yield
    reset_limits()


@pytest.fixture()
def session_factory():
    engine = make_engine()
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    with factory() as db:
        seed_content(db, content_path=settings.content_path)
    yield factory
    engine.dispose()


@pytest.fixture()
def db(session_factory):
    with session_factory() as session:
        yield session


@pytest.fixture()
def client(session_factory):
    app = create_app()

    def override_get_db():
        session = session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def register(client):
    def _register(email: str = "learner@example.com", password: str = "password123", name: str = "Ученик"):
        response = client.post(
            "/api/auth/register", json={"email": email, "password": password, "name": name}
        )
        assert response.status_code == 201, response.text
        data = response.json()
        return {"Authorization": f"Bearer {data['token']}"}, data["user"]

    return _register
