import heapq
import json
import math
import os
import time
import uuid
from urllib.parse import parse_qs

try:
    import boto3
    from botocore.exceptions import BotoCoreError, ClientError
except ImportError:
    boto3 = None

from agent import ask_walk_assistant

LOCAL_MODE = os.environ.get("LOCAL_MODE", "0") == "1"
TABLE_NAME = os.environ.get("HAZARDS_TABLE", "FrostRouteHazards")

# Half-life in seconds for hazard confidence decay (90 minutes)
DECAY_HALF_LIFE_SEC = 5400
DEFAULT_TTL_SEC = 14400  # 4 hours

# Grid metadata mirroring the frontend cartographic map
GRID_SIZE = 5
BASE_LAT = 43.6560
BASE_LON = -79.3860
STEP_LAT = -0.0022
STEP_LON = 0.0028

STREETS_X = ["1st Ave", "2nd Ave", "Oak St", "Elm St", "Parkside"]
STREETS_Y = ["North", "Pine", "Maple", "Cedar", "South"]

LANDMARKS = {
    (0, 0): "Holiday Market",
    (4, 4): "Central Station",
    (0, 4): "Winter Park",
    (4, 0): "Oakridge Clinic",
    (2, 2): "Town Square",
}

HAZARD_SEVERITY = {
    "black_ice": 10.0,
    "unshoveled": 6.0,
    "unlit": 4.0,
    "slush": 3.0,
}

# Accessibility-weighted severity multipliers and walking pace (min per block)
WALK_PROFILES = {
    "standard": {
        "label": "Standard Walk",
        "minPerBlock": 2.4,
        "weights": {"black_ice": 10.0, "unshoveled": 6.0, "unlit": 4.0, "slush": 3.0},
    },
    "stroller": {
        "label": "Stroller / Wheelchair",
        "minPerBlock": 3.0,
        "weights": {"black_ice": 14.0, "unshoveled": 16.0, "unlit": 5.0, "slush": 10.0},
    },
    "senior_night": {
        "label": "After Dark / Elderly",
        "minPerBlock": 3.2,
        "weights": {"black_ice": 18.0, "unshoveled": 8.0, "unlit": 15.0, "slush": 5.0},
    },
}

# In-memory store for local development without DynamoDB/LocalStack
_LOCAL_HAZARDS: dict[str, dict] = {}


def _grid_to_latlon(x: int, y: int) -> tuple[float, float]:
    return round(BASE_LAT + y * STEP_LAT, 5), round(BASE_LON + x * STEP_LON, 5)


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return int(round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))))


def _place_name(x: int, y: int) -> str:
    return LANDMARKS.get((x, y), f"{STREETS_Y[y]} & {STREETS_X[x]}")


def _seed_local_hazards(force: bool = False):
    if _LOCAL_HAZARDS and not force:
        return
    _LOCAL_HAZARDS.clear()
    now = int(time.time())
    seeds = [
        {
            "id": "hz-101",
            "type": "black_ice",
            "label": "Black ice sheet on 1st Ave near Maple",
            "x": 0,
            "y": 2,
            "confirmations": 3,
            "cleared": False,
            "createdAt": now - 660,
            "updatedAt": now - 480,  # 8 min ago
            "ttl": now + DEFAULT_TTL_SEC - 660,
        },
        {
            "id": "hz-102",
            "type": "unshoveled",
            "label": "Unshoveled snowdrift blocking Oak & Pine",
            "x": 2,
            "y": 1,
            "confirmations": 2,
            "cleared": False,
            "createdAt": now - 2100,
            "updatedAt": now - 1680,  # 28 min ago
            "ttl": now + DEFAULT_TTL_SEC - 2100,
        },
        {
            "id": "hz-103",
            "type": "unlit",
            "label": "Two streetlights out along Elm & Cedar",
            "x": 3,
            "y": 3,
            "confirmations": 2,
            "cleared": False,
            "createdAt": now - 4900,
            "updatedAt": now - 4800,  # 80 min ago
            "ttl": now + DEFAULT_TTL_SEC - 4900,
        },
        {
            "id": "hz-104",
            "type": "slush",
            "label": "Deep slush pooling on South St crosswalk",
            "x": 2,
            "y": 4,
            "confirmations": 1,
            "cleared": False,
            "createdAt": now - 3600,
            "updatedAt": now - 3120,  # 52 min ago
            "ttl": now + DEFAULT_TTL_SEC - 3600,
        },
        {
            "id": "hz-105",
            "type": "black_ice",
            "label": "Icy patch near Town Square east entrance",
            "x": 2,
            "y": 2,
            "confirmations": 2,
            "cleared": True,
            "createdAt": now - 5400,
            "updatedAt": now - 840,
            "ttl": now + DEFAULT_TTL_SEC - 5400,
        },
    ]
    for item in seeds:
        _LOCAL_HAZARDS[item["id"]] = item


def _load_scenario(scenario: str) -> bool:
    """Load curated multi-hazard scenarios for instant 3-minute hackathon demos."""
    global _CURRENT_SCENARIO
    now = int(time.time())
    if scenario == "market_rush":
        _CURRENT_SCENARIO = "market_rush"
        _seed_local_hazards(force=True)
        return True

    _LOCAL_HAZARDS.clear()
    presets: dict[str, list[dict]] = {
        "black_ice_storm": [
            {
                "id": "hz-201",
                "type": "black_ice",
                "label": "Sheet black ice across 1st Ave & Pine",
                "x": 0,
                "y": 1,
                "confirmations": 4,
                "cleared": False,
                "createdAt": now - 420,
                "updatedAt": now - 240,
                "ttl": now + DEFAULT_TTL_SEC - 420,
            },
            {
                "id": "hz-202",
                "type": "black_ice",
                "label": "Freezing rain glaze at 1st Ave & Maple",
                "x": 0,
                "y": 2,
                "confirmations": 3,
                "cleared": False,
                "createdAt": now - 600,
                "updatedAt": now - 300,
                "ttl": now + DEFAULT_TTL_SEC - 600,
            },
            {
                "id": "hz-203",
                "type": "unshoveled",
                "label": "Plow berm blocking 2nd Ave curb cut",
                "x": 1,
                "y": 0,
                "confirmations": 2,
                "cleared": False,
                "createdAt": now - 900,
                "updatedAt": now - 720,
                "ttl": now + DEFAULT_TTL_SEC - 900,
            },
            {
                "id": "hz-204",
                "type": "slush",
                "label": "Blocked storm drain on South & Elm",
                "x": 3,
                "y": 4,
                "confirmations": 2,
                "cleared": False,
                "createdAt": now - 1500,
                "updatedAt": now - 1200,
                "ttl": now + DEFAULT_TTL_SEC - 1500,
            },
            {
                "id": "hz-205",
                "type": "unlit",
                "label": "Dim alley lights near Cedar & Elm",
                "x": 3,
                "y": 3,
                "confirmations": 1,
                "cleared": False,
                "createdAt": now - 3200,
                "updatedAt": now - 3000,
                "ttl": now + DEFAULT_TTL_SEC - 3200,
            },
        ],
        "after_dark_outage": [
            {
                "id": "hz-301",
                "type": "unlit",
                "label": "Circuit outage along 1st Ave (3 lamps dark)",
                "x": 0,
                "y": 2,
                "confirmations": 3,
                "cleared": False,
                "createdAt": now - 540,
                "updatedAt": now - 360,
                "ttl": now + DEFAULT_TTL_SEC - 540,
            },
            {
                "id": "hz-302",
                "type": "unlit",
                "label": "Streetlight out at Winter Park east gate",
                "x": 1,
                "y": 4,
                "confirmations": 2,
                "cleared": False,
                "createdAt": now - 1100,
                "updatedAt": now - 840,
                "ttl": now + DEFAULT_TTL_SEC - 1100,
            },
            {
                "id": "hz-303",
                "type": "black_ice",
                "label": "Unseen ice patch in shadow on Oak & Cedar",
                "x": 2,
                "y": 3,
                "confirmations": 2,
                "cleared": False,
                "createdAt": now - 780,
                "updatedAt": now - 520,
                "ttl": now + DEFAULT_TTL_SEC - 780,
            },
            {
                "id": "hz-304",
                "type": "slush",
                "label": "Refreezing slush by Town Square south",
                "x": 2,
                "y": 2,
                "confirmations": 1,
                "cleared": False,
                "createdAt": now - 2400,
                "updatedAt": now - 2100,
                "ttl": now + DEFAULT_TTL_SEC - 2400,
            },
        ],
        "all_cleared": [
            {
                "id": "hz-401",
                "type": "black_ice",
                "label": "Salted and cleared on 1st Ave & Maple",
                "x": 0,
                "y": 2,
                "confirmations": 3,
                "cleared": True,
                "createdAt": now - 5400,
                "updatedAt": now - 360,
                "ttl": now + DEFAULT_TTL_SEC - 5400,
            },
            {
                "id": "hz-402",
                "type": "unshoveled",
                "label": "City crew shoveled Oak & Pine",
                "x": 2,
                "y": 1,
                "confirmations": 2,
                "cleared": True,
                "createdAt": now - 4200,
                "updatedAt": now - 480,
                "ttl": now + DEFAULT_TTL_SEC - 4200,
            },
        ],
    }

    selected = presets.get(scenario)
    if not selected:
        _CURRENT_SCENARIO = "market_rush"
        _seed_local_hazards(force=True)
        return False
    _CURRENT_SCENARIO = scenario
    for item in selected:
        _LOCAL_HAZARDS[item["id"]] = item
    return True


def _get_table():
    if LOCAL_MODE or boto3 is None:
        return None
    return boto3.resource("dynamodb").Table(TABLE_NAME)


def _safe_int(val, default: int = 0) -> int:
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return default


def _safe_float(val) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _parse_coord(raw, default: tuple[int, int]) -> tuple[int, int]:
    if not isinstance(raw, (list, tuple)) or len(raw) != 2:
        return default
    x, y = _safe_int(raw[0], default[0]), _safe_int(raw[1], default[1])
    if 0 <= x < GRID_SIZE and 0 <= y < GRID_SIZE:
        return (x, y)
    raise ValueError(f"Coordinates must be integers between 0 and {GRID_SIZE - 1}.")


def _sanitize_label(raw: str, fallback: str) -> str:
    cleaned = " ".join(str(raw or "").split())[:140]
    return cleaned if cleaned else fallback


def compute_confidence_breakdown(hazard: dict, now: int | None = None) -> dict:
    """Return confidence score and its interpretable decay/confirmation components."""
    if hazard.get("cleared"):
        return {"confidence": 0.0, "decayFactor": 0.0, "confirmationBoost": 0.0}
    now = now or int(time.time())
    age = max(0, now - int(hazard.get("updatedAt", hazard.get("createdAt", now))))
    decay = math.exp(-math.log(2) * age / DECAY_HALF_LIFE_SEC)
    confirmations = max(1, int(hazard.get("confirmations", 1)))
    boost = min(1.0, 0.55 + 0.15 * (confirmations - 1))
    conf = round(min(1.0, decay * boost), 2)
    return {
        "confidence": conf,
        "decayFactor": round(decay, 2),
        "confirmationBoost": round(boost, 2),
    }


def compute_confidence(hazard: dict, now: int | None = None) -> float:
    """Score hazard confidence [0.0, 1.0] using exponential time decay + confirmations."""
    return compute_confidence_breakdown(hazard, now)["confidence"]


# Simulated winter weather context per demo scenario
SCENARIO_ENV = {
    "market_rush": {"tempC": -2.4, "refreezeRisk": "High", "visibility": "Dusk", "crewStatus": "2 crews en route"},
    "black_ice_storm": {"tempC": -4.8, "refreezeRisk": "Severe", "visibility": "Freezing rain", "crewStatus": "All crews deployed"},
    "after_dark_outage": {"tempC": -3.1, "refreezeRisk": "High", "visibility": "Dark · Outage", "crewStatus": "Utility + salt notified"},
    "all_cleared": {"tempC": 1.2, "refreezeRisk": "Low", "visibility": "Clear", "crewStatus": "Standby"},
}

_CURRENT_SCENARIO = "market_rush"


def _compute_priority_score(item: dict, confidence: float) -> int:
    """Compute 0-100 municipal dispatch priority combining severity, confidence, confirmations, and hub proximity."""
    if item.get("cleared") or confidence <= 0.05:
        return 0
    sev = HAZARD_SEVERITY.get(item.get("type", "slush"), 4.0) / 10.0  # 0.3..1.0
    confs = min(1.0, int(item.get("confirmations", 1)) / 4.0)
    x, y = int(item.get("x", 0)), int(item.get("y", 0))
    # Higher impact near landmarks (Holiday Market, Town Square, Central Station, Clinic, Park)
    hub_bonus = 1.0 if (x, y) in LANDMARKS else 0.72 if x == 0 or y == 4 or x == 4 else 0.55
    score = (0.48 * sev + 0.30 * confidence + 0.12 * confs + 0.10 * hub_bonus) * 100
    return max(10, min(100, int(round(score))))


def _enrich_hazard(item: dict, now: int) -> dict:
    x, y = int(item.get("x", 0)), int(item.get("y", 0))
    lat, lon = _grid_to_latlon(x, y)
    updated_at = int(item.get("updatedAt", item.get("createdAt", now)))
    ttl = int(item.get("ttl", now + DEFAULT_TTL_SEC))
    breakdown = compute_confidence_breakdown(item, now)
    priority_score = _compute_priority_score(item, breakdown["confidence"])
    priority_tier = "P1" if priority_score >= 70 else "P2" if priority_score >= 45 else "P3" if priority_score > 0 else "Done"
    return {
        **item,
        "x": x,
        "y": y,
        "lat": lat,
        "lon": lon,
        "place": _place_name(x, y),
        "confidence": breakdown["confidence"],
        "decayFactor": breakdown["decayFactor"],
        "confirmationBoost": breakdown["confirmationBoost"],
        "priorityScore": priority_score,
        "priorityTier": priority_tier,
        "ageSeconds": max(0, now - updated_at),
        "ttlRemainingSec": max(0, ttl - now),
    }


def _list_hazards(
    offset_sec: int = 0,
    near_lat: float | None = None,
    near_lon: float | None = None,
    radius_m: float | None = None,
) -> list[dict]:
    now = int(time.time()) + max(0, int(offset_sec))
    table = _get_table()
    if table is None:
        _seed_local_hazards()
        items = list(_LOCAL_HAZARDS.values())
    else:
        try:
            items = table.scan().get("Items", [])
        except (BotoCoreError, ClientError):
            _seed_local_hazards()
            items = list(_LOCAL_HAZARDS.values())

    enriched = []
    for item in items:
        if int(item.get("ttl", now + 1)) < now:
            continue
        rec = _enrich_hazard(item, now)
        if near_lat is not None and near_lon is not None:
            dist = _haversine_meters(near_lat, near_lon, rec["lat"], rec["lon"])
            rec["distanceMeters"] = dist
            if radius_m is not None and dist > radius_m:
                continue
        enriched.append(rec)
    enriched.sort(key=lambda h: (h.get("cleared", False), -h.get("confidence", 0.0), -h.get("updatedAt", 0)))
    return enriched


def _save_hazard(item: dict):
    table = _get_table()
    if table is None:
        _seed_local_hazards()
        _LOCAL_HAZARDS[item["id"]] = item
        return
    table.put_item(Item=item)


def _get_hazard(hazard_id: str) -> dict | None:
    table = _get_table()
    if table is None:
        _seed_local_hazards()
        return _LOCAL_HAZARDS.get(hazard_id)
    res = table.get_item(Key={"id": hazard_id})
    return res.get("Item")


# Real-world pedestrian infrastructure preferences per mobility profile
# (lower = preferred sidewalk quality/lighting/curb-cuts)
PROFILE_NODE_BIAS = {
    "standard": {},
    "stroller": {
        # Prefer smooth curb-cut ramp corridor via North St -> 2nd Ave -> Maple -> Town Square
        (1, 0): -0.20,
        (1, 1): -0.15,
        (1, 2): -0.15,
        (2, 2): -0.20,
        (3, 2): -0.15,
        (4, 2): -0.15,
        # Slight penalty on narrow/steep residential cut-throughs
        (0, 1): 0.25,
        (0, 3): 0.35,
        (0, 4): 0.35,
        (3, 1): 0.30,
    },
    "senior_night": {
        # Prefer bright, well-lit arterial streets (North St -> Oakridge Clinic -> Parkside)
        (1, 0): -0.25,
        (2, 0): -0.25,
        (3, 0): -0.25,
        (4, 0): -0.30,
        (4, 1): -0.25,
        (4, 2): -0.20,
        (4, 3): -0.20,
        # Slight penalty on dim park/side-street shortcuts after dark
        (0, 4): 0.45,
        (1, 3): 0.30,
        (1, 2): 0.25,
    },
}


def _dijkstra(
    start: tuple[int, int],
    end: tuple[int, int],
    hazards: list[dict],
    avoid_hazards: bool,
    profile: str = "standard",
):
    """Find path on a 5x5 grid (0..4, 0..4). Returns (path, total_cost, hazard_hits)."""
    weights = WALK_PROFILES.get(profile, WALK_PROFILES["standard"])["weights"]
    node_bias = PROFILE_NODE_BIAS.get(profile, {})

    hazard_map: dict[tuple[int, int], list[dict]] = {}
    for h in hazards:
        if h["confidence"] > 0.05:
            hazard_map.setdefault((int(h["x"]), int(h["y"])), []).append(h)

    pq = [(0.0, 0, start, [start])]
    best = {start: 0.0}

    while pq:
        cost, steps, node, path = heapq.heappop(pq)
        if node == end:
            hits = []
            for px, py in path:
                for h in hazard_map.get((px, py), []):
                    hits.append(h)
            return path, round(cost, 2), hits

        if cost > best.get(node, float("inf")):
            continue

        x, y = node
        for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
            nx, ny = x + dx, y + dy
            if 0 <= nx < GRID_SIZE and 0 <= ny < GRID_SIZE:
                step_cost = 1.0
                if avoid_hazards:
                    step_cost = max(0.65, step_cost + node_bias.get((nx, ny), 0.0))
                    for h in hazard_map.get((nx, ny), []):
                        sev = weights.get(h["type"], HAZARD_SEVERITY.get(h["type"], 5.0))
                        step_cost += sev * h["confidence"]
                new_cost = cost + step_cost
                if new_cost < best.get((nx, ny), float("inf")):
                    best[(nx, ny)] = new_cost
                    heapq.heappush(pq, (new_cost, steps + 1, (nx, ny), path + [(nx, ny)]))

    return [start], 0.0, []


def _build_directions(path: list[tuple[int, int]]) -> list[str]:
    if len(path) <= 1:
        return [f"Already at {_place_name(*path[0])}."]
    instructions = [f"Start at {_place_name(*path[0])}."]
    for i in range(len(path) - 1):
        x1, y1 = path[i]
        x2, y2 = path[i + 1]
        if x2 > x1:
            direction, street = "east", STREETS_Y[y1]
        elif x2 < x1:
            direction, street = "west", STREETS_Y[y1]
        elif y2 > y1:
            direction, street = "south", STREETS_X[x1]
        else:
            direction, street = "north", STREETS_X[x1]
        dest = _place_name(x2, y2)
        instructions.append(f"Walk {direction} along {street} to {dest}.")
    return instructions


def _summarize_route(path: list[tuple[int, int]], hits: list[dict], profile: str) -> dict:
    steps = max(0, len(path) - 1)
    min_per_block = WALK_PROFILES.get(profile, WALK_PROFILES["standard"])["minPerBlock"]
    penalty = sum(h["confidence"] * (34 if h["type"] == "black_ice" else 22) for h in hits)
    safety_score = max(8, min(100, int(round(100 - penalty))))
    unlit_hits = sum(1 for h in hits if h["type"] == "unlit")
    snow_hits = sum(1 for h in hits if h["type"] in ("unshoveled", "slush"))
    total_nodes = max(1, len(path))
    lighting_pct = max(20, int(round(100 * (total_nodes - unlit_hits) / total_nodes)))
    clear_surface_pct = max(20, int(round(100 * (total_nodes - snow_hits) / total_nodes)))
    return {
        "path": [list(p) for p in path],
        "steps": steps,
        "distanceMeters": steps * 180,
        "estimatedMinutes": max(1, int(round(steps * min_per_block))),
        "hazardsEncountered": len(hits),
        "encounteredHazards": [
            {"id": h["id"], "type": h["type"], "label": h["label"], "confidence": h["confidence"]}
            for h in hits
        ],
        "safetyScore": safety_score,
        "lightingPct": lighting_pct,
        "clearSurfacePct": clear_surface_pct,
        "directions": _build_directions(path),
    }


def _parse_query_params(event: dict) -> dict[str, str]:
    qs = event.get("queryStringParameters") or {}
    if qs:
        return {str(k): str(v) for k, v in qs.items() if v is not None}
    raw = event.get("rawQueryString") or ""
    if raw:
        return {k: v[0] for k, v in parse_qs(raw).items() if v}
    raw_path = event.get("path") or ""
    if "?" in raw_path:
        return {k: v[0] for k, v in parse_qs(raw_path.split("?", 1)[1]).items() if v}
    return {}


def _response(status: int, body: dict | list):
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        },
        "body": json.dumps(body, default=str),
    }


def lambda_handler(event, context=None):
    try:
        return _handle_request(event, context)
    except Exception:
        # Never leak internal stack traces or environment details to clients
        return _response(500, {"error": "Internal server error"})


def _handle_request(event, context=None):
    http_ctx = event.get("requestContext", {}).get("http", {})
    method = event.get("httpMethod") or http_ctx.get("method", "GET")
    raw_path = event.get("path") or event.get("rawPath", "/")
    path = raw_path.split("?", 1)[0]
    params = _parse_query_params(event)

    if method == "OPTIONS":
        return _response(200, {"ok": True})

    if method == "GET" and path == "/analytics":
        offset_sec = max(0, min(86400, _safe_int(params.get("offsetSec", 0), 0)))
        start = (max(0, min(GRID_SIZE - 1, _safe_int(params.get("sx", 0), 0))), max(0, min(GRID_SIZE - 1, _safe_int(params.get("sy", 0), 0))))
        end = (max(0, min(GRID_SIZE - 1, _safe_int(params.get("ex", 4), 4))), max(0, min(GRID_SIZE - 1, _safe_int(params.get("ey", 4), 4))))
        hazards = _list_hazards(offset_sec=offset_sec)
        active = [h for h in hazards if not h.get("cleared") and h.get("confidence", 0) > 0.05]
        by_type = {t: 0 for t in HAZARD_SEVERITY}
        by_tier = {"P1": 0, "P2": 0, "P3": 0}
        for h in active:
            if h["type"] in by_type:
                by_type[h["type"]] += 1
            tier = h.get("priorityTier")
            if tier in by_tier:
                by_tier[tier] += 1
        avg_conf = round(sum(h["confidence"] for h in active) / len(active), 2) if active else 0.0

        profile_matrix = {}
        for prof in WALK_PROFILES:
            p_path, _, p_hits = _dijkstra(start, end, hazards, avoid_hazards=True, profile=prof)
            profile_matrix[prof] = _summarize_route(p_path, p_hits, prof)
        f_path, _, f_hits = _dijkstra(start, end, hazards, avoid_hazards=False, profile="standard")
        fastest_summary = _summarize_route(f_path, f_hits, "standard")

        return _response(
            200,
            {
                "activeCount": len(active),
                "clearedCount": len(hazards) - len(active),
                "averageConfidence": avg_conf,
                "byType": by_type,
                "byTier": by_tier,
                "fastest": {
                    "safetyScore": fastest_summary["safetyScore"],
                    "estimatedMinutes": fastest_summary["estimatedMinutes"],
                    "hazardsEncountered": fastest_summary["hazardsEncountered"],
                },
                "profiles": {
                    k: {
                        "safetyScore": v["safetyScore"],
                        "estimatedMinutes": v["estimatedMinutes"],
                        "lightingPct": v["lightingPct"],
                        "clearSurfacePct": v["clearSurfacePct"],
                        "hazardsEncountered": v["hazardsEncountered"],
                    }
                    for k, v in profile_matrix.items()
                },
            },
        )

    if method == "GET" and path == "/hazards":
        offset_sec = max(0, min(86400, _safe_int(params.get("offsetSec", 0), 0)))
        near_lat = _safe_float(params.get("nearLat"))
        near_lon = _safe_float(params.get("nearLon"))
        radius_m = _safe_float(params.get("radiusM"))
        if radius_m is not None:
            radius_m = max(50.0, min(20000.0, radius_m))
        hazards = _list_hazards(offset_sec=offset_sec, near_lat=near_lat, near_lon=near_lon, radius_m=radius_m)
        using_ddb = _get_table() is not None
        return _response(
            200,
            {
                "hazards": hazards,
                "halfLifeSeconds": DECAY_HALF_LIFE_SEC,
                "ttlSeconds": DEFAULT_TTL_SEC,
                "simulatedOffsetSec": offset_sec,
                "storageMode": "dynamodb" if using_ddb else "local_memory",
                "geoEngine": "haversine_in_lambda",
                "scenario": _CURRENT_SCENARIO,
                "environment": SCENARIO_ENV.get(_CURRENT_SCENARIO, SCENARIO_ENV["market_rush"]),
            },
        )

    body = {}
    if event.get("body"):
        try:
            body = json.loads(event["body"])
        except json.JSONDecodeError:
            return _response(400, {"error": "Invalid JSON body"})

    if method == "POST" and path == "/demo/reset":
        if LOCAL_MODE or _get_table() is None:
            _seed_local_hazards(force=True)
            return _response(200, {"ok": True, "hazards": _list_hazards()})
        return _response(200, {"ok": False, "message": "Demo reset is only enabled in local mode."})

    if method == "POST" and path == "/demo/scenario":
        scenario = str(body.get("scenario", "market_rush"))
        if LOCAL_MODE or _get_table() is None:
            ok = _load_scenario(scenario)
            return _response(200, {"ok": ok, "scenario": scenario, "hazards": _list_hazards()})
        return _response(200, {"ok": False, "message": "Demo scenarios are only enabled in local mode."})

    if method == "POST" and path == "/hazards":
        now = int(time.time())
        hazard_type = str(body.get("type", "black_ice"))
        if hazard_type not in HAZARD_SEVERITY:
            return _response(400, {"error": f"Invalid hazard type: {hazard_type}"})
        try:
            x, y = _parse_coord([body.get("x", 2), body.get("y", 2)], (2, 2))
        except ValueError as exc:
            return _response(400, {"error": str(exc)})
        fallback_label = f"{hazard_type.replace('_', ' ').title()} near {_place_name(x, y)}"
        item = {
            "id": f"hz-{uuid.uuid4().hex[:6]}",
            "type": hazard_type,
            "label": _sanitize_label(body.get("label", ""), fallback_label),
            "x": x,
            "y": y,
            "confirmations": 1,
            "cleared": False,
            "createdAt": now,
            "updatedAt": now,
            "ttl": now + DEFAULT_TTL_SEC,
        }
        _save_hazard(item)
        return _response(201, {"hazard": _enrich_hazard(item, now)})

    if method == "POST" and path.startswith("/hazards/") and path.endswith("/confirm"):
        hazard_id = path.split("/")[2]
        item = _get_hazard(hazard_id)
        if not item:
            return _response(404, {"error": "Hazard not found"})
        now = int(time.time())
        item["confirmations"] = int(item.get("confirmations", 1)) + 1
        item["cleared"] = False
        item["updatedAt"] = now
        item["ttl"] = now + DEFAULT_TTL_SEC
        _save_hazard(item)
        return _response(200, {"hazard": _enrich_hazard(item, now)})

    if method == "POST" and path.startswith("/hazards/") and path.endswith("/clear"):
        hazard_id = path.split("/")[2]
        item = _get_hazard(hazard_id)
        if not item:
            return _response(404, {"error": "Hazard not found"})
        now = int(time.time())
        item["cleared"] = True
        item["updatedAt"] = now
        _save_hazard(item)
        return _response(200, {"hazard": _enrich_hazard(item, now)})

    if method == "POST" and path == "/route":
        try:
            start = _parse_coord(body.get("start"), (0, 0))
            end = _parse_coord(body.get("end"), (4, 4))
        except ValueError as exc:
            return _response(400, {"error": str(exc)})
        profile = str(body.get("profile", "standard"))
        if profile not in WALK_PROFILES:
            profile = "standard"
        offset_sec = max(0, min(86400, _safe_int(body.get("offsetSec", 0), 0)))
        hazards = _list_hazards(offset_sec=offset_sec)

        fastest_path, _, fastest_hits = _dijkstra(start, end, hazards, avoid_hazards=False, profile=profile)
        safe_path, _, safe_hits = _dijkstra(start, end, hazards, avoid_hazards=True, profile=profile)

        fastest_summary = _summarize_route(fastest_path, fastest_hits, profile)
        safest_summary = _summarize_route(safe_path, safe_hits, profile)
        safe_hit_ids = {h["id"] for h in safe_hits}
        avoided = [
            {
                "id": h["id"],
                "type": h["type"],
                "label": h["label"],
                "place": h["place"],
                "confidence": h["confidence"],
            }
            for h in fastest_hits
            if h["id"] not in safe_hit_ids
        ]

        return _response(
            200,
            {
                "profile": profile,
                "simulatedOffsetSec": offset_sec,
                "fastest": fastest_summary,
                "safest": safest_summary,
                "comparison": {
                    "safetyGainPts": safest_summary["safetyScore"] - fastest_summary["safetyScore"],
                    "extraSteps": max(0, safest_summary["steps"] - fastest_summary["steps"]),
                    "extraMinutes": max(0, safest_summary["estimatedMinutes"] - fastest_summary["estimatedMinutes"]),
                    "avoidedHazards": avoided,
                },
            },
        )

    if method == "POST" and path == "/ask":
        question = _sanitize_label(body.get("question", ""), "")
        if not question:
            return _response(400, {"error": "Question is required"})
        try:
            start = _parse_coord(body.get("start"), (0, 0))
            end = _parse_coord(body.get("end"), (4, 4))
        except ValueError as exc:
            return _response(400, {"error": str(exc)})
        profile = str(body.get("profile", "standard"))
        if profile not in WALK_PROFILES:
            profile = "standard"
        offset_sec = max(0, min(86400, _safe_int(body.get("offsetSec", 0), 0)))
        hazards = _list_hazards(offset_sec=offset_sec)
        fastest_path, _, fastest_hits = _dijkstra(start, end, hazards, avoid_hazards=False, profile=profile)
        safe_path, _, safe_hits = _dijkstra(start, end, hazards, avoid_hazards=True, profile=profile)
        fastest_info = _summarize_route(fastest_path, fastest_hits, profile)
        safest_info = _summarize_route(safe_path, safe_hits, profile)
        return _response(
            200,
            ask_walk_assistant(question, hazards, safest_info, fastest_info, profile=profile),
        )

    return _response(404, {"error": "Not found"})
