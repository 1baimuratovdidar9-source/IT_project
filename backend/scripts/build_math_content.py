"""Build backend/app/content/math.json from the prototype seed data.

Usage (from repository root):
    python backend/scripts/build_math_content.py

The prototype bank has 84 math questions. This script maps every question to one primary
skill in the new hierarchy and writes a single JSON file that the MVP seeds from.
"""
from __future__ import annotations

import json
import sys
import types
from decimal import Decimal, InvalidOperation
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PROTO_BACKEND = ROOT / "prototype" / "backend"
OUT = ROOT / "backend" / "app" / "content" / "math.json"

# --- Structure definition -------------------------------------------------------------------

STRUCTURE = [
    ("fractions", "Дроби", "Действия с обыкновенными и десятичными дробями.",
     [("fractions_ops", "Действия с дробями", [
         ("fractions_arith", "Арифметика дробей", [
             ("fractions_add_sub", "Складывать и вычитать дроби",
              "Приводить дроби к общему знаменателю и выполнять сложение и вычитание."),
             ("fractions_mul_div", "Умножать и делить дроби",
              "Умножать и делить дроби, сокращать результат."),
             ("fractions_reduce", "Сокращать дроби",
              "Находить общий делитель числителя и знаменателя и сокращать дробь."),
         ]),
         ("fraction_whole", "Часть и целое", [
             ("fraction_of_number", "Находить дробь от числа и число по его доле",
              "Находить часть целого по дроби и восстанавливать целое по части."),
         ]),
     ])]),
    ("percents", "Проценты", "Процент от числа, число по проценту, изменение величины.",
     [("percents_basic", "Проценты", [
         ("percent_calc", "Процент от числа и число по проценту", [
             ("percent_of_number", "Находить процент от числа",
              "Переводить проценты в долю и находить процент от величины."),
             ("number_by_percent", "Находить число по его проценту",
              "Восстанавливать целое по известной части, заданной в процентах."),
         ]),
         ("percent_change_group", "Изменение величины", [
             ("percent_change", "Считать изменение величины в процентах",
              "Находить новую величину после повышения или снижения на процент и итоговое изменение."),
         ]),
     ])]),
    ("proportions", "Пропорции", "Отношения и пропорции, масштаб и задачи на части.",
     [("proportions_basic", "Отношения и пропорции", [
         ("proportions_group", "Пропорции", [
             ("proportion_solve", "Решать пропорции",
              "Применять основное свойство пропорции и находить неизвестный член."),
             ("proportion_problems", "Решать задачи с пропорциями",
              "Составлять пропорцию по условию: цена, масштаб, рецепт."),
         ]),
     ])]),
    ("expressions", "Выражения и раскрытие скобок", "Раскрытие скобок, подобные слагаемые, общий множитель.",
     [("expressions_basic", "Выражения с переменными", [
         ("expressions_transform", "Преобразование выражений", [
             ("expand_brackets", "Раскрывать скобки",
              "Умножать число на каждое слагаемое в скобках, учитывать знак."),
             ("simplify_expressions", "Упрощать выражения",
              "Раскрывать скобки и приводить подобные слагаемые."),
             ("common_factor", "Выносить общий множитель за скобки",
              "Находить общий делитель коэффициентов и выносить его за скобки."),
         ]),
     ])]),
    ("identities", "Формулы сокращённого умножения", "Квадрат суммы и разности, разность квадратов.",
     [("identities_basic", "Формулы сокращённого умножения", [
         ("identities_group", "Формулы", [
             ("square_of_sum_diff", "Применять квадрат суммы и разности",
              "Раскрывать (a ± b)² и применять формулу для устного счёта."),
             ("difference_of_squares", "Применять разность квадратов",
              "Сворачивать и раскрывать (a − b)(a + b)."),
         ]),
     ])]),
    ("linear", "Линейные уравнения", "Решение уравнений вида ax + b = c и уравнения по условию.",
     [("linear_basic", "Линейные уравнения", [
         ("linear_group", "Решение уравнений", [
             ("linear_equations", "Решать линейные уравнения",
              "Раскрывать скобки, переносить слагаемые и находить корень."),
             ("equation_from_context", "Составлять уравнение по условию",
              "Переводить текстовое условие в линейное уравнение и решать его."),
         ]),
     ])]),
    ("systems", "Системы уравнений", "Решение систем двух уравнений подстановкой и сложением.",
     [("systems_basic", "Системы уравнений", [
         ("systems_group", "Методы решения", [
             ("systems_linear", "Решать линейные системы",
              "Решать системы двух линейных уравнений сложением и подстановкой."),
             ("systems_nonlinear", "Решать системы с квадратным уравнением",
              "Подставлять выражение из линейного уравнения в квадратное."),
         ]),
     ])]),
    ("quadratics", "Квадратные уравнения", "Дискриминант, формула корней, теорема Виета.",
     [("quadratics_basic", "Квадратные уравнения", [
         ("quadratics_roots", "Корни уравнения", [
             ("quadratic_discriminant", "Находить корни через дискриминант",
              "Вычислять дискриминант и применять формулу корней."),
             ("quadratic_vieta", "Применять теорему Виета",
              "Находить сумму и произведение корней без вычисления корней."),
         ]),
         ("quadratics_analysis", "Анализ и применение", [
             ("quadratic_analysis", "Анализировать число корней и параметры",
              "Определять число корней по дискриминанту и находить параметр."),
             ("quadratic_models", "Составлять квадратное уравнение по условию",
              "Переводить условие задачи в квадратное уравнение."),
         ]),
     ])]),
    ("functions", "Функции и графики", "Значение функции, линейная функция, преобразования графика.",
     [("functions_basic", "Функции", [
         ("functions_values", "Значения и графики", [
             ("function_value", "Находить значение функции",
              "Подставлять аргумент в формулу функции и находить нули функции."),
             ("function_graph", "Читать график функции",
              "Находить коэффициенты линейной функции и понимать сдвиги графика."),
         ]),
         ("functions_apply", "Применение", [
             ("function_models", "Составлять функцию по условию",
              "Записывать зависимость между величинами в виде формулы."),
         ]),
     ])]),
    ("quadratic_functions", "Квадратичная функция", "Парабола, вершина, нули и наибольшие значения.",
     [("qfunctions_basic", "Квадратичная функция", [
         ("parabola_group", "Парабола", [
             ("parabola_vertex", "Находить вершину и значения параболы",
              "Вычислять координаты вершины и наибольшее или наименьшее значение."),
             ("parabola_properties", "Анализировать свойства параболы",
              "Находить нули функции, пересечения с осью x и время в модели движения."),
         ]),
     ])]),
    ("triangles", "Треугольники и теорема Пифагора", "Прямоугольный треугольник, теорема Пифагора, площадь.",
     [("triangles_basic", "Прямоугольный треугольник", [
         ("pythagoras_group", "Теорема Пифагора", [
             ("pythagoras", "Применять теорему Пифагора",
              "Находить гипотенузу и катет, распознавать прямоугольный треугольник."),
             ("right_triangle_area", "Находить площадь прямоугольного треугольника",
              "Вычислять площадь как половину произведения катетов."),
         ]),
     ])]),
    ("similarity", "Подобие фигур", "Подобные треугольники, коэффициент подобия, площади и периметры.",
     [("similarity_basic", "Подобие фигур", [
         ("similarity_group", "Подобные треугольники", [
             ("similarity_coefficient", "Находить коэффициент подобия",
              "Связывать коэффициент подобия со сторонами, площадями и периметрами."),
             ("similarity_problems", "Применять подобие в задачах",
              "Использовать пропорции сторон в реальных ситуациях."),
         ]),
     ])]),
    ("word_problems", "Текстовые задачи", "Перевод условия в уравнение: движение, работа, смеси.",
     [
         ("word_motion", "Движение и работа", [
             ("word_motion_group", "Задачи на движение и работу", [
                 ("motion_work_problems", "Решать задачи на движение и работу",
                  "Применять формулы скорости и совместной производительности."),
             ]),
         ]),
         ("word_parts", "Части, смеси и цифры", [
             ("word_parts_group", "Задачи на части и смеси", [
                 ("part_whole_problems", "Решать задачи на части и доли",
                  "Обозначать неизвестное и составлять уравнение по условию."),
                 ("mixture_digit_problems", "Решать задачи на смеси и цифры",
                  "Считать концентрацию смеси и составлять уравнение для цифр числа."),
             ]),
         ]),
     ]),
]

RELATIONS = [
    ("fraction_of_number", "percent_of_number", "PREREQUISITE"),
    ("percent_of_number", "percent_change", "PREREQUISITE"),
    ("expand_brackets", "linear_equations", "PREREQUISITE"),
    ("expand_brackets", "equation_from_context", "PREREQUISITE"),
    ("linear_equations", "systems_linear", "PREREQUISITE"),
    ("linear_equations", "quadratic_discriminant", "PREREQUISITE"),
    ("square_of_sum_diff", "quadratic_discriminant", "PREREQUISITE"),
    ("quadratic_discriminant", "quadratic_vieta", "PREREQUISITE"),
    ("proportion_solve", "proportion_problems", "PREREQUISITE"),
    ("proportion_solve", "similarity_problems", "PREREQUISITE"),
    ("proportion_problems", "similarity_problems", "PREREQUISITE"),
    ("function_value", "function_graph", "PREREQUISITE"),
    ("quadratic_discriminant", "parabola_properties", "PREREQUISITE"),
    ("similarity_coefficient", "similarity_problems", "PREREQUISITE"),
]

# Question index (in prototype seed order) -> skill slug.
MAPPING = {
    **{i: "fractions_add_sub" for i in (0, 1)},
    **{i: "fractions_mul_div" for i in (2, 3)},
    4: "fractions_reduce",
    **{i: "fraction_of_number" for i in (5, 6)},
    **{i: "percent_of_number" for i in (7, 8, 12)},
    11: "number_by_percent",
    **{i: "percent_change" for i in (9, 10, 13)},
    **{i: "proportion_solve" for i in (15, 16, 19)},
    **{i: "proportion_problems" for i in (14, 17, 18)},
    **{i: "expand_brackets" for i in (20, 21, 22)},
    **{i: "simplify_expressions" for i in (23, 25, 26)},
    24: "common_factor",
    **{i: "square_of_sum_diff" for i in (27, 29, 31, 32)},
    **{i: "difference_of_squares" for i in (28, 30)},
    **{i: "linear_equations" for i in (33, 34, 35, 36, 37)},
    **{i: "equation_from_context" for i in (38, 39)},
    **{i: "systems_linear" for i in (40, 41, 42, 43)},
    44: "systems_nonlinear",
    **{i: "quadratic_discriminant" for i in (45, 46, 47)},
    49: "quadratic_vieta",
    **{i: "quadratic_analysis" for i in (48, 51)},
    50: "quadratic_models",
    **{i: "function_value" for i in (52, 53, 54, 58)},
    **{i: "function_graph" for i in (55, 56)},
    57: "function_models",
    **{i: "parabola_vertex" for i in (59, 60, 64)},
    **{i: "parabola_properties" for i in (61, 62, 63)},
    **{i: "pythagoras" for i in (65, 66, 68, 69, 70, 71)},
    67: "right_triangle_area",
    **{i: "similarity_coefficient" for i in (72, 73, 74, 77)},
    **{i: "similarity_problems" for i in (75, 76)},
    **{i: "motion_work_problems" for i in (78, 80)},
    **{i: "part_whole_problems" for i in (79, 81)},
    **{i: "mixture_digit_problems" for i in (82, 83)},
}

OPTION_IDS = ["a", "b", "c", "d", "e", "f", "g", "h"]


def load_prototype_seed():
    sys.path.insert(0, str(PROTO_BACKEND))
    app_stub = types.ModuleType("app")
    app_stub.__path__ = [str(PROTO_BACKEND / "app")]
    sys.modules["app"] = app_stub
    db_stub = types.ModuleType("app.db")
    db_stub.hash_password = lambda p: p
    sys.modules["app.db"] = db_stub
    import app.seed_data as seed_data  # type: ignore

    return seed_data


def build() -> dict:
    seed_data = load_prototype_seed()
    prototype_topics = {t["slug"]: t for t in seed_data.TOPICS}

    skills_out = []
    topics_out = []
    valid_skills = set()
    for topic_slug, topic_title, topic_desc, concepts in STRUCTURE:
        proto_topic = prototype_topics.get(topic_slug)
        if proto_topic is None:
            raise SystemExit(f"unknown prototype topic: {topic_slug}")
        if proto_topic["title"] != topic_title:
            raise SystemExit(f"title mismatch for {topic_slug}: {proto_topic['title']!r} != {topic_title!r}")
        concepts_out = []
        for concept_slug, concept_title, groups in concepts:
            groups_out = []
            for group_slug, group_title, skills in groups:
                skills_list = []
                for slug, title, description in skills:
                    if slug in valid_skills:
                        raise SystemExit(f"duplicate skill slug: {slug}")
                    valid_skills.add(slug)
                    skills_list.append(
                        {"slug": slug, "title": title, "description": description, "parent_slug": None}
                    )
                    skills_out.append(slug)
                groups_out.append({"slug": group_slug, "title": group_title, "skills": skills_list})
            concepts_out.append({"slug": concept_slug, "title": concept_title, "skill_groups": groups_out})
        topics_out.append(
            {
                "slug": topic_slug,
                "title": topic_title,
                "description": topic_desc,
                "concepts": concepts_out,
            }
        )

    for left, right, _ in RELATIONS:
        if left not in valid_skills or right not in valid_skills:
            raise SystemExit(f"unknown skill in relation: {left} -> {right}")

    questions_out = []
    for index, question in enumerate(seed_data.QUESTIONS):
        slug = MAPPING.get(index)
        if slug is None or slug not in valid_skills:
            raise SystemExit(f"question {index} has no valid skill mapping")
        kind = question["kind"]
        if kind == "choice":
            options = question["options"]
            answer = question["answer"]
            if answer not in options:
                raise SystemExit(f"question {index}: answer {answer!r} is not in options")
            qtype = "single_choice"
            payload_options = [{"id": OPTION_IDS[i], "text": text} for i, text in enumerate(options)]
            answer_spec = {"correct_option_id": OPTION_IDS[options.index(answer)]}
        else:
            qtype = "short_answer"
            payload_options = None
            try:
                Decimal(question["answer"])
            except InvalidOperation:
                raise SystemExit(f"question {index}: non-numeric short answer {question['answer']!r}")
            answer_spec = {"mode": "number", "value": question["answer"], "tolerance": "0.000001"}

        questions_out.append(
            {
                "external_key": f"math-proto-{index}",
                "type": qtype,
                "prompt": question["prompt"],
                "explanation": question["explanation"],
                "difficulty": question["difficulty"],
                "language": "ru",
                "options": payload_options,
                "answer_spec": answer_spec,
                "skills": [{"slug": slug, "weight": 1.0, "is_primary": True}],
            }
        )

    payload = {
        "subject": {
            "slug": "math",
            "title": "Математика",
            "description": "Базовый школьный курс: числа, алгебра, функции, геометрия и текстовые задачи.",
            "language": "ru",
        },
        "topics": topics_out,
        "relations": [
            {"from": left, "to": right, "type": relation_type} for left, right, relation_type in RELATIONS
        ],
        "questions": questions_out,
    }

    if len(questions_out) != 84:
        raise SystemExit(f"expected 84 questions, got {len(questions_out)}")
    if len(skills_out) != 34:
        raise SystemExit(f"expected 34 skills, got {len(skills_out)}")
    return payload


if __name__ == "__main__":
    data = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Wrote {OUT}: {len(data['topics'])} topics, {len(data['questions'])} questions")
