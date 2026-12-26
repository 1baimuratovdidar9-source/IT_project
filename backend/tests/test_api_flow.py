"""End-to-end API flow: accounts, structure, practice, attempts, planner, analytics, privacy."""
from __future__ import annotations

import pytest


def flatten_tree(tree: dict) -> dict:
    skills = {}
    for subject in tree["subjects"]:
        for topic in subject["topics"]:
            for concept in topic["concepts"]:
                for group in concept["skill_groups"]:
                    for skill in group["skills"]:
                        skills[skill["title"]] = {
                            "skill": skill,
                            "subject": subject,
                            "topic": topic,
                            "concept": concept,
                            "group": group,
                        }
    return skills


def get_tree(client, headers):
    response = client.get("/api/knowledge/tree", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def question_id_by_prompt(client, headers, skill_id: int, prompt_start: str) -> dict:
    response = client.get("/api/questions", params={"skill_id": skill_id, "limit": 50}, headers=headers)
    assert response.status_code == 200
    for q in response.json()["questions"]:
        if q["prompt"].startswith(prompt_start):
            return q
    raise AssertionError(f"question not found: {prompt_start}")


def test_health_and_auth_required(client):
    assert client.get("/api/health").status_code == 200
    for method, url in [
        ("get", "/api/knowledge/tree"),
        ("get", "/api/recommendations"),
        ("get", "/api/planner/today"),
        ("get", "/api/analytics/overview"),
        ("get", "/api/questions"),
        ("get", "/api/attempts"),
        ("get", "/api/me/export"),
    ]:
        response = getattr(client, method)(url)
        assert response.status_code == 401, url


def test_register_login_logout_and_preferences(client, register):
    headers, user = register("new@example.com")
    assert user["email"] == "new@example.com"
    assert "ui_language" in user and user["ui_language"] == "ru"

    # Duplicate email is rejected.
    assert (
        client.post(
            "/api/auth/register",
            json={"email": "new@example.com", "password": "password123", "name": "Кто-то"},
        ).status_code
        == 409
    )
    # Short password and bad email are rejected.
    assert (
        client.post(
            "/api/auth/register",
            json={"email": "bad-email", "password": "password123", "name": "Тест"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/auth/register",
            json={"email": "ok@example.com", "password": "short", "name": "Тест"},
        ).status_code
        == 422
    )

    assert client.post("/api/auth/login", json={"email": "new@example.com", "password": "wrong-password"}).status_code == 401
    login = client.post("/api/auth/login", json={"email": "new@example.com", "password": "password123"})
    assert login.status_code == 200
    second_headers = {"Authorization": f"Bearer {login.json()['token']}"}
    assert client.get("/api/auth/me", headers=second_headers).json()["user"]["email"] == "new@example.com"

    assert client.post("/api/auth/logout", headers=second_headers).status_code == 200
    assert client.get("/api/auth/me", headers=second_headers).status_code == 401
    # The first session is still valid.
    assert client.get("/api/auth/me", headers=headers).status_code == 200


def test_12_interface_language_does_not_change_content_language(client, register):
    headers, _ = register("lang@example.com")
    tree = get_tree(client, headers)
    subject = tree["subjects"][0]
    assert subject["language"] == "ru"

    updated = client.patch("/api/me/preferences", json={"ui_language": "en"}, headers=headers)
    assert updated.status_code == 200
    assert updated.json()["user"]["ui_language"] == "en"
    assert updated.json()["user"]["content_language"] == "ru"

    # Content stays Russian: titles, questions and their language metadata are unchanged.
    tree_after = get_tree(client, headers)
    assert tree_after["subjects"][0]["title"] == "Математика"
    assert tree_after["subjects"][0]["language"] == "ru"
    first_skill = flatten_tree(tree_after)["Складывать и вычитать дроби"]["skill"]
    questions = client.get(
        "/api/questions", params={"skill_id": first_skill["id"]}, headers=headers
    ).json()["questions"]
    assert all(q["language"] == "ru" for q in questions)
    assert questions[0]["prompt"].startswith("Вычисли")

    # A separate content language preference does not translate stored content either.
    updated = client.patch("/api/me/preferences", json={"content_language": "kk"}, headers=headers)
    assert updated.json()["user"]["ui_language"] == "en"
    assert updated.json()["user"]["content_language"] == "kk"
    tree_kk = get_tree(client, headers)
    assert tree_kk["subjects"][0]["title"] == "Математика"
    assert tree_kk["subjects"][0]["language"] == "ru"


def test_vertical_slice_practice_attempt_and_history(client, register):
    headers, _ = register("flow@example.com")
    tree = get_tree(client, headers)
    skills = flatten_tree(tree)
    assert len(skills) == 67
    fractions = skills["Складывать и вычитать дроби"]["skill"]
    assert fractions["state"]["status"] == "UNASSESSED"
    assert fractions["state"]["mastery"] is None
    assert fractions["verified_questions"] == 2

    queue = client.get(
        "/api/practice/queue", params={"skill_id": fractions["id"], "count": 5}, headers=headers
    )
    assert queue.status_code == 200
    questions = queue.json()["questions"]
    assert len(questions) == 2
    # Answer data is hidden before an attempt.
    assert all("answer_spec" not in q and "explanation" not in q for q in questions)

    first, second = questions
    assert first["type"] == "short_answer"

    # The solution is available on demand; the client marks the next attempt with solution_seen.
    solution = client.get(f"/api/questions/{first['id']}/solution", headers=headers)
    assert solution.status_code == 200
    assert solution.json()["explanation"]
    assert "answer_spec" not in solution.json()

    # Malformed input is rejected and is not recorded as evidence.
    bad = client.post(
        f"/api/questions/{first['id']}/attempts", json={"answer": "abc"}, headers=headers
    )
    assert bad.status_code == 422
    assert bad.json()["detail"] == "invalid_answer_format"
    state = flatten_tree(get_tree(client, headers))["Складывать и вычитать дроби"]["skill"]["state"]
    assert state["attempts_count"] == 0

    wrong = client.post(
        f"/api/questions/{first['id']}/attempts",
        json={"answer": "0.5", "time_spent_seconds": 20, "confidence": "low"},
        headers=headers,
    )
    assert wrong.status_code == 201
    body = wrong.json()
    assert body["validation"] == {"code": "incorrect", "is_correct": False}
    assert body["correct_answer"] == "0,75"
    assert body["explanation"]
    update = body["skill_updates"][0]
    assert update["skill_id"] == fractions["id"]
    assert update["status"] == "PROVISIONAL"  # one mistake is not a confident diagnosis
    assert update["mastery"] == 0.0
    assert update["attempts_count"] == 1

    correct = client.post(
        f"/api/questions/{second['id']}/attempts", json={"answer": "0,25"}, headers=headers
    )
    assert correct.status_code == 201
    update = correct.json()["skill_updates"][0]
    assert update["status"] == "DEVELOPING"
    assert 0.49 <= update["mastery"] <= 0.51  # 0.8 / (0.8 + 0.8)
    assert update["correct_count"] == 1

    # Repeating the same question gives less evidence than the first time.
    repeat = client.post(
        f"/api/questions/{first['id']}/attempts",
        json={"answer": "0,75", "hints_used": True},
        headers=headers,
    )
    assert repeat.status_code == 201
    after = repeat.json()["skill_updates"][0]
    assert after["evidence_mass"] - update["evidence_mass"] < 0.8

    history = client.get("/api/attempts", headers=headers).json()["attempts"]
    assert len(history) == 3
    assert history[0]["question_id"] == first["id"]
    assert history[0]["hints_used"] is True
    assert history[-1]["is_correct"] is False

    detail = client.get(f"/api/knowledge/skills/{fractions['id']}", headers=headers).json()
    assert detail["state"]["attempts_count"] == 3
    assert detail["review"] is not None  # independent correct answer scheduled a review
    assert detail["path"]["topic"]["title"] == "Дроби"

    # Recalculation rebuilds the same estimates from stored attempts.
    recalculation = client.post("/api/knowledge/recalculate", headers=headers)
    assert recalculation.status_code == 200
    assert recalculation.json()["skills_recalculated"] == 1
    detail_after = client.get(f"/api/knowledge/skills/{fractions['id']}", headers=headers).json()
    assert detail_after["state"]["mastery"] == after["mastery"]
    assert detail_after["state"]["evidence_mass"] == after["evidence_mass"]
    assert len(client.get("/api/attempts", headers=headers).json()["attempts"]) == 3


def test_learners_control_export_and_delete(client, register, session_factory):
    from sqlalchemy import func, select

    from app.models import Attempt, User

    headers, user = register("privacy@example.com")
    tree = get_tree(client, headers)
    fractions = flatten_tree(tree)["Складывать и вычитать дроби"]["skill"]
    queue = client.get(
        "/api/practice/queue", params={"skill_id": fractions["id"]}, headers=headers
    ).json()["questions"]
    client.post(f"/api/questions/{queue[0]['id']}/attempts", json={"answer": "0,75"}, headers=headers)
    client.post(
        "/api/goals", json={"title": "Цель", "subject_id": tree["subjects"][0]["id"]}, headers=headers
    )

    exported = client.get("/api/me/export", headers=headers)
    assert exported.status_code == 200
    data = exported.json()
    assert data["user"]["email"] == "privacy@example.com"
    assert "password_hash" not in data["user"]
    assert len(data["attempts"]) == 1
    assert data["goals"][0]["title"] == "Цель"
    assert data["derived_states"][0]["model_version"] == "mastery-baseline-v1"

    # Account deletion requires the password.
    assert client.request("DELETE", "/api/me", json={"password": "wrong"}, headers=headers).status_code == 400
    deleted = client.request("DELETE", "/api/me", json={"password": "password123"}, headers=headers)
    assert deleted.status_code == 204
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert (
        client.post("/api/auth/login", json={"email": "privacy@example.com", "password": "password123"}).status_code
        == 401
    )
    with session_factory() as db:
        assert db.execute(select(func.count(Attempt.id))).scalar_one() == 0
        assert db.execute(select(func.count(User.id)).where(User.email == "privacy@example.com")).scalar_one() == 0


def test_password_change(client, register):
    headers, _ = register("pwd@example.com")
    assert (
        client.post(
            "/api/me/password",
            json={"current_password": "wrong", "new_password": "newpassword123"},
            headers=headers,
        ).status_code
        == 400
    )
    changed = client.post(
        "/api/me/password",
        json={"current_password": "password123", "new_password": "newpassword123"},
        headers=headers,
    )
    assert changed.status_code == 200
    assert (
        client.post("/api/auth/login", json={"email": "pwd@example.com", "password": "password123"}).status_code
        == 401
    )
    assert (
        client.post("/api/auth/login", json={"email": "pwd@example.com", "password": "newpassword123"}).status_code
        == 200
    )


def test_10_invalid_own_question_is_not_saved_and_valid_one_stays_unverified(client, register):
    headers, user = register("author@example.com")
    tree = get_tree(client, headers)
    fraction_skill = flatten_tree(tree)["Складывать и вычитать дроби"]["skill"]

    invalid_payload = {
        "prompt": "Плохое задание",
        "type": "single_choice",
        "options": [{"id": "a", "text": "1"}, {"id": "b", "text": "2"}],
        "answer_spec": {"correct_option_id": "zzz"},
        "difficulty": 2,
        "language": "ru",
        "skills": [{"skill_id": fraction_skill["id"], "weight": 1.0, "is_primary": True}],
    }
    response = client.post("/api/questions", json=invalid_payload, headers=headers)
    assert response.status_code == 422
    assert "invalid_question" in response.json()["detail"]

    no_skills = {**invalid_payload, "answer_spec": {"correct_option_id": "a"}, "skills": []}
    assert client.post("/api/questions", json=no_skills, headers=headers).status_code == 422

    valid_payload = {
        "prompt": "Сократи дробь 10/20. Ответь числом.",
        "type": "short_answer",
        "answer_spec": {"mode": "number", "value": "0.5"},
        "explanation": "10/20 = 1/2 = 0,5.",
        "difficulty": 1,
        "language": "ru",
        "skills": [{"skill_id": fraction_skill["id"], "weight": 1.0, "is_primary": True}],
    }
    created = client.post("/api/questions", json=valid_payload, headers=headers)
    assert created.status_code == 201, created.text
    question = created.json()["question"]
    assert question["status"] == "user_submitted"
    assert question["owner_id"] == user["id"]
    assert question["answer_spec"] == {"mode": "number", "value": "0.5"}

    # The learner's question is available to the author in "mine" but not in trusted practice.
    mine = client.get(
        "/api/practice/queue", params={"skill_id": fraction_skill["id"], "source": "mine"}, headers=headers
    ).json()["questions"]
    assert [q["id"] for q in mine] == [question["id"]]
    verified = client.get(
        "/api/practice/queue", params={"skill_id": fraction_skill["id"], "source": "verified"}, headers=headers
    ).json()["questions"]
    assert question["id"] not in [q["id"] for q in verified]

    # The author can edit it before any attempt exists; another learner cannot see it.
    second_headers, _ = register("other@example.com")
    assert client.get(f"/api/questions/{question['id']}", headers=second_headers).status_code == 404
    assert (
        client.patch(f"/api/questions/{question['id']}", json={"prompt": "Новое условие"}, headers=second_headers).status_code
        == 404
    )
    assert (
        client.patch(f"/api/questions/{question['id']}", json={"prompt": "Новое условие"}, headers=headers).status_code
        == 200
    )

    # Verified content is read-only for learners.
    verified_question = verified[0]
    assert (
        client.patch(f"/api/questions/{verified_question['id']}", json={"prompt": "Взлом"}, headers=headers).status_code
        == 403
    )
    assert client.request("DELETE", f"/api/questions/{verified_question['id']}", headers=headers).status_code == 403

    # After the first attempt the own question is kept intact for history.
    attempt = client.post(f"/api/questions/{question['id']}/attempts", json={"answer": "0,5"}, headers=headers)
    assert attempt.status_code == 201
    assert attempt.json()["validation"]["is_correct"] is True
    assert client.request("DELETE", f"/api/questions/{question['id']}", headers=headers).status_code == 409


def test_own_subject_structure_crud_and_permissions(client, register):
    headers, _ = register("builder@example.com")
    tree = get_tree(client, headers)
    builtin_subject = tree["subjects"][0]
    assert builtin_subject["is_builtin"] is True

    # Built-in content is read-only.
    assert client.patch(f"/api/knowledge/subjects/{builtin_subject['id']}", json={"title": "X"}, headers=headers).status_code == 403
    assert client.request("DELETE", f"/api/knowledge/subjects/{builtin_subject['id']}", headers=headers).status_code == 403
    builtin_topic = builtin_subject["topics"][0]
    assert client.post("/api/knowledge/topics", json={"subject_id": builtin_subject["id"], "title": "X"}, headers=headers).status_code == 403
    assert client.request("DELETE", f"/api/knowledge/topics/{builtin_topic['id']}", headers=headers).status_code == 403

    subject = client.post("/api/knowledge/subjects", json={"title": "Мой курс", "description": "Личное"}, headers=headers)
    assert subject.status_code == 201
    subject_id = subject.json()["id"]
    topic = client.post("/api/knowledge/topics", json={"subject_id": subject_id, "title": "Тема"}, headers=headers)
    assert topic.status_code == 201
    topic_id = topic.json()["id"]
    concept = client.post("/api/knowledge/concepts", json={"topic_id": topic_id, "title": "Понятие"}, headers=headers)
    concept_id = concept.json()["id"]
    group = client.post("/api/knowledge/skill-groups", json={"concept_id": concept_id, "title": "Группа"}, headers=headers)
    group_id = group.json()["id"]
    skill = client.post(
        "/api/knowledge/skills",
        json={"skill_group_id": group_id, "title": "Навык", "description": "Описание"},
        headers=headers,
    )
    assert skill.status_code == 201
    skill_id = skill.json()["id"]

    # Rename nodes and create a subskill (optional parent link).
    assert client.patch(f"/api/knowledge/topics/{topic_id}", json={"title": "Тема 2"}, headers=headers).json()["title"] == "Тема 2"
    subskill = client.post(
        "/api/knowledge/skills",
        json={"skill_group_id": group_id, "title": "Поднавык", "parent_skill_id": skill_id},
        headers=headers,
    )
    assert subskill.status_code == 201
    assert subskill.json()["parent_skill_id"] == skill_id
    assert (
        client.patch(f"/api/knowledge/skills/{skill_id}", json={"parent_skill_id": skill_id}, headers=headers).status_code
        == 422
    )

    # Another learner cannot see or edit own subject content.
    other_headers, _ = register("intruder@example.com")
    assert client.patch(f"/api/knowledge/topics/{topic_id}", json={"title": "Чужая"}, headers=other_headers).status_code == 403
    assert client.get(f"/api/knowledge/skills/{skill_id}", headers=other_headers).status_code == 404

    # Add a question to the own skill and practise it, then attempt.
    own_question = client.post(
        "/api/questions",
        json={
            "prompt": "Мой вопрос",
            "type": "short_answer",
            "answer_spec": {"mode": "text", "accepted": ["да"]},
            "difficulty": 1,
            "language": "ru",
            "skills": [{"skill_id": skill_id, "weight": 1.0, "is_primary": True}],
        },
        headers=headers,
    )
    assert own_question.status_code == 201, own_question.text
    qid = own_question.json()["question"]["id"]
    queue = client.get(
        "/api/practice/queue", params={"skill_id": skill_id, "source": "all"}, headers=headers
    ).json()["questions"]
    assert [q["id"] for q in queue] == [qid]
    attempt = client.post(f"/api/questions/{qid}/attempts", json={"answer": "Да"}, headers=headers)
    assert attempt.status_code == 201
    assert attempt.json()["validation"]["is_correct"] is True

    tree_after = get_tree(client, headers)
    own_subjects = [s for s in tree_after["subjects"] if s["id"] == subject_id]
    assert own_subjects and own_subjects[0]["editable"] is True

    # Structure with questions cannot be deleted silently.
    assert client.request("DELETE", f"/api/knowledge/skills/{skill_id}", headers=headers).status_code == 409
    assert client.request("DELETE", f"/api/knowledge/topics/{topic_id}", headers=headers).status_code == 409

    # Subskill without questions can be deleted.
    assert client.request("DELETE", f"/api/knowledge/skills/{subskill.json()['id']}", headers=headers).status_code == 204
    # Verified practice in own skill stays empty: recommendations never use it.
    recs = client.get("/api/recommendations", params={"limit": 10}, headers=headers).json()["recommendations"]
    assert all(r["skill_id"] != skill_id for r in recs)


def test_planner_goals_feedback_and_analytics(client, register):
    headers, _ = register("planner@example.com")
    tree = get_tree(client, headers)
    math_subject_id = tree["subjects"][0]["id"]
    fractions = flatten_tree(tree)["Складывать и вычитать дроби"]["skill"]

    today = client.get("/api/planner/today", headers=headers)
    assert today.status_code == 200
    plan = today.json()
    assert set(plan) >= {"date", "reviews", "recommendations", "goals"}
    assert plan["reviews"] == []
    assert len(plan["recommendations"]) == 3
    first_skill_id = plan["recommendations"][0]["skill_id"]

    # A goal is stored and appears in the plan; an archived goal disappears.
    goal = client.post(
        "/api/goals",
        json={"title": "Подтянуть математику", "subject_id": math_subject_id, "target_date": "2027-01-31"},
        headers=headers,
    )
    assert goal.status_code == 201
    goal_id = goal.json()["goal"]["id"]
    assert client.post("/api/goals", json={"title": "x", "subject_id": 99999}, headers=headers).status_code == 422
    plan = client.get("/api/planner/today", headers=headers).json()
    assert plan["goals"][0]["title"] == "Подтянуть математику"
    assert plan["goals"][0]["subject_title"] == "Математика"
    assert all(r["goal_title"] == "Подтянуть математику" for r in plan["recommendations"][:3])
    assert client.patch(f"/api/goals/{goal_id}", json={"status": "archived"}, headers=headers).status_code == 200
    assert client.get("/api/planner/today", headers=headers).json()["goals"] == []

    # Another learner cannot edit the goal.
    other_headers, _ = register("other2@example.com")
    assert client.patch(f"/api/goals/{goal_id}", json={"title": "Чужая"}, headers=other_headers).status_code == 404

    # Skipping a recommendation removes it from today's plan but keeps the history.
    skipped = client.post(
        "/api/recommendations/feedback",
        json={"skill_id": first_skill_id, "action": "diagnostic", "decision": "skipped"},
        headers=headers,
    )
    assert skipped.status_code == 201
    plan_after = client.get("/api/planner/today", headers=headers).json()
    assert all(r["skill_id"] != first_skill_id for r in plan_after["recommendations"])
    assert client.post(
        "/api/recommendations/feedback",
        json={"skill_id": 99999, "action": "diagnostic", "decision": "skipped"},
        headers=headers,
    ).status_code == 404

    # Make two attempts: correct independent and wrong.
    queue = client.get("/api/practice/queue", params={"skill_id": fractions["id"]}, headers=headers).json()["questions"]
    client.post(f"/api/questions/{queue[0]['id']}/attempts", json={"answer": "0,75"}, headers=headers)
    client.post(f"/api/questions/{queue[1]['id']}/attempts", json={"answer": "0,5"}, headers=headers)

    analytics = client.get("/api/analytics/overview", headers=headers)
    assert analytics.status_code == 200
    data = analytics.json()
    assert data["observed"]["attempts_total"] == 2
    assert data["observed"]["correct_total"] == 1
    assert data["observed"]["accuracy"] == 0.5
    assert data["estimated"]["skills_total"] == 67
    assert data["estimated"]["skills_assessed"] == 1
    assert data["estimated"]["evidence_coverage"] == round(1 / 67, 3)
    assert data["estimated"]["status_counts"]["DEVELOPING"] == 1
    assert data["estimated"]["status_counts"]["UNASSESSED"] == 66
    assert len(data["activity"]) == 28
    assert data["recent_attempts"][0]["prompt"]
    assert data["recent_attempts"][0]["skill_title"] == "Складывать и вычитать дроби"
    topic = next(t for t in data["topics"] if t["title"] == "Дроби")
    assert topic["skills_total"] == 4
    assert topic["skills_assessed"] == 1
    assert topic["avg_mastery"] is not None  # unassessed skills are not averaged as zero
    assert data["needing_attention"][0]["explanation_short"]


def test_13_core_flow_has_no_ai_dependency(client, register):
    """No AI settings, keys or external calls are needed: the whole flow is deterministic."""
    headers, _ = register("noai@example.com")
    tree = get_tree(client, headers)
    fractions = flatten_tree(tree)["Складывать и вычитать дроби"]["skill"]
    queue = client.get("/api/practice/queue", params={"skill_id": fractions["id"]}, headers=headers).json()["questions"]
    result = client.post(f"/api/questions/{queue[0]['id']}/attempts", json={"answer": "0,75"}, headers=headers)
    assert result.status_code == 201
    assert result.json()["validation"]["is_correct"] is True
    assert client.get("/api/health").json()["status"] == "ok"
