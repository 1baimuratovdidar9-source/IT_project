"""Recommendations, planner and goals."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..deps import get_current_user
from ..domain.planner import today_plan
from ..domain.recommendations import build_recommendations
from ..domain.session import today_session
from ..models import Goal, RecommendationFeedback, Subject, User
from ..schemas import FeedbackIn, GoalCreate, GoalUpdate
from ..services.localization import translator
from ..services.question_access import require_accessible_skill

router = APIRouter(tags=["planning"])


def goal_view(goal: Goal, subject_title: str | None) -> dict:
    return {
        "id": goal.id,
        "title": goal.title,
        "subject_id": goal.subject_id,
        "subject_title": subject_title,
        "target_date": goal.target_date.isoformat() if goal.target_date else None,
        "status": goal.status,
    }


def _check_subject(db: Session, subject_id: int | None, user: User) -> None:
    if subject_id is None:
        return
    subject = db.get(Subject, subject_id)
    if subject is None or not (subject.is_builtin or subject.owner_id == user.id):
        raise HTTPException(status_code=422, detail="unknown_or_unavailable_subject")


@router.get("/recommendations")
def recommendations(
    limit: int = Query(default=3, ge=1, le=10),
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {"recommendations": build_recommendations(db, current, limit=limit)}


@router.post("/recommendations/feedback", status_code=status.HTTP_201_CREATED)
def recommendation_feedback(
    body: FeedbackIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_accessible_skill(db, body.skill_id, current)
    feedback = RecommendationFeedback(
        user_id=current.id,
        skill_id=body.skill_id,
        action=body.action,
        decision=body.decision,
    )
    db.add(feedback)
    db.commit()
    return {"ok": True, "decision": feedback.decision, "skill_id": feedback.skill_id}


@router.get("/planner/today")
def planner_today(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return today_plan(db, current)


@router.get("/session/today")
def session_today(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return today_session(db, current)


@router.get("/goals")
def list_goals(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    tr = translator(current)
    rows = db.execute(
        select(Goal, Subject)
        .outerjoin(Subject, Subject.id == Goal.subject_id)
        .where(Goal.user_id == current.id)
        .order_by(Goal.created_at)
    ).all()
    return {"goals": [goal_view(goal, tr.subject_title(subject) if subject else None) for goal, subject in rows]}


@router.post("/goals", status_code=status.HTTP_201_CREATED)
def create_goal(body: GoalCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _check_subject(db, body.subject_id, current)
    goal = Goal(
        user_id=current.id,
        title=body.title.strip(),
        subject_id=body.subject_id,
        target_date=body.target_date,
        status="active",
    )
    db.add(goal)
    db.commit()
    db.refresh(goal)
    subject_title = None
    if goal.subject_id is not None:
        subject = db.get(Subject, goal.subject_id)
        subject_title = translator(current).subject_title(subject) if subject else None
    return {"goal": goal_view(goal, subject_title)}


def _own_goal(db: Session, goal_id: int, user: User) -> Goal:
    goal = db.get(Goal, goal_id)
    if goal is None or goal.user_id != user.id:
        raise HTTPException(status_code=404, detail="goal_not_found")
    return goal


@router.patch("/goals/{goal_id}")
def update_goal(
    goal_id: int,
    body: GoalUpdate,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = _own_goal(db, goal_id, current)
    data = body.model_dump(exclude_unset=True)
    if "subject_id" in data:
        _check_subject(db, data["subject_id"], current)
        goal.subject_id = data["subject_id"]
    if "title" in data and data["title"]:
        goal.title = data["title"].strip()
    if "target_date" in data:
        goal.target_date = data["target_date"]
    if "status" in data and data["status"]:
        goal.status = data["status"]
    db.commit()
    subject_title = None
    if goal.subject_id is not None:
        subject = db.get(Subject, goal.subject_id)
        subject_title = translator(current).subject_title(subject) if subject else None
    return {"goal": goal_view(goal, subject_title)}


@router.delete("/goals/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal(goal_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    goal = _own_goal(db, goal_id, current)
    db.delete(goal)
    db.commit()
    return None
