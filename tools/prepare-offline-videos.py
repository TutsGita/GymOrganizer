"""Baixa os vídeos CC0 de namnq/workout-free-videos, reduz e grava em assets/videos com a lista por exercício.

Uso: python tools/prepare-offline-videos.py <pasta-de-cache>
Precisa de ffmpeg no PATH. Cada arquivo baixado é conferido com o SHA256SUMS da versão fixada.
"""
import concurrent.futures
import hashlib
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

TAG = "v2.2.0"
CDN = f"https://cdn.jsdelivr.net/gh/namnq/workout-free-videos@{TAG}/"
ASSETS = Path(__file__).resolve().parents[1] / "app/src/main/assets"

# Vídeo -> exercícios do catálogo com o mesmo movimento e o mesmo equipamento.
# Vídeo sem exercício equivalente fica de fora: vídeo errado é pior que nenhum.
MATCHES = {
    "dumbbell-bench-press": ["Dumbbell_Bench_Press", "wger-75"],
    "incline-bench-press": ["Barbell_Incline_Bench_Press_-_Medium_Grip", "wger-538"],
    "chest-dip": ["Dips_-_Chest_Version"],
    "barbell-bench-press": ["Barbell_Bench_Press_-_Medium_Grip", "wger-73"],
    "push-up": ["Pushups"],
    "pec-dec": ["Butterfly"],
    "dumbbell-flys": ["Dumbbell_Flyes", "wger-238"],
    "incline-dumbbell-bench-press": ["Incline_Dumbbell_Press", "wger-537"],
    "cable-crossovers-bent-over": ["Cable_Crossover", "wger-237"],
    "military-press": ["Standing_Military_Press"],
    "dumbbell-lateral-raise": ["Side_Lateral_Raise", "wger-348"],
    "bent-over-low-pulley-rear-delt-fly": ["Bent_Over_Low-Pulley_Side_Lateral"],
    "seated-arnold-press": ["Arnold_Dumbbell_Press", "wger-20"],
    "cable-face-pull": ["Face_Pull"],
    "dumbbell-front-raise": ["Front_Two-Dumbbell_Raise"],
    "seated-dumbbell-press": ["Dumbbell_Shoulder_Press", "Seated_Dumbbell_Press", "wger-567"],
    "machine-reverse-fly": ["Reverse_Machine_Flyes"],
    "bent-over-dumbbell-reverse-fly": ["Reverse_Flyes", "wger-82"],
    "dumbbell-reverse-fly-on-incline-bench": ["wger-828"],
    "cable-external-rotation": ["External_Rotation_with_Cable", "wger-142"],
    "cable-internal-rotation": ["Cable_Internal_Rotation"],
    "close-grip-bench-press": ["Close-Grip_Barbell_Bench_Press", "wger-76"],
    "ez-bar-skullcrusher": ["Lying_Triceps_Press", "wger-246"],
    "weighted-tricep-dips": ["Dips_-_Triceps_Version"],
    "cable-tricep-extension-with-v-bar": ["Triceps_Pushdown_-_V-Bar_Attachment", "Triceps_Pushdown"],
    "tricep-bench-dip": ["Bench_Dips"],
    "tricep-kickback": ["Tricep_Dumbbell_Kickback"],
    "standing-barbell-curl": ["Barbell_Curl", "wger-91"],
    "incline-dumbbell-curl": ["Incline_Dumbbell_Curl", "wger-204"],
    "dumbbell-hammer-preacher-curl": ["Preacher_Hammer_Dumbbell_Curl"],
    "standing-hammer-curl": ["Hammer_Curls"],
    "ez-bar-preacher-curl": ["Preacher_Curl", "wger-465"],
    "cable-curl": ["Standing_Biceps_Cable_Curl", "wger-95"],
    "alternating-standing-dumbbell-curl": ["Dumbbell_Alternate_Bicep_Curl", "wger-1192"],
    "concentration-curl": ["Concentration_Curls", "wger-202"],
    "seated-barbell-wrist-curl": ["Seated_Palm-Up_Barbell_Wrist_Curl", "wger-51"],
    "reverse-grip-barbell-curl": ["Reverse_Barbell_Curl"],
    "plate-pinch-carry": ["Plate_Pinch"],
    "farmers-walk": ["Farmers_Walk", "wger-1116"],
    "reverse-barbell-wrist-curl": ["wger-48"],
    "dumbbell-wrist-curl": ["Seated_Dumbbell_Palms-Up_Wrist_Curl"],
    "barbell-shrug": ["Barbell_Shrug", "wger-570"],
    "dumbbell-shrug": ["Dumbbell_Shrug", "wger-572"],
    "barbell-upright-row": ["Upright_Barbell_Row"],
    "cable-shrug": ["Cable_Shrugs"],
    "machine-shrug": ["Leverage_Shrug"],
    "behind-the-back-barbell-shrug": ["Barbell_Shrug_Behind_The_Back"],
    "seated-cable-row": ["Seated_Cable_Rows", "wger-394"],
    "machine-t-bar-row": ["Lying_T-Bar_Row"],
    "bent-over-row": ["Bent_Over_Barbell_Row", "wger-83", "wger-1698"],
    "chest-supported-dumbbell-row": ["Dumbbell_Incline_Row", "wger-310", "wger-1283"],
    "high-inverted-row": ["Inverted_Row", "wger-1219"],
    "tripod-dumbbell-row": ["One-Arm_Dumbbell_Row"],
    "bent-over-dumbbell-row": ["Bent_Over_Two-Dumbbell_Row", "wger-81"],
    "machine-row": ["Leverage_Iso_Row", "wger-380"],
    "lat-pull-down": ["Wide-Grip_Lat_Pulldown", "wger-723", "wger-355"],
    "wide-grip-pull-up": ["Pullups"],
    "straight-arm-lat-pull-down": ["Straight-Arm_Pulldown"],
    "chin-up": ["Chin-Up"],
    "v-bar-pull-down": ["V-Bar_Pulldown", "wger-158"],
    "reverse-grip-lat-pull-down": ["Underhand_Cable_Pulldowns", "wger-1927"],
    "superman": ["Superman"],
    "sit-up": ["Sit-Up"],
    "lying-floor-leg-raise": ["wger-377"],
    "weighted-crunch": ["Weighted_Crunches"],
    "cable-crunch": ["Cable_Crunch", "wger-173"],
    "abdominal-barbell-rollouts": ["Barbell_Ab_Rollout_-_On_Knees"],
    "dead-bug": ["Dead_Bug"],
    "dumbbell-side-bends": ["Dumbbell_Side_Bend"],
    "barbell-hip-thrust": ["Barbell_Hip_Thrust", "wger-294"],
    "hyperextension": ["Hyperextensions_Back_Extensions", "wger-301"],
    "good-mornings": ["Good_Morning"],
    "bodyweight-glute-bridge": ["Butt_Lift_Bridge", "wger-1906"],
    "glute-kick-back": ["Glute_Kickback"],
    "cable-glute-kickback": ["One-Legged_Cable_Kickback", "wger-1131"],
    "barbell-back-squat": ["Barbell_Squat", "Barbell_Full_Squat", "wger-615"],
    "leg-press": ["Leg_Press"],
    "machine-hack-squat": ["Hack_Squat", "wger-1414"],
    "front-squat": ["Front_Barbell_Squat", "wger-257"],
    "leg-extension": ["Leg_Extensions", "wger-369"],
    "dumbbell-goblet-squat": ["wger-203"],
    "bulgarian-split-squat": ["Split_Squat_with_Dumbbells", "wger-1706"],
    "dumbbell-walking-lunge": ["wger-206"],
    "stiff-leg-deadlift": ["Stiff-Legged_Barbell_Deadlift", "wger-627"],
    "seated-leg-curl": ["Seated_Leg_Curl", "wger-366"],
    "exercise-ball-leg-curl": ["Ball_Leg_Curl"],
    "deadlifts": ["Barbell_Deadlift", "wger-184"],
    "leg-curl": ["Lying_Leg_Curls", "wger-365"],
    "glute-ham-raise": ["Glute_Ham_Raise"],
    "dumbbell-stiff-leg-deadlift": ["Stiff-Legged_Dumbbell_Deadlift"],
    "dumbbell-romanian-deadlift": ["wger-1652"],
    "hip-adduction-machine": ["Thigh_Adductor", "wger-12"],
    "cable-hip-adduction": ["Cable_Hip_Adduction"],
    "hip-abduction-machine": ["Thigh_Abductor"],
    "adductor-foam-rolling": ["wger-1860"],
    "standing-machine-calf-raise": ["Standing_Calf_Raises"],
    "seated-calf-raise": ["Seated_Calf_Raise", "wger-590"],
    "45-degree-leg-press-calf-raise": ["Calf_Press_On_The_Leg_Press_Machine", "wger-146"],
    "bodyweight-standing-calf-raise": ["wger-1243"],
    "donkey-calf-raise": ["Donkey_Calf_Raises"],
    "foam-rolling-anterior-calf": ["Anterior_Tibialis-SMR", "wger-1856"],
    "it-band-foam-rolling": ["Iliotibial_Tract-SMR", "wger-1857"],
    "concept-2-rowing-machine": ["Rowing_Stationary"],
    "bodyweight-jump-squat": ["Freehand_Jump_Squat"],
}


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "exercise-media-tool"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def prepare(slug, digest, cache):
    raw = cache / f"{slug}.mp4"
    if not raw.is_file() or hashlib.sha256(raw.read_bytes()).hexdigest() != digest:
        payload = fetch(f"{CDN}media/video/{slug}.mp4")
        if hashlib.sha256(payload).hexdigest() != digest:
            raise ValueError(f"{slug}: arquivo diferente do SHA256SUMS")
        raw.write_bytes(payload)
    ffmpeg("-i", str(raw), "-an", "-map_metadata", "-1", "-vf", "scale=640:-2", "-c:v", "libx264", "-profile:v", "main",
           "-pix_fmt", "yuv420p", "-crf", "30", "-preset", "veryslow", "-movflags", "+faststart", str(ASSETS / "videos" / f"{slug}.mp4"))
    # Quadro de 1 s: miniatura e pôster do vídeo. Os que já existem ficam como estão.
    photo = ASSETS / "photos" / f"galaxy-{slug}.webp"
    if not photo.is_file():
        ffmpeg("-ss", "1", "-i", str(raw), "-frames:v", "1", "-vf", "scale=480:-2", "-quality", "75", str(photo))


def catalog_ids(name):
    text = (ASSETS / name).read_text("utf-8")
    return {row["id"] for row in json.loads(text.split("=", 1)[1].strip().rstrip(";"))}


def main():
    cache = Path(sys.argv[1])
    cache.mkdir(parents=True, exist_ok=True)
    (ASSETS / "videos").mkdir(exist_ok=True)
    known = catalog_ids("catalog.js") | catalog_ids("wger-catalog.js")
    ids = [id_ for group in MATCHES.values() for id_ in group]
    missing, repeated = sorted(set(ids) - known), sorted({i for i in ids if ids.count(i) > 1})
    if missing or repeated:
        raise SystemExit(f"Fora do catálogo: {missing}\nRepetidos: {repeated}")
    sums = {}
    for line in fetch(f"{CDN}media/SHA256SUMS").decode().splitlines():
        digest, path = line.split()
        sums[Path(path).stem] = digest
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for job in [pool.submit(prepare, slug, sums[slug], cache) for slug in MATCHES]:
            job.result()
    clips = {id_: slug for slug, group in MATCHES.items() for id_ in group}
    content = {
        "source": f"https://github.com/namnq/workout-free-videos/tree/{TAG}",
        "author": "Galaxy Fitness / namnq", "license": "CC0 1.0",
        "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
        "clips": dict(sorted(clips.items())),
    }
    (ASSETS / "offline-videos.js").write_text(
        "window.GYM_OFFLINE_VIDEOS = " + json.dumps(content, ensure_ascii=False, separators=(",", ":")) + ";\n", "utf-8", newline="\n")
    size = sum(p.stat().st_size for p in (ASSETS / "videos").glob("*.mp4"))
    print(f"{len(MATCHES)} vídeos, {len(clips)} exercícios, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
