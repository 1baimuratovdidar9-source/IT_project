"""Seed content: math topics, dependency graph and question bank."""
import json
import random
from datetime import datetime, timedelta, timezone

from .db import hash_password

DEMO_EMAIL = "demo@astra.app"
DEMO_PASSWORD = "astra123"
DEMO_NAME = "Алия"

TOPICS = [
    {"slug": "fractions", "title": "Дроби", "short": "Дроби", "cluster": "numbers",
     "description": "Действия с обыкновенными и десятичными дробями: сложение, вычитание, умножение и деление.", "prereqs": []},
    {"slug": "percents", "title": "Проценты", "short": "Проценты", "cluster": "numbers",
     "description": "Процент от числа, число по его проценту, изменение величины в процентах.", "prereqs": ["fractions"]},
    {"slug": "proportions", "title": "Пропорции", "short": "Пропорции", "cluster": "numbers",
     "description": "Отношения и пропорции, решение пропорций и задачи на масштаб.", "prereqs": ["percents"]},
    {"slug": "expressions", "title": "Выражения и раскрытие скобок", "short": "Скобки", "cluster": "algebra",
     "description": "Раскрытие скобок, приведение подобных слагаемых, распределительный закон.", "prereqs": ["fractions"]},
    {"slug": "identities", "title": "Формулы сокращённого умножения", "short": "Формулы", "cluster": "algebra",
     "description": "Квадрат суммы и разности, разность квадратов.", "prereqs": ["expressions"]},
    {"slug": "linear", "title": "Линейные уравнения", "short": "Линейные ур.", "cluster": "algebra",
     "description": "Решение уравнений вида ax + b = c, раскрытие скобок и перенос слагаемых.", "prereqs": ["expressions", "proportions"]},
    {"slug": "systems", "title": "Системы уравнений", "short": "Системы", "cluster": "algebra",
     "description": "Решение систем двух линейных уравнений подстановкой и сложением.", "prereqs": ["linear"]},
    {"slug": "quadratics", "title": "Квадратные уравнения", "short": "Квадратные ур.", "cluster": "algebra",
     "description": "Дискриминант, формула корней, теорема Виета и неполные квадратные уравнения.", "prereqs": ["linear", "identities"]},
    {"slug": "functions", "title": "Функции и графики", "short": "Функции", "cluster": "functions",
     "description": "Понятие функции, значение функции, линейная функция и её график.", "prereqs": ["linear"]},
    {"slug": "quadratic_functions", "title": "Квадратичная функция", "short": "Парабола", "cluster": "functions",
     "description": "Парабола, вершина, нули функции, наибольшие и наименьшие значения.", "prereqs": ["functions", "quadratics"]},
    {"slug": "triangles", "title": "Треугольники и теорема Пифагора", "short": "Треугольники", "cluster": "geometry",
     "description": "Прямоугольный треугольник, теорема Пифагора, площадь.", "prereqs": ["expressions"]},
    {"slug": "similarity", "title": "Подобие фигур", "short": "Подобие", "cluster": "geometry",
     "description": "Подобные треугольники, коэффициент подобия, отношения площадей и периметров.", "prereqs": ["triangles", "proportions"]},
    {"slug": "word_problems", "title": "Текстовые задачи", "short": "Задачи", "cluster": "algebra",
     "description": "Перевод условия в уравнение: движение, работа, смеси и последовательности.", "prereqs": ["linear", "percents"]},
]


def q(topic, prompt, answer, difficulty, hint, explanation, kind="numeric", options=None,
      misc=None, transfer=False, challenge=False):
    return {
        "topic": topic, "prompt": prompt, "kind": kind, "options": options or [], "answer": str(answer),
        "difficulty": difficulty, "hint": hint, "explanation": explanation, "misconceptions": misc or [],
        "is_transfer": int(transfer), "is_challenge": int(challenge),
    }


QUESTIONS = [
    # ---------------- Дроби ----------------
    q("fractions", "Вычисли: 1/2 + 1/4", "0.75", 1,
      "Приведи дроби к знаменателю 4.",
      "1/2 = 2/4, поэтому 2/4 + 1/4 = 3/4 = 0,75.",
      misc=[("0.375", "procedural", "Сложили числители и знаменатели отдельно: 1/2 + 1/4 = 2/6."),
            ("0.5", "attention", "Прибавили только числитель, а знаменатель оставили прежним.")]),
    q("fractions", "Вычисли: 3/4 − 1/2", "0.25", 1,
      "Приведи 1/2 к знаменателю 4.",
      "1/2 = 2/4, поэтому 3/4 − 2/4 = 1/4 = 0,25.",
      misc=[("0.5", "procedural", "Вычли числители и знаменатели отдельно: (3−1)/(4−2).")]),
    q("fractions", "Вычисли: 2/5 · 15/8", "0.75", 2,
      "Умножь числители и знаменатели, затем сократи дробь.",
      "(2 · 15) / (5 · 8) = 30/40 = 3/4 = 0,75.",
      misc=[("0.5", "procedural", "Неверно сократили дробь 30/40.")]),
    q("fractions", "Вычисли: 3/4 ÷ 2", "0.375", 2,
      "Деление на 2 — это умножение на 1/2.",
      "3/4 · 1/2 = 3/8 = 0,375.",
      misc=[("1.5", "conceptual", "Умножили на 2 вместо деления на 2.")]),
    q("fractions", "Сократи дробь 18/24.", "3/4", 2,
      "Найди наибольший общий делитель чисел 18 и 24.",
      "НОД(18, 24) = 6. 18 : 6 = 3, 24 : 6 = 4. Получаем 3/4.",
      kind="choice", options=["3/4", "2/3", "6/8", "9/12"],
      misc=[("2/3", "procedural", "Разделили числитель и знаменатель на разные числа.")]),
    q("fractions", "В классе 3/8 учеников — девочки. Сколько девочек в классе из 32 учеников?", "12", 2,
      "Найди 1/8 от 32, затем умножь на 3.",
      "32 : 8 = 4, 4 · 3 = 12 девочек.",
      transfer=True, misc=[("20", "misinterpretation", "Нашли долю мальчиков (5/8) вместо девочек.")]),
    q("fractions", "Число увеличили на 1/3, и получилось 48. Какое число было?", "36", 3,
      "Если x увеличили на 1/3, получилось 4/3 от x.",
      "4/3 · x = 48, значит x = 48 · 3/4 = 36.",
      kind="choice", options=["36", "32", "24", "16"], challenge=True,
      misc=[("16", "conceptual", "Умножили 48 на 1/3 вместо деления на 4/3."),
            ("32", "conceptual", "Взяли 2/3 от 48 вместо 3/4.")]),

    # ---------------- Проценты ----------------
    q("percents", "Сколько составляет 15% от 200?", "30", 1,
      "1% — это сотая часть числа.",
      "200 · 0,15 = 30.",
      misc=[("13.33", "procedural", "Разделили 200 на 15."),
            ("3000", "procedural", "Умножили на 15 вместо 0,15.")]),
    q("percents", "Найди 12% от 50.", "6", 1,
      "12% = 0,12.",
      "50 · 0,12 = 6."),
    q("percents", "Товар стоил 800 ₽ и подешевел на 25%. Сколько он стоит теперь?", "600", 2,
      "Сначала найди 25% от 800, затем вычти их из 800.",
      "25% от 800 = 200. 800 − 200 = 600 ₽.",
      misc=[("200", "misinterpretation", "Ответили, сколько составляет скидка, а не новая цена."),
            ("1000", "procedural", "Прибавили 25% вместо вычитания.")]),
    q("percents", "Товар стоил 500 ₽. Сначала его цену подняли на 20%, а затем новую цену снизили на 20%. Сколько он стоит теперь?", "480", 3,
      "Считай проценты от новой цены после первого изменения.",
      "500 · 1,2 = 600; 600 · 0,8 = 480 ₽.",
      misc=[("500", "conceptual", "Кажется, что цена вернулась. Но проценты считаются от разных величин."),
            ("520", "procedural", "Сложили 20% и 20% без учёта базы.")]),
    q("percents", "Число 45 — это 30% от какого числа?", "150", 3,
      "Если 30% — это 45, найди 1% и умножь на 100.",
      "45 : 30 = 1,5 (это 1%), 1,5 · 100 = 150.",
      misc=[("135", "procedural", "Умножили 45 на 3."),
            ("13.5", "conceptual", "Умножили 45 на 0,3 вместо деления.")]),
    q("percents", "Вклад 10 000 ₽ положили под 8% годовых. Проценты простые. Сколько денег будет на счёте через 2 года?", "11600", 3,
      "Простые проценты начисляются только на первоначальную сумму.",
      "10 000 · 0,08 = 800 ₽ в год. За 2 года: 1600 ₽. Итого 11 600 ₽.",
      transfer=True, misc=[("11664", "conceptual", "Начислили сложные проценты вместо простых.")]),
    q("percents", "Цену товара снизили на 20%, а затем ещё на 25% от новой цены. На сколько процентов снизилась итоговая цена по сравнению с начальной?", "40", 4,
      "Пусть начальная цена равна 100.",
      "100 → 80 → 60. Цена снизилась на 40%.",
      transfer=True, challenge=True,
      misc=[("45", "procedural", "Сложили 20% и 25%."),
            ("55", "procedural", "Неверно пересчитали проценты от новой цены.")]),

    # ---------------- Пропорции ----------------
    q("proportions", "5 кг яблок стоят 400 ₽. Сколько стоят 8 кг?", "640", 1,
      "Найди цену 1 кг.",
      "1 кг стоит 400 : 5 = 80 ₽. 8 · 80 = 640 ₽."),
    q("proportions", "Реши пропорцию: 3/4 = x/12.", "9", 2,
      "Перемножь крест-накрест: 3 · 12 = 4 · x.",
      "4x = 36, x = 9.",
      misc=[("16", "procedural", "Разделили 12 · 4 на 3 вместо 12 · 3 на 4.")]),
    q("proportions", "Реши пропорцию: x/5 = 7/10.", "3.5", 2,
      "x = 5 · 7 / 10.",
      "x = 35/10 = 3,5."),
    q("proportions", "На карте 1 см соответствует 5 км на местности. Расстояние на карте 3,5 см. Каково расстояние на местности?", "17.5", 2,
      "Умножь длину на карте на масштаб.",
      "3,5 · 5 = 17,5 км.",
      transfer=True),
    q("proportions", "Для теста берут 2 части сахара на 3 части муки. Сколько граммов сахара нужно на 750 г муки?", "500", 2,
      "Сначала найди, сколько граммов приходится на одну часть.",
      "750 : 3 = 250 г — одна часть. 250 · 2 = 500 г сахара.",
      transfer=True, misc=[("1125", "procedural", "Умножили 750 на 3/2 вместо 2/3.")]),
    q("proportions", "Реши пропорцию: x : (x + 3) = 4 : 7.", "4", 4,
      "Перемножь крест-накрест и реши получившееся уравнение.",
      "7x = 4(x + 3) → 7x = 4x + 12 → 3x = 12 → x = 4.",
      transfer=True, challenge=True,
      misc=[("12", "procedural", "Потеряли деление на 3."),
            ("1.33", "conceptual", "Неверно раскрыли пропорцию.")]),

    # ---------------- Выражения и скобки ----------------
    q("expressions", "Раскрой скобки: 3(x − 2).", "3x − 6", 1,
      "Умножь 3 на каждое слагаемое в скобках.",
      "3 · x = 3x, 3 · (−2) = −6. Получаем 3x − 6.",
      kind="choice", options=["3x − 6", "3x − 2", "3x + 6", "x − 6"],
      misc=[("3x − 2", "procedural", "Умножили на 3 только x, а двойку оставили без изменений.")]),
    q("expressions", "Найди значение выражения 2(x + 3) при x = 4.", "14", 1,
      "Подставь 4 вместо x и вычисли.",
      "2 · (4 + 3) = 2 · 7 = 14.",
      misc=[("11", "procedural", "Умножили на 2 только x: 2 · 4 + 3.")]),
    q("expressions", "Раскрой скобки: −2(3x − 4).", "−6x + 8", 2,
      "Минус перед скобкой меняет знак каждого слагаемого после умножения.",
      "−2 · 3x = −6x, −2 · (−4) = +8.",
      kind="choice", options=["−6x + 8", "−6x − 8", "6x − 8", "−6x − 4"],
      misc=[("−6x − 8", "conceptual", "Не поменяли знак второго слагаемого при умножении на отрицательное число.")]),
    q("expressions", "Упрости выражение: 5a − 2(a + 3).", "3a − 6", 2,
      "Сначала раскрой скобки, затем приведи подобные слагаемые.",
      "5a − 2a − 6 = 3a − 6.",
      kind="choice", options=["3a − 6", "3a + 6", "7a − 6", "5a − 6"],
      misc=[("3a + 6", "conceptual", "Не поменяли знак у +6 перед скобкой.")]),
    q("expressions", "Вынеси общий множитель за скобки: 6x + 9.", "3(2x + 3)", 2,
      "Найди наибольший общий делитель чисел 6 и 9.",
      "НОД(6, 9) = 3. 6x + 9 = 3(2x + 3).",
      kind="choice", options=["3(2x + 3)", "3(2x + 9)", "6(x + 3)", "9(x + 1)"]),
    q("expressions", "Стороны прямоугольника равны x и (x + 2). Упрости выражение для его периметра.", "4x + 4", 2,
      "Периметр прямоугольника: P = 2(a + b).",
      "P = 2(x + x + 2) = 2(2x + 2) = 4x + 4.",
      kind="choice", options=["4x + 4", "2x + 2", "4x + 2", "x² + 2x"], transfer=True,
      misc=[("2x + 2", "procedural", "Забыли умножить сумму на 2.")]),
    q("expressions", "Упрости выражение: (x + 2)(x − 3) − x(x − 1).", "−6", 4,
      "Раскрой обе пары скобок и приведи подобные слагаемые.",
      "(x² − x − 6) − (x² − x) = x² − x − 6 − x² + x = −6.",
      kind="choice", options=["−6", "6", "2x − 6", "−2x − 6"], challenge=True,
      misc=[("2x − 6", "conceptual", "Потеряли вычитание x² и x."),
            ("6", "conceptual", "Не поменяли знаки во второй скобке.")]),

    # ---------------- Формулы сокращённого умножения ----------------
    q("identities", "Раскрой квадрат суммы: (x + 3)².", "x² + 6x + 9", 1,
      "(a + b)² = a² + 2ab + b².",
      "x² + 2 · x · 3 + 3² = x² + 6x + 9.",
      kind="choice", options=["x² + 6x + 9", "x² + 9", "x² + 3x + 9", "x² + 6x + 6"],
      misc=[("x² + 9", "conceptual", "Забыли удвоенное произведение 2ab.")]),
    q("identities", "Сверни по формуле: (x − 4)(x + 4).", "x² − 16", 1,
      "(a − b)(a + b) = a² − b².",
      "x² − 4² = x² − 16.",
      kind="choice", options=["x² − 16", "x² + 16", "x² − 8x + 16", "x² − 4x − 16"],
      misc=[("x² + 16", "conceptual", "Перепутали знак в формуле разности квадратов.")]),
    q("identities", "Раскрой квадрат разности: (x − 4)².", "x² − 8x + 16", 2,
      "(a − b)² = a² − 2ab + b².",
      "x² − 2 · x · 4 + 16 = x² − 8x + 16.",
      kind="choice", options=["x² − 8x + 16", "x² − 16", "x² − 4x + 16", "x² + 8x + 16"],
      misc=[("x² − 16", "conceptual", "Применили формулу разности квадратов вместо квадрата разности.")]),
    q("identities", "Упрости: (2x + 1)(2x − 1).", "4x² − 1", 2,
      "Разность квадратов: a² − b², где a = 2x.",
      "(2x)² − 1² = 4x² − 1.",
      kind="choice", options=["4x² − 1", "4x² + 1", "4x² − 4x − 1", "2x² − 1"],
      misc=[("4x² + 1", "conceptual", "Неверный знак в разности квадратов.")]),
    q("identities", "Вычисли удобным способом: 51².", "2601", 2,
      "Представь 51 как 50 + 1 и раскрой квадрат суммы.",
      "(50 + 1)² = 2500 + 100 + 1 = 2601.",
      transfer=True, misc=[("2501", "conceptual", "Забыли 2ab: 50² + 1².")]),
    q("identities", "Упрости: (a + b)² − (a − b)².", "4ab", 3,
      "Раскрой обе формулы и вычти.",
      "(a² + 2ab + b²) − (a² − 2ab + b²) = 4ab.",
      kind="choice", options=["4ab", "2ab", "2a² + 2b²", "4b²"], challenge=True),

    # ---------------- Линейные уравнения ----------------
    q("linear", "Реши уравнение: 3(x − 2) = 15.", "7", 2,
      "Раздели обе части на 3 или раскрой скобки.",
      "3x − 6 = 15 → 3x = 21 → x = 7. Или: x − 2 = 5 → x = 7.",
      misc=[("3", "procedural", "Раскрыли скобки как 3x − 2 = 15."),
            ("5", "procedural", "Разделили 15 на 3, но забыли прибавить 2.")]),
    q("linear", "Реши уравнение: 2(x + 3) = 14.", "4", 1,
      "Раздели обе части на 2.",
      "x + 3 = 7 → x = 4.",
      misc=[("5.5", "procedural", "Записали 2x + 3 = 14: умножили на 2 только x."),
            ("10", "attention", "Прибавили 3 вместо вычитания: 7 + 3.")]),
    q("linear", "Реши уравнение: 5x − 7 = 3x + 5.", "6", 2,
      "Собери x слева, числа справа.",
      "5x − 3x = 5 + 7 → 2x = 12 → x = 6.",
      misc=[("1", "procedural", "Перенесли слагаемые без смены знака: получилось 2x = 2.")]),
    q("linear", "Реши уравнение: x/4 + 2 = 5.", "12", 1,
      "Сначала вычти 2 из обеих частей.",
      "x/4 = 3 → x = 12.",
      misc=[("0.75", "conceptual", "Разделили 3 на 4 вместо умножения.")]),
    q("linear", "Реши уравнение: 4 − 2(3 − x) = 10.", "6", 3,
      "Раскрой скобки: −2 · 3 = −6, −2 · (−x) = +2x.",
      "4 − 6 + 2x = 10 → 2x = 12 → x = 6.",
      misc=[("2", "conceptual", "Неверно раскрыли скобки: 4 − 6 − 2x = 10.")]),
    q("linear", "Сумма трёх последовательных целых чисел равна 72. Найди меньшее из них.", "23", 3,
      "Обозначь меньшее число за x, тогда следующие — x + 1 и x + 2.",
      "x + (x + 1) + (x + 2) = 72 → 3x + 3 = 72 → x = 23.",
      transfer=True, misc=[("24", "misinterpretation", "Нашли среднее число.")]),
    q("linear", "При каком значении a уравнение 2x + a = 5x − 7 имеет корень x = 3?", "2", 3,
      "Подставь x = 3 и реши уравнение относительно a.",
      "6 + a = 15 − 7 → 6 + a = 8 → a = 2.",
      challenge=True, misc=[("4", "procedural", "Ошиблись при вычислении 15 − 7.")]),

    # ---------------- Системы уравнений ----------------
    q("systems", "Реши систему: x + y = 7, x − y = 1. Найди x.", "4", 2,
      "Сложи два уравнения.",
      "Складываем: 2x = 8 → x = 4, тогда y = 3.",
      misc=[("3", "misinterpretation", "Нашли y вместо x.")]),
    q("systems", "В системе 2x + 3y = 12 известно, что x = 3. Найди y.", "2", 2,
      "Подставь x = 3 в первое уравнение.",
      "6 + 3y = 12 → 3y = 6 → y = 2."),
    q("systems", "Реши систему: 3x + y = 11, x + 2y = 7. Найди y.", "2", 3,
      "Вырази y = 11 − 3x и подставь во второе уравнение.",
      "x + 2(11 − 3x) = 7 → x + 22 − 6x = 7 → 5x = 15 → x = 3, y = 11 − 9 = 2.",
      misc=[("3", "misinterpretation", "Нашли x вместо y.")]),
    q("systems", "Сумма двух чисел равна 15, а их разность равна 7. Найди большее число.", "11", 2,
      "Составь систему: x + y = 15, x − y = 7.",
      "2x = 22 → x = 11, y = 4.",
      transfer=True, misc=[("8", "misinterpretation", "Нашли меньшее число.")]),
    q("systems", "Реши систему: 2x + y = 5, x² + y = 4. Найди x.", "1", 4,
      "Вырази y из первого уравнения и подставь во второе.",
      "y = 5 − 2x → x² + 5 − 2x = 4 → x² − 2x + 1 = 0 → (x − 1)² = 0 → x = 1.",
      challenge=True, misc=[("2", "procedural", "Ошиблись при раскрытии квадрата.")]),

    # ---------------- Квадратные уравнения ----------------
    q("quadratics", "Найди меньший корень уравнения x² − 5x + 6 = 0.", "2", 2,
      "Найди дискриминант или подбери корни по теореме Виета.",
      "D = 25 − 24 = 1, x = (5 ± 1)/2. Корни 3 и 2, меньший — 2.",
      misc=[("3", "misinterpretation", "Нашли больший корень."),
            ("1", "procedural", "Ошиблись при вычислении дискриминанта.")]),
    q("quadratics", "Найди больший корень уравнения 2x² − 7x + 3 = 0.", "3", 3,
      "D = b² − 4ac, где a = 2, b = −7, c = 3.",
      "D = 49 − 24 = 25. x = (7 ± 5)/4. Корни 3 и 0,5. Больший — 3.",
      misc=[("0.5", "misinterpretation", "Нашли меньший корень."),
            ("4", "procedural", "Ошиблись в знаменателе формулы корней.")]),
    q("quadratics", "Реши уравнение (x − 2)² = 3x + 4. Найди больший корень.", "7", 4,
      "Раскрой скобки и перенеси всё в одну часть.",
      "x² − 4x + 4 = 3x + 4 → x² − 7x = 0 → x(x − 7) = 0. Корни 0 и 7.",
      transfer=True, challenge=True,
      misc=[("4", "procedural", "Не перенесли 3x в левую часть."),
            ("1", "procedural", "Ошиблись при приведении подобных слагаемых.")]),
    q("quadratics", "Сколько корней имеет уравнение x² + 4x + 5 = 0?", "Нет корней", 2,
      "Найди дискриминант.",
      "D = 16 − 20 = −4 < 0, корней нет.",
      kind="choice", options=["Нет корней", "Один корень", "Два корня", "Бесконечно много"],
      misc=[("Один корень", "procedural", "Спутали случаи D = 0 и D < 0."),
            ("Два корня", "conceptual", "Не проверили знак дискриминанта.")]),
    q("quadratics", "Найди произведение корней уравнения x² − 8x + 15 = 0.", "15", 2,
      "По теореме Виета x₁ · x₂ = c.",
      "Произведение корней равно свободному члену: 15. Корни 3 и 5.",
      misc=[("8", "conceptual", "Взяли сумму корней вместо произведения.")]),
    q("quadratics", "Площадь прямоугольника 24 см², а его длина на 2 см больше ширины. Найди ширину.", "4", 3,
      "Пусть ширина x, тогда длина x + 2. Составь уравнение.",
      "x(x + 2) = 24 → x² + 2x − 24 = 0 → x = 4 (корень −6 не подходит).",
      transfer=True, misc=[("6", "misinterpretation", "Нашли длину вместо ширины.")]),
    q("quadratics", "При каком положительном k уравнение x² − kx + 9 = 0 имеет ровно один корень?", "6", 3,
      "Один корень, когда дискриминант равен нулю.",
      "D = k² − 36 = 0 → k = 6 (так как k > 0).",
      challenge=True, misc=[("9", "procedural", "Приравняли k² к 9 вместо 36.")]),

    # ---------------- Функции и графики ----------------
    q("functions", "Дана функция f(x) = 2x − 3. Найди f(5).", "7", 1,
      "Подставь 5 вместо x.",
      "2 · 5 − 3 = 7.",
      misc=[("13", "conceptual", "Прибавили 3 вместо вычитания.")]),
    q("functions", "f(x) = 3x + 2. При каком x значение функции равно −1?", "-1", 1,
      "Реши уравнение 3x + 2 = −1.",
      "3x = −3 → x = −1.",
      misc=[("-0.33", "procedural", "Разделили −1 на 3, не вычтя 2.")]),
    q("functions", "f(x) = x² − 2x. Найди f(−3).", "15", 2,
      "Подставь −3: (−3)² − 2 · (−3).",
      "9 + 6 = 15.",
      misc=[("3", "conceptual", "Перепутали знак: 9 − 6.")]),
    q("functions", "График y = kx + b проходит через точки (0; −2) и (2; 4). Найди k.", "3", 3,
      "Сначала найди b = −2, затем подставь точку (2; 4).",
      "b = −2. 4 = 2k − 2 → 2k = 6 → k = 3.",
      misc=[("2", "procedural", "Разделили 4 на 2, не учтя b.")]),
    q("functions", "Как изменится график функции y = x², если получить y = x² + 3?", "Сдвинется вверх на 3", 2,
      "Прибавка к значению функции сдвигает график по оси y.",
      "Каждая точка графика поднимается на 3 единицы вверх.",
      kind="choice", options=["Сдвинется вверх на 3", "Сдвинется вниз на 3", "Сдвинется вправо на 3", "Станет шире"],
      misc=[("Сдвинется вниз на 3", "conceptual", "Перепутали знак сдвига."),
            ("Сдвинется вправо на 3", "conceptual", "Сдвиг по x задаётся заменой x на x − 3.")]),
    q("functions", "Стоимость поездки в такси: 150 ₽ за посадку и 20 ₽ за каждый километр. Какая функция задаёт стоимость y поездки длиной x км?", "y = 20x + 150", 2,
      "Постоянная часть — 150 ₽, переменная — 20 ₽ за километр.",
      "y = 20 · x + 150.",
      kind="choice", options=["y = 20x + 150", "y = 150x + 20", "y = 20(x + 150)", "y = 170x"], transfer=True,
      misc=[("y = 150x + 20", "conceptual", "Перепутали постоянную и переменную части.")]),
    q("functions", "Функция y = x² − 4x + 3. Найди сумму значений x, при которых y = 0.", "4", 3,
      "Реши уравнение x² − 4x + 3 = 0.",
      "Корни 1 и 3, их сумма 4.",
      misc=[("-4", "conceptual", "Ошиблись со знаком суммы корней.")]),

    # ---------------- Квадратичная функция ----------------
    q("quadratic_functions", "Найди абсциссу вершины параболы y = x² − 6x + 5.", "3", 2,
      "x₀ = −b / (2a).",
      "x₀ = 6 / 2 = 3.",
      misc=[("-3", "conceptual", "Потеряли минус в формуле x₀ = −b / (2a).")]),
    q("quadratic_functions", "Найди ординату вершины параболы y = x² − 4x + 7.", "3", 3,
      "Сначала найди x₀ = 2, затем подставь его в функцию.",
      "x₀ = 2, y₀ = 4 − 8 + 7 = 3.",
      misc=[("7", "procedural", "Взяли свободный член вместо ординаты вершины.")]),
    q("quadratic_functions", "Парабола y = x² + 1. При каком положительном x значение y равно 5?", "2", 2,
      "Реши уравнение x² + 1 = 5.",
      "x² = 4 → x = 2 (положительный корень)."),
    q("quadratic_functions", "Сколько раз график функции y = x² − 2x + 3 пересекает ось x?", "0", 3,
      "Найди дискриминант уравнения x² − 2x + 3 = 0.",
      "D = 4 − 12 = −8 < 0, пересечений нет.",
      kind="choice", options=["0", "1", "2", "3"],
      misc=[("2", "conceptual", "Не проверили знак дискриминанта.")]),
    q("quadratic_functions", "Высота мяча над землёй меняется по закону h(t) = 20t − 5t². В какой момент t > 0 мяч упадёт на землю?", "4", 3,
      "Найди, когда h(t) = 0.",
      "20t − 5t² = 0 → 5t(4 − t) = 0 → t = 4.",
      transfer=True, misc=[("2", "misinterpretation", "Нашли время подъёма на максимальную высоту.")]),
    q("quadratic_functions", "Найди наибольшее значение функции y = −x² + 8x − 12.", "4", 4,
      "Ветви направлены вниз, максимум достигается в вершине x₀ = −b / (2a).",
      "x₀ = 4, y₀ = −16 + 32 − 12 = 4.",
      challenge=True, misc=[("16", "conceptual", "Взяли x₀ вместо значения функции.")]),

    # ---------------- Треугольники ----------------
    q("triangles", "Катеты прямоугольного треугольника равны 3 и 4. Найди гипотенузу.", "5", 1,
      "c² = a² + b².",
      "c² = 9 + 16 = 25, c = 5.",
      misc=[("7", "conceptual", "Сложили катеты вместо квадратов.")]),
    q("triangles", "Гипотенуза равна 13, один катет — 5. Найди другой катет.", "12", 1,
      "b² = c² − a².",
      "b² = 169 − 25 = 144, b = 12.",
      misc=[("8", "conceptual", "Вычли катеты: 13 − 5.")]),
    q("triangles", "Найди площадь прямоугольного треугольника с катетами 6 и 8.", "24", 2,
      "Площадь равна половине произведения катетов.",
      "S = 1/2 · 6 · 8 = 24.",
      misc=[("48", "procedural", "Забыли разделить на 2.")]),
    q("triangles", "Треугольник имеет стороны 5, 12 и 13. Каким он является?", "Прямоугольным", 2,
      "Проверь, равна ли сумма квадратов двух меньших сторон квадрату большей.",
      "5² + 12² = 25 + 144 = 169 = 13², значит угол между сторонами 5 и 12 прямой.",
      kind="choice", options=["Прямоугольным", "Равносторонним", "Тупоугольным", "Равнобедренным"]),
    q("triangles", "Найди гипотенузу прямоугольного треугольника с катетами 6 и 8.", "10", 2,
      "c² = 36 + 64.",
      "c = √100 = 10.",
      misc=[("14", "conceptual", "Сложили катеты.")]),
    q("triangles", "Лестница длиной 5 м прислонена к стене. Нижний конец стоит в 3 м от стены. На какой высоте находится верхний конец?", "4", 2,
      "Стена, земля и лестница образуют прямоугольный треугольник.",
      "h² = 5² − 3² = 16 → h = 4 м.",
      transfer=True, misc=[("2", "procedural", "Вычли длины вместо квадратов.")]),
    q("triangles", "В равнобедренном треугольнике боковая сторона равна 10, основание — 12. Найди высоту, проведённую к основанию.", "8", 3,
      "Высота делит основание пополам.",
      "Половина основания 6. h² = 10² − 6² = 100 − 36 = 64 → h = 8.",
      challenge=True, misc=[("6", "conceptual", "Взяли половину основания как высоту.")]),

    # ---------------- Подобие ----------------
    q("similarity", "Стороны двух подобных треугольников равны 3 и 6 (соответственные). Найди коэффициент подобия большего к меньшему.", "2", 1,
      "Раздели длину большей стороны на меньшую.",
      "k = 6 : 3 = 2."),
    q("similarity", "Треугольники подобны, k = 2. Сторона второго треугольника 10. Найди соответствующую сторону первого.", "5", 1,
      "Раздели 10 на 2.",
      "10 : 2 = 5.",
      misc=[("20", "procedural", "Умножили на 2 вместо деления.")]),
    q("similarity", "Площади подобных треугольников равны 9 и 36. Найди коэффициент подобия.", "2", 3,
      "Отношение площадей равно квадрату коэффициента подобия.",
      "S₂/S₁ = 36/9 = 4 = k² → k = 2.",
      misc=[("4", "conceptual", "Забыли извлечь квадратный корень.")]),
    q("similarity", "Параллельные прямые отсекают на одной стороне угла отрезки 4 и 6, на другой — 6 и x. Найди x.", "9", 2,
      "Составь пропорцию 4/6 = 6/x.",
      "4x = 36 → x = 9.",
      misc=[("4", "procedural", "Решили пропорцию неверно.")]),
    q("similarity", "Длина тени от столба 6 м, а от человека ростом 1,8 м — 2 м. Найди высоту столба.", "5.4", 3,
      "Столб и человек образуют подобные треугольники.",
      "H/6 = 1,8/2 → H = 5,4 м.",
      transfer=True, misc=[("0.6", "procedural", "Перепутали отношение сторон.")]),
    q("similarity", "Площади подобных фигур равны 25 и 49. Каково отношение их периметров?", "5 : 7", 3,
      "Отношение периметров равно коэффициенту подобия, а площадей — его квадрату.",
      "k² = 25/49 → k = 5/7.",
      kind="choice", options=["5 : 7", "25 : 49", "7 : 5", "10 : 14"], challenge=True,
      misc=[("25 : 49", "conceptual", "Взяли отношение площадей вместо периметров.")]),

    # ---------------- Текстовые задачи ----------------
    q("word_problems", "Поезд прошёл 240 км за 3 часа. С какой скоростью он ехал?", "80", 1,
      "v = S / t.",
      "240 : 3 = 80 км/ч."),
    q("word_problems", "В двух ящиках 40 кг яблок, причём в первом в 3 раза больше, чем во втором. Сколько килограммов в первом ящике?", "30", 2,
      "Пусть во втором ящике x кг, тогда в первом 3x кг.",
      "x + 3x = 40 → x = 10, в первом ящике 30 кг.",
      misc=[("10", "misinterpretation", "Нашли массу второго ящика.")]),
    q("word_problems", "Один рабочий выполняет работу за 6 часов, другой — за 3 часа. За сколько часов они выполнят её вместе?", "2", 3,
      "Сложи производительности: 1/6 + 1/3.",
      "1/6 + 1/3 = 1/2 работы в час → 2 часа.",
      misc=[("4.5", "procedural", "Взяли среднее время вместо совместной работы.")]),
    q("word_problems", "За 3 тетради и 2 ручки заплатили 190 ₽. Ручка на 20 ₽ дороже тетради. Сколько стоит ручка?", "50", 3,
      "Пусть тетрадь стоит x, тогда ручка стоит x + 20.",
      "3x + 2(x + 20) = 190 → 5x = 150 → x = 30, ручка стоит 50 ₽.",
      misc=[("30", "misinterpretation", "Нашли цену тетради вместо ручки.")]),
    q("word_problems", "Смешали 2 кг 10%-го раствора и 3 кг 20%-го раствора. Какова концентрация получившейся смеси? Ответ дайте в процентах.", "16", 4,
      "Найди массу вещества в каждом растворе.",
      "0,1 · 2 + 0,2 · 3 = 0,8 кг вещества. 0,8 : 5 = 0,16 = 16%.",
      transfer=True, misc=[("15", "procedural", "Взяли среднее 10% и 20% без учёта масс.")]),
    q("word_problems", "Сумма цифр двузначного числа равна 9. Если поменять его цифры местами, число увеличится на 27. Найди исходное число.", "36", 4,
      "Пусть число равно 10a + b. Составь два уравнения.",
      "a + b = 9; 10b + a = 10a + b + 27 → b − a = 3. Отсюда a = 3, b = 6. Исходное число 36.",
      challenge=True, misc=[("63", "misinterpretation", "Поменяли цифры местами."),
                           ("45", "procedural", "Не учли, что число увеличивается.")]),
]

DIAGNOSTIC_KEYS = [
    ("fractions", "Вычисли: 3/4 − 1/2"),
    ("percents", "Товар стоил 800 ₽"),
    ("expressions", "Раскрой скобки: −2(3x − 4)"),
    ("linear", "Реши уравнение: 3(x − 2) = 15"),
    ("quadratics", "Найди больший корень уравнения 2x²"),
    ("functions", "f(x) = 3x + 2. При каком x"),
    ("similarity", "Параллельные прямые отсекают"),
]

RATING_SLUGS = ["fractions", "percents", "expressions", "linear", "quadratics", "functions", "triangles", "similarity"]

DEMO_SPEC = {
    # slug: mastery, stability (days), hours until next review, attempt count, correct count
    "fractions": dict(m=0.94, stab=12.0, next_h=120, n=14, ok=13),
    "percents": dict(m=0.90, stab=9.0, next_h=72, n=13, ok=10),
    "proportions": dict(m=0.85, stab=8.0, next_h=48, n=10, ok=8),
    "expressions": dict(m=0.88, stab=10.0, next_h=96, n=11, ok=9),
    "identities": dict(m=0.82, stab=6.0, next_h=30, n=8, ok=6),
    "linear": dict(m=0.87, stab=9.0, next_h=55, n=12, ok=10),
    "systems": dict(m=0.80, stab=4.0, next_h=20, n=6, ok=4),
    "quadratics": dict(m=0.76, stab=3.0, next_h=-6, n=9, ok=6),
    "functions": dict(m=0.50, stab=1.0, next_h=-2, n=8, ok=3),
    "quadratic_functions": dict(m=0.36, stab=0.5, next_h=-5, n=3, ok=1),
    "triangles": dict(m=0.68, stab=3.0, next_h=20, n=6, ok=4),
    "similarity": dict(m=0.42, stab=1.0, next_h=-1, n=5, ok=2),
    "word_problems": dict(m=0.64, stab=2.0, next_h=10, n=5, ok=3),
}

DEMO_RATINGS = {"fractions": 3, "percents": 3, "expressions": 2, "linear": 2,
                "quadratics": 2, "functions": 3, "triangles": 2, "similarity": 2}

DEMO_EXPLANATIONS = [
    "Я не был уверен, какое правило здесь применить.",
    "Я посчитал в уме и, наверное, ошибся.",
    "Мне кажется, я не так понял, что именно нужно найти.",
    "Я действовал по шагам, но запутался в середине.",
    "Наверное, я пропустил важную деталь в условии.",
]


def seed_content(conn):
    slug_to_id = {}
    for idx, t in enumerate(TOPICS, start=1):
        cur = conn.execute(
            "INSERT INTO topics(id, slug, title, short_title, cluster, description, order_index) VALUES (?,?,?,?,?,?,?)",
            (idx, t["slug"], t["title"], t["short"], t["cluster"], t["description"], idx),
        )
        slug_to_id[t["slug"]] = idx
    for t in TOPICS:
        for pre in t["prereqs"]:
            conn.execute("INSERT OR IGNORE INTO topic_edges(from_topic_id, to_topic_id) VALUES (?,?)",
                         (slug_to_id[pre], slug_to_id[t["slug"]]))
    for item in QUESTIONS:
        conn.execute(
            """INSERT INTO questions(topic_id, prompt, kind, options, answer, difficulty, hint, explanation,
               misconceptions, is_transfer, is_challenge) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            (slug_to_id[item["topic"]], item["prompt"], item["kind"], json.dumps(item["options"], ensure_ascii=False),
             item["answer"], item["difficulty"], item["hint"], item["explanation"],
             json.dumps([{"answer": a, "type": t, "note": n} for a, t, n in item["misconceptions"]], ensure_ascii=False),
             item["is_transfer"], item["is_challenge"]),
        )


def _confidence(n):
    return min(0.95, 1 - 0.75 ** n)


def seed_demo(conn):
    now = datetime.now(timezone.utc)
    created = now - timedelta(days=44)
    cur = conn.execute(
        "INSERT INTO users(email, name, password_hash, theme, daily_minutes, onboarded, created_at) VALUES (?,?,?,?,?,?,?)",
        (DEMO_EMAIL, DEMO_NAME, hash_password(DEMO_PASSWORD), "dark", 30, 1, created.isoformat(timespec="seconds")),
    )
    user_id = cur.lastrowid

    topics = {r["slug"]: dict(r) for r in conn.execute("SELECT * FROM topics")}
    questions = {
        slug: [dict(r) for r in conn.execute("SELECT * FROM questions WHERE topic_id=? ORDER BY id", (t["id"],))]
        for slug, t in topics.items()
    }
    rng = random.Random(2026)

    for slug, val in DEMO_RATINGS.items():
        conn.execute("INSERT INTO user_ratings(user_id, topic_id, value) VALUES (?,?,?)",
                     (user_id, topics[slug]["id"], val))

    # 1. Slots: (days_ago, is_correct) for every topic.
    pools = {slug: {"correct": spec["ok"], "wrong": spec["n"] - spec["ok"], "slots": []}
             for slug, spec in DEMO_SPEC.items()}
    recent = [("fractions", True, 8), ("percents", True, 7), ("linear", True, 6), ("similarity", False, 5),
              ("expressions", True, 4), ("triangles", True, 3), ("proportions", True, 2),
              ("quadratics", True, 1), ("functions", False, 0)]
    for slug, ok, day in recent:
        pool = pools[slug]
        if ok and pool["correct"] > 0:
            pool["correct"] -= 1
        elif not ok and pool["wrong"] > 0:
            pool["wrong"] -= 1
        else:
            continue
        pool["slots"].append((day, ok))

    for slug, pool in pools.items():
        # Mistakes are spread over the last 5-6 weeks (a bit earlier on average than correct answers).
        for _ in range(pool["wrong"]):
            pool["slots"].append((rng.randint(8, 42), False))
        for _ in range(pool["correct"]):
            pool["slots"].append((rng.randint(4, 42), True))

    # 2. Build attempts.
    error_cycle = ["procedural", "calculation", "conceptual", "attention", "knowledge_gap", "misinterpretation"]
    error_idx = 0
    last_attempt_at = {}
    for slug, pool in pools.items():
        topic = topics[slug]
        qlist = questions[slug]
        correct_pool = [x for x in qlist if not x["is_transfer"]] or qlist
        wrong_pool = sorted(qlist, key=lambda x: -(x["is_transfer"] * 2 + x["is_challenge"]))
        cq = wq = 0
        pool["slots"].sort(key=lambda x: -x[0])
        for d, ok in pool["slots"]:
            if ok:
                item = correct_pool[cq % len(correct_pool)]
                cq += 1
            else:
                item = wrong_pool[wq % len(wrong_pool)]
                wq += 1
            ts = now - timedelta(days=d, hours=rng.randint(1, 9), minutes=rng.randint(1, 50))
            time_spent = float(rng.randint(30, 160) if ok else rng.randint(25, 95))
            hints = 1 if (not ok and rng.random() < 0.35) else 0
            error_type = None
            explanation = None
            if not ok:
                error_type = error_cycle[error_idx % len(error_cycle)]
                error_idx += 1
                if rng.random() < 0.45:
                    explanation = rng.choice(DEMO_EXPLANATIONS)
            given = item["answer"]
            if not ok:
                misc = json.loads(item["misconceptions"] or "[]")
                given = str(misc[0]["answer"]) if misc else "—"
            mastery_before = max(0.2, min(0.97, DEMO_SPEC[slug]["m"] + rng.uniform(-0.14, 0.09)))
            conn.execute(
                """INSERT INTO attempts(user_id, question_id, topic_id, is_correct, answer_given, time_spent, hints_used,
                   error_type, user_explanation, mode, session_id, mastery_before, created_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (user_id, item["id"], topic["id"], int(ok), given, time_spent, hints,
                 error_type, explanation, "session" if d <= 8 else "practice", None, mastery_before,
                 ts.isoformat(timespec="seconds")),
            )
            if slug not in last_attempt_at or ts > last_attempt_at[slug]:
                last_attempt_at[slug] = ts

    # 3. Knowledge rows.
    for slug, spec in DEMO_SPEC.items():
        topic = topics[slug]
        conn.execute(
            """INSERT INTO knowledge(user_id, topic_id, mastery, confidence, stability, attempts, correct,
               last_reviewed, next_review, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)""",
            (user_id, topic["id"], spec["m"], _confidence(spec["n"]), spec["stab"], spec["n"], spec["ok"],
             last_attempt_at[slug].isoformat(timespec="seconds"),
             (now + timedelta(hours=spec["next_h"])).isoformat(timespec="seconds"), now.isoformat(timespec="seconds")),
        )

    # 4. Snapshots for the past 6 weeks.
    correct_total = sum(s["ok"] for s in DEMO_SPEC.values())
    total_attempts = sum(s["n"] for s in DEMO_SPEC.values())
    score_now = 0.0
    states = conn.execute(
        "SELECT mastery, confidence, attempts FROM knowledge WHERE user_id=? AND attempts>0", (user_id,)
    ).fetchall()
    score_now = round(100 * sum(r["mastery"] * r["confidence"] for r in states) / sum(r["confidence"] for r in states))
    mastered_now = sum(1 for s in DEMO_SPEC.values() if s["m"] >= 0.8)
    for d in range(42, -1, -1):
        day = (now - timedelta(days=d)).date().isoformat()
        factor = d / 42.0
        score = round(score_now - 11 * factor + (0 if d == 0 else rng.uniform(-1.2, 1.2)))
        mastered = round(mastered_now - (mastered_now - 2) * factor)
        cnt = conn.execute("SELECT COUNT(*) c FROM attempts WHERE user_id=? AND substr(created_at,1,10)<=?",
                           (user_id, day)).fetchone()["c"]
        conn.execute("INSERT OR REPLACE INTO snapshots(user_id, date, score, mastered, attempts) VALUES (?,?,?,?,?)",
                     (user_id, day, score, mastered, cnt))


def seed_all(conn):
    if conn.execute("SELECT COUNT(*) c FROM topics").fetchone()["c"] == 0:
        seed_content(conn)
    if not conn.execute("SELECT 1 FROM users WHERE email=?", (DEMO_EMAIL,)).fetchone():
        seed_demo(conn)
