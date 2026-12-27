"""Graphing-calculator states saved on the server, with read-only share links."""
from __future__ import annotations

import json
import math
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..core.security import hash_token, new_token
from ..core.timeutil import iso, utcnow
from ..deps import get_current_user
from ..models import Graph, User
from ..schemas import GraphIn, GraphShareIn, GraphUpdate

router = APIRouter(prefix="/graphs", tags=["graphs"])

MAX_GRAPHS_PER_USER = 20
MAX_STATE_BYTES = 200 * 1024
MAX_EXPRESSIONS = 50
MAX_SLIDERS = 20
MAX_GEO_OBJECTS = 200
MAX_EXPRESSION_LENGTH = 2000
DEFAULT_VIEWPORT = {"xMin": -10.0, "xMax": 10.0, "yMin": -6.5, "yMax": 6.5}
DEFAULT_COLOR = "var(--blue)"


def _invalid() -> HTTPException:
    return HTTPException(status_code=422, detail="graph_state_invalid")


def _number(value: object, fallback: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return fallback
    number = float(value)
    if not math.isfinite(number):
        return fallback
    return number


def _clamp(value: float, low: float, high: float) -> float:
    return min(high, max(low, value))


def _text(value: object, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    return value[:limit]


def sanitize_state(raw: object) -> dict:
    """Same checks as sanitizeState on the frontend: version, expressions, sliders, viewport."""
    if not isinstance(raw, dict) or raw.get("version") != 1:
        raise _invalid()

    expressions_raw = raw.get("expressions")
    if expressions_raw is None:
        expressions_raw = []
    if not isinstance(expressions_raw, list) or len(expressions_raw) > MAX_EXPRESSIONS:
        raise _invalid()
    expressions = []
    for item in expressions_raw:
        if not isinstance(item, dict):
            continue
        expr_input = item.get("input")
        if expr_input is not None and not isinstance(expr_input, str):
            raise _invalid()
        expr_input = (expr_input or "")[:MAX_EXPRESSION_LENGTH]
        expr_id = _text(item.get("id"), 80) or f"expr-{uuid.uuid4().hex[:10]}"
        color = _text(item.get("color"), 60) or DEFAULT_COLOR
        expressions.append(
            {
                "id": expr_id,
                "input": expr_input,
                "color": color,
                "visible": item.get("visible") is not False,
            }
        )
    if not expressions:
        expressions = [{"id": f"expr-{uuid.uuid4().hex[:10]}", "input": "", "color": DEFAULT_COLOR, "visible": True}]

    sliders_raw = raw.get("sliders")
    if sliders_raw is None:
        sliders_raw = []
    if not isinstance(sliders_raw, list) or len(sliders_raw) > MAX_SLIDERS:
        raise _invalid()
    sliders = []
    for item in sliders_raw:
        if not isinstance(item, dict) or not isinstance(item.get("name"), str):
            continue
        name = item["name"][:20]
        low = _number(item.get("min"), -5.0)
        step = abs(_number(item.get("step"), 0.5)) or 0.5
        high = max(low + step, _number(item.get("max"), 5.0))
        value = _clamp(_number(item.get("value"), 1.0), low, high)
        initial = _clamp(_number(item.get("initial"), value), low, high)
        sliders.append(
            {"name": name, "min": low, "max": high, "step": step, "value": value, "initial": initial, "playing": False}
        )

    viewport_raw = raw.get("viewport")
    if viewport_raw is None:
        viewport_raw = {}
    if not isinstance(viewport_raw, dict):
        raise _invalid()
    viewport = {key: _number(viewport_raw.get(key), fallback) for key, fallback in DEFAULT_VIEWPORT.items()}
    if viewport["xMax"] <= viewport["xMin"] or viewport["yMax"] <= viewport["yMin"]:
        raise _invalid()

    geometry_raw = raw.get("geometry")
    objects: list[dict] = []
    if isinstance(geometry_raw, dict) and isinstance(geometry_raw.get("objects"), list):
        objects = [item for item in geometry_raw["objects"][:MAX_GEO_OBJECTS] if isinstance(item, dict)]

    guided_raw = raw.get("guided") if isinstance(raw.get("guided"), dict) else {}
    completed = guided_raw.get("completed")
    answers_raw = guided_raw.get("answers")
    answers = {
        str(key)[:80]: str(value)[:200]
        for key, value in list(answers_raw.items())[:100]
        if isinstance(key, str) and isinstance(value, str)
    } if isinstance(answers_raw, dict) else {}

    skill_id = raw.get("skillId")
    if isinstance(skill_id, bool) or not isinstance(skill_id, int):
        skill_id = None
    selected_raw = raw.get("selectedId")
    mode = raw.get("mode") if raw.get("mode") in ("graph", "geometry") else "graph"

    return {
        "version": 1,
        "mode": mode,
        "expressions": expressions,
        "sliders": sliders,
        "viewport": viewport,
        "selectedId": selected_raw[:80] if isinstance(selected_raw, str) else None,
        "guided": {
            "scenarioId": guided_raw.get("scenarioId")[:80] if isinstance(guided_raw.get("scenarioId"), str) else None,
            "completed": [item[:80] for item in completed[:100] if isinstance(item, str)] if isinstance(completed, list) else [],
            "answers": answers,
        },
        "geometry": {"objects": objects},
        "skillId": skill_id,
        "skillTitle": _text(raw.get("skillTitle"), 200),
        "topicTitle": _text(raw.get("topicTitle"), 200),
        "updatedAt": _text(raw.get("updatedAt"), 40) or iso(utcnow()),
    }


def _checked_state(raw: object) -> dict:
    if len(json.dumps(raw, ensure_ascii=False, default=str).encode("utf-8")) > MAX_STATE_BYTES:
        raise HTTPException(status_code=413, detail="graph_state_too_large")
    state = sanitize_state(raw)
    if len(json.dumps(state, ensure_ascii=False).encode("utf-8")) > MAX_STATE_BYTES:
        raise HTTPException(status_code=413, detail="graph_state_too_large")
    return state


def _clean_name(name: str) -> str:
    cleaned = name.strip()[:200]
    if not cleaned:
        raise HTTPException(status_code=422, detail="validation")
    return cleaned


def _own_graph(db: Session, graph_id: int, user: User) -> Graph:
    graph = db.get(Graph, graph_id)
    if graph is None or graph.user_id != user.id:
        raise HTTPException(status_code=404, detail="graph_not_found")
    return graph


def _summary(graph: Graph) -> dict:
    state = graph.state or {}
    return {
        "id": graph.id,
        "name": graph.name,
        "mode": state.get("mode", "graph"),
        "topic_title": state.get("topicTitle"),
        "skill_title": state.get("skillTitle"),
        "shared": graph.share_token_hash is not None,
        "created_at": iso(graph.created_at),
        "updated_at": iso(graph.updated_at),
    }


def _detail(graph: Graph) -> dict:
    return {**_summary(graph), "state": graph.state}


def _own_graphs(db: Session, user_id: int) -> list[Graph]:
    return list(
        db.execute(
            select(Graph).where(Graph.user_id == user_id).order_by(Graph.updated_at.desc(), Graph.id.desc())
        ).scalars()
    )


@router.get("")
def list_graphs(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = _own_graphs(db, current.id)
    return {"graphs": [_summary(graph) for graph in rows], "count": len(rows)}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_graph(body: GraphIn, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    count = db.execute(
        select(func.count()).select_from(Graph).where(Graph.user_id == current.id)
    ).scalar_one()
    if count >= MAX_GRAPHS_PER_USER:
        raise HTTPException(status_code=422, detail="graph_limit")
    state = _checked_state(body.state)
    graph = Graph(user_id=current.id, name=_clean_name(body.name), state=state)
    db.add(graph)
    db.commit()
    db.refresh(graph)
    return {"graph": _detail(graph)}


@router.get("/shared/{token}")
def shared_graph(token: str, db: Session = Depends(get_db)):
    """Read-only view of a graph by its share link. No sign-in needed."""
    token = token.strip()
    if len(token) < 10:
        raise HTTPException(status_code=404, detail="graph_not_found")
    graph = db.execute(
        select(Graph).where(Graph.share_token_hash == hash_token(token))
    ).scalar_one_or_none()
    if graph is None:
        raise HTTPException(status_code=404, detail="graph_not_found")
    return {"name": graph.name, "state": graph.state, "updated_at": iso(graph.updated_at)}


@router.get("/{graph_id}")
def get_graph(graph_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"graph": _detail(_own_graph(db, graph_id, current))}


@router.put("/{graph_id}")
def update_graph(
    graph_id: int,
    body: GraphUpdate,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    graph = _own_graph(db, graph_id, current)
    updates = body.model_dump(exclude_unset=True)
    if updates.get("name") is not None:
        graph.name = _clean_name(updates["name"])
    if updates.get("state") is not None:
        graph.state = _checked_state(updates["state"])
        graph.updated_at = utcnow()
    db.commit()
    db.refresh(graph)
    return {"graph": _detail(graph)}


@router.delete("/{graph_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_graph(graph_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    graph = _own_graph(db, graph_id, current)
    db.delete(graph)
    db.commit()
    return None


@router.post("/{graph_id}/share")
def share_graph(
    graph_id: int,
    body: GraphShareIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Turn the read-only link on (new token each time) or off."""
    graph = _own_graph(db, graph_id, current)
    token: str | None = None
    if body.enabled:
        token = new_token()
        graph.share_token_hash = hash_token(token)
    else:
        graph.share_token_hash = None
    db.commit()
    return {"shared": body.enabled, "token": token}
