"""Prepara os desenhos dos exercícios que não têm foto nem vídeo.

Fonte: Workout Guide (github.com/bryllim/workout-guide), arte CC BY-SA 4.0, baseada no Everkinetic.
Baixa num commit fixo, tira as casas decimais, pinta com a cor do app e grava em assets/drawings/,
com o índice assets/drawings.js.

Uso: python tools/prepare-drawings.py [pasta-de-cache]

MATCHES é feito à mão: o desenho só entra quando posição e equipamento são os do exercício.
Imagem errada é pior que nenhuma (os supinos retos da fonte têm o banco inclinado e ficaram fora); para o resto, o app mostra o músculo trabalhado.
"""
import json
import pathlib
import re
import sys
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor

COMMIT = "aac599224bb9780305239607ef98540b7e0ce389"
SOURCE = f"https://raw.githubusercontent.com/bryllim/workout-guide/{COMMIT}/packages/workout-guide/assets"
ASSETS = pathlib.Path(__file__).resolve().parent.parent / "app/src/main/assets"
FRAMES = {1: 1, 3: 2}  # o quadro 2 da fonte é o meio do movimento; início e fim bastam
COLOR = "#7dbcff"
NUMBER = r"-?(?:\d+\.?\d*|\.\d+)"
GAP = r"[\s,]*"

MATCHES = {
    # Peito
    "decline-bench-press": ["Decline_Barbell_Bench_Press", "Wide-Grip_Decline_Barbell_Bench_Press"],
    "decline-dumbbell-press": ["Decline_Dumbbell_Bench_Press", "wger-186"],
    "machine-chest-press": ["Leverage_Chest_Press", "wger-379", "wger-1694", "wger-1918"],
    "cable-fly": ["wger-1689"],
    "incline-cable-fly": ["Incline_Cable_Flye"],
    "pec-deck": ["wger-137"],
    "wide-push-up": ["Push-Up_Wide"],
    "incline-push-up": ["Incline_Push-Up", "Incline_Push-Up_Medium", "wger-1111"],
    "decline-push-up": ["Decline_Push-Up", "Push-Ups_With_Feet_Elevated"],
    "diamond-push-up": ["Push-Ups_-_Close_Triceps_Position"],
    "dip": ["Parallel_Bar_Dip"],
    "assisted-dip": ["Dip_Machine"],
    "chair-dip": ["wger-1774"],
    # Ombros
    "standing-dumbbell-press": ["Standing_Dumbbell_Press"],
    "machine-shoulder-press": ["Leverage_Shoulder_Press", "Machine_Shoulder_Military_Press"],
    "front-raise": ["Front_Dumbbell_Raise"],
    "cable-front-raise": ["Front_Cable_Raise", "wger-1731"],
    "plate-front-raise": ["Front_Plate_Raise", "wger-254"],
    "pike-push-up": ["wger-454"],
    "handstand-push-up": ["wger-282"],
    "wall-handstand-push-up": ["Handstand_Push-Ups"],
    "band-pull-apart": ["Band_Pull_Apart", "wger-1380"],
    # Costas
    "close-grip-lat-pulldown": ["Close-Grip_Front_Lat_Pulldown"],
    "wide-grip-lat-pulldown": ["wger-1702"],
    "weighted-pull-up": ["Weighted_Pull_Ups"],
    "assisted-pull-up": ["wger-477", "wger-1929"],
    "scapular-pull-up": ["Scapular_Pull-Up"],
    "dead-hang": ["wger-182"],
    "l-sit-pull-up": ["wger-1741"],
    "meadows-row": ["One-Arm_Long_Bar_Row", "Bent_Over_One-Arm_Long_Bar_Row"],
    # Pernas e glúteos
    "squat": ["Olympic_Squat", "Narrow_Stance_Squats"],
    "smith-machine-squat": ["Smith_Machine_Squat", "wger-341"],
    "bodyweight-squat": ["Bodyweight_Squat", "wger-1312"],
    "goblet-squat": ["Goblet_Squat"],
    "dumbbell-sumo-squat": ["Plie_Dumbbell_Squat"],
    "hack-squat": ["Narrow_Stance_Hack_Squats"],
    "leg-press": ["Narrow_Stance_Leg_Press", "wger-374"],
    "belt-squat": ["wger-1935"],
    "pistol-squat": ["wger-1020"],
    "cossack-squat": ["wger-1407"],
    "lateral-lunge": ["wger-986", "wger-987"],
    "single-leg-box-squat": ["Single-Leg_High_Box_Squat"],
    "wall-sit": ["wger-718"],
    "smith-machine-bulgarian-split-squat": ["Smith_Single-Leg_Split_Squat"],
    "split-squat": ["wger-205", "wger-1366"],
    "walking-lunge": ["Dumbbell_Lunges"],
    "forward-lunge": ["Bodyweight_Walking_Lunge", "wger-1324", "wger-991", "wger-992"],
    "step-up": ["Dumbbell_Step_Ups"],
    "romanian-deadlift": ["Romanian_Deadlift", "wger-1700"],
    "sumo-deadlift": ["Sumo_Deadlift"],
    "trap-bar-deadlift": ["Trap_Bar_Deadlift"],
    "rack-pull": ["Rack_Pulls"],
    "kettlebell-swing": ["wger-9", "wger-331", "wger-960"],
    "cable-pull-through": ["Pull_Through", "wger-1751"],
    "reverse-hyperextension": ["Reverse_Hyperextension"],
    "glute-bridge": ["Pelvic_Tilt_Into_Bridge", "wger-292"],
    "barbell-glute-bridge": ["Barbell_Glute_Bridge"],
    "single-leg-glute-bridge": ["Single_Leg_Glute_Bridge"],
    "machine-glute-kickback": ["wger-1723"],
    "donkey-kick": ["wger-990"],
    "clamshell": ["wger-1823"],
    "banded-clamshell": ["wger-1842"],
    "banded-monster-walk": ["Monster_Walk"],
    "leg-press-calf-raise": ["wger-1515"],
    "single-leg-calf-raise": ["wger-1203"],
    # Braços
    "bicep-curl": ["Dumbbell_Bicep_Curl"],
    "hammer-curl": ["Alternate_Hammer_Curl"],
    "incline-dumbbell-curl": ["Alternate_Incline_Dumbbell_Curl"],
    "cable-curl": ["wger-1531"],
    "ez-bar-curl": ["EZ-Bar_Curl", "Close-Grip_EZ_Bar_Curl"],
    "rope-hammer-curl": ["Cable_Hammer_Curls_-_Rope_Attachment"],
    "drag-curl": ["Drag_Curl"],
    "spider-curl": ["Spider_Curl"],
    "wrist-extension": ["wger-1881"],
    "tricep-pushdown": ["wger-660"],
    "rope-tricep-pushdown": ["Triceps_Pushdown_-_Rope_Attachment"],
    "overhead-tricep-extension": ["Triceps_Overhead_Extension_with_Rope", "Cable_Rope_Overhead_Triceps_Extension"],
    "dumbbell-overhead-tricep-extension": ["Seated_Triceps_Press"],
    "single-arm-dumbbell-tricep-extension": ["Standing_One-Arm_Dumbbell_Triceps_Extension"],
    # Abdômen e tronco
    "reverse-crunch": ["Reverse_Crunch"],
    "bicycle-crunch": ["Air_Bike"],
    "mountain-climber": ["Mountain_Climbers"],
    "heel-tap": ["Alternate_Heel_Touchers", "wger-1411"],
    "v-up": ["Jackknife_Sit-Up"],
    "hollow-body-hold": ["wger-297"],
    "l-sit-hold": ["wger-382"],
    "hanging-leg-raise": ["Hanging_Leg_Raise", "wger-283", "wger-979"],
    "captains-chair-knee-raise": ["Knee_Hip_Raise_On_Parallel_Bars", "wger-378"],
    "dragon-flag": ["wger-1409"],
    "ab-wheel": ["Ab_Roller", "wger-1573"],
    "plank": ["wger-1307"],
    "side-plank": ["Side_Bridge", "wger-580", "wger-1019"],
    "copenhagen-plank": ["wger-1605"],
    "cable-woodchop": ["Standing_Cable_Wood_Chop"],
    "bear-crawl": ["wger-57"],
    "inchworm": ["Inchworm"],
    # Cardio
    "running": ["Running_Treadmill", "Jogging_Treadmill"],
    "walking": ["Walking_Treadmill"],
    "cycling": ["Bicycling_Stationary", "wger-1618", "wger-1204"],
    "stair-climber": ["Stairmaster", "Step_Mill", "wger-1449"],
    "elliptical": ["Elliptical_Trainer", "wger-962"],
    "jump-rope": ["Rope_Jumping", "wger-993"],
    "battle-ropes": ["Battling_Ropes", "wger-1524"],
    "high-knees": ["wger-983"],
    "jumping-jack": ["wger-320", "wger-1314"],
    "burpee": ["wger-132", "wger-998"],
    "squat-thrust": ["wger-616"],
    # Alongamento e mobilidade
    "cat-cow-stretch": ["Cat_Stretch"],
    "arm-circles": ["Arm_Circles", "wger-994", "wger-995"],
    "worlds-greatest-stretch": ["Worlds_Greatest_Stretch"],
    "childs-pose": ["Childs_Pose"],
    "kneeling-hip-flexor-stretch": ["Kneeling_Hip_Flexor"],
    "toe-touch": ["Standing_Toe_Touches"],
    "cross-body-shoulder-stretch": ["Shoulder_Stretch"],
    "wall-calf-stretch": ["Calf_Stretch_Hands_Against_Wall"],
    "butterfly-stretch": ["wger-1843"],
    "doorway-chest-stretch": ["wger-1713"],
}


def fetch(slug, frame, cache):
    target = cache / f"{slug}-{frame}.svg"
    if not target.is_file():
        request = urllib.request.Request(f"{SOURCE}/{slug}/frame-{frame}.svg", headers={"User-Agent": "exercise-media-tool"})
        with urllib.request.urlopen(request, timeout=60) as response:
            target.write_bytes(response.read())
    return target.read_text(encoding="utf-8")


def segments(path):
    """Comandos do traçado com os números já separados. Na fonte eles vêm colados (".5.3")."""
    for command, body in re.findall(r"([a-zA-Z])([^a-zA-Z]*)", path):
        if command in "aA":
            # No arco, o 4º e o 5º valor são indicadores de um dígito, às vezes colados no número seguinte.
            pattern = rf"({NUMBER}){GAP}({NUMBER}){GAP}({NUMBER}){GAP}([01]){GAP}([01]){GAP}({NUMBER}){GAP}({NUMBER})"
            yield command, [float(value) for arc in re.findall(pattern, body) for value in arc]
        else:
            yield command, [float(value) for value in re.findall(NUMBER, body)]


def compact(path):
    """O mesmo traçado com uma casa decimal por número."""
    output = ""
    for command, values in segments(path):
        output += command
        for value in values:
            number = f"{value:.1f}".removesuffix(".0")
            number = "0" if number == "-0" else re.sub(r"^(-?)0\.", r"\1.", number)
            output += number if number.startswith("-") or output[-1].isalpha() else f" {number}"
    return output


def points(path):
    """Fim de cada trecho do traçado, em coordenadas absolutas: basta para medir o desenho."""
    x = y = start_x = start_y = 0
    for command, values in segments(path):
        kind = command.lower()
        relative = command.islower()
        if kind == "z":
            x, y = start_x, start_y
            continue
        size = {"h": 1, "v": 1, "c": 6, "s": 4, "q": 4, "a": 7}.get(kind, 2)
        for at in range(0, len(values), size):
            if kind != "v":
                across = values[at + size - (1 if kind == "h" else 2)]
                x = x + across if relative else across
            if kind != "h":
                down = values[at + size - 1]
                y = y + down if relative else down
            if kind == "m" and at == 0:
                start_x, start_y = x, y
            yield x, y


def outline(svg):
    return " ".join(re.findall(r'\sd="([^"]+)"', svg))


def frame_box(paths, margin=12):
    """Quadrado que envolve os dois quadros: o desenho enche a miniatura e não pula ao alternar."""
    xs, ys = zip(*(point for path in paths for point in points(path)))
    left, top, right, bottom = min(xs), min(ys), max(xs), max(ys)
    side = max(right - left, bottom - top) + 2 * margin
    return f"{(left + right - side) / 2:.0f} {(top + bottom - side) / 2:.0f} {side:.0f} {side:.0f}"


def slim(path, box):
    """Fica só com o desenho: um caminho, uma casa decimal, na cor do app."""
    width = float(box.split()[2]) / 170  # mesma espessura de traço em toda miniatura
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}"><path fill="{COLOR}" stroke="{COLOR}" '
        f'stroke-width="{width:.1f}" fill-rule="evenodd" d="{compact(path)}"/></svg>'
    )


def main():
    cache = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.mkdtemp(prefix="desenhos-"))
    output = ASSETS / "drawings"
    output.mkdir(exist_ok=True)
    jobs = [(slug, frame) for slug in MATCHES for frame in FRAMES]
    with ThreadPoolExecutor(8) as pool:
        paths = dict(zip(jobs, map(outline, pool.map(lambda job: fetch(job[0], job[1], cache), jobs))))
    wanted = {}
    for slug in MATCHES:
        box = frame_box([paths[slug, frame] for frame in FRAMES])
        for frame, number in FRAMES.items():
            wanted[f"{slug}-{number}.svg"] = slim(paths[slug, frame], box)
    for old in output.glob("*.svg"):
        if old.name not in wanted:
            old.unlink()
    for name, svg in wanted.items():
        (output / name).write_text(svg, encoding="utf-8", newline="\n")
    index = {exercise: slug for slug, ids in MATCHES.items() for exercise in ids}
    assert len(index) == sum(map(len, MATCHES.values())), "exercício repetido em MATCHES"
    lines = ",\n".join(f"  {json.dumps(key)}: {json.dumps(index[key])}" for key in sorted(index))
    header = "// Gerado por tools/prepare-drawings.py. Arte: Workout Guide (CC BY-SA 4.0); ver docs/credits.md.\n"
    (ASSETS / "drawings.js").write_text(f"{header}window.GYM_DRAWINGS = {{\n{lines}\n}};\n", encoding="utf-8", newline="\n")
    total = sum(len(svg) for svg in wanted.values())
    print(f"{len(index)} exercícios, {len(wanted)} desenhos, {total // 1024} KB")


if __name__ == "__main__":
    main()
