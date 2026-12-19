import heapq
import json
import math
import os
import time
import uuid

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

HAZARD_SEVERITY = {
    "black_ice": 10.0,
    "unshoveled": 6.0,
    "unlit": 4.0,
    "slush": 3.0,
}

# In-memory store for local development without DynamoDB/LocalStack
_LOCAL_HAZARDS = {}


def _seed_local_hazards():
    if _LOCAL_HAZARDS:
        return
    now = int(time.time())
    seeds = [
        {
            "id": "hz-101",
            "type": "black_ice",
            "label": "Black ice near Oak & 2nd",
            "x": 2,
            "y": 1,
            "confirmations": 3,
            "cleared": False,
            "createdAt": now - 600,
            "updatedAt": now - 300,
            "ttl": now + 14400,
        },
        {
            "id": "hz-102",
            "type": "unshoveled",
            "label": "Unshoveled snowbank on Elm",
            "x": 1,
            "y": 2,
            "confirmations": 2,
            "cleared": False,
            "createdAt": now - 1800,
            "updatedAt": now - 1200,
            "ttl": now + 14400,
        },
        {
            "id": "hz-103",
            "type": "unlit",
            "label": "Broken streetlight at Parkside",
            "x": 3,
            "y": 3,
            "confirmations": 1,
            "cleared": False,
            "createdAt": now - 4800,
            "updatedAt": now - 4800,
            "ttl": now + 14400,
        },
    ]
    for item in seeds:
        _LOCAL_HAZARDS[item["id"]] = item


def _get_table():
    if LOCAL_MODE or boto3 is None:
        return None
    return boto3.resource("dynamodb").Table(TABLE_NAME)


def compute_confidence(hazard: dict, now: int | None = None) -> float:
    """Score hazard confidence [0.0, 1.0] using exponential time decay + confirmations."""
    if hazard.get("cleared"):
        return 0.0
    now = now or int(time.time())
    age = max(0, now - int(hazard.get("updatedAt", hazard.get("createdAt", now))))
    decay = math.exp(-math.log(2) * age / DECAY_HALF_LIFE_SEC)
    confirmations = int(hazard.get("confirmations", 1))
    boost = min(1.0, 0.55 + 0.15 * (confirmations - 1))
    return round(min(1.0, decay * boost), 2)


def _list_hazards() -> list[dict]:
    now = int(time.time())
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
        if item.get("ttl", now + 1) < now:
            continue
        conf = compute_confidence(item, now)
        enriched.append({**item, "confidence": conf})
    enriched.sort(key=lambda h: h.get("updatedAt", 0), reverse=True)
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


def _dijkstra(start: tuple[int, int], end: tuple[int, int], hazards: list[dict], avoid_hazards: bool):
    """Find path on a 5x5 grid (0..4, 0..4). Returns (path, total_cost, hazard_hits)."""
    hazard_map: dict[tuple[int, int], list[dict]] = {}
    for h in hazards:
        if h["confidence"] > 0.05:
            hazard_map.setdefault((int(h["x"]), int(h["y"])), []).append(h)

    pq = [(0.0, start, [start])]
    best = {start: 0.0}

    while pq:
        cost, node, path = heapq.heappop(pq)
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
            if 0 <= nx <= 4 and 0 <= ny <= 4:
                step_cost = 1.0
                if avoid_hazards:
                    for h in hazard_map.get((nx, ny), []):
                        sev = HAZARD_SEVERITY.get(h["type"], 5.0)
                        step_cost += sev * h["confidence"]
                new_cost = cost + step_cost
                if new_cost < best.get((nx, ny), float("inf")):
                    best[(nx, ny)] = new_cost
                    heapq.heappush(pq, (new_cost, (nx, ny), path + [(nx, ny)]))

    return [start], 0.0, []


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
    http_ctx = event.get("requestContext", {}).get("http", {})
    method = event.get("httpMethod") or http_ctx.get("method", "GET")
    path = event.get("path") or event.get("rawPath", "/")

    if method == "OPTIONS":
        return _response(200, {"ok": True})

    if method == "GET" and path == "/hazards":
        return _response(200, {"hazards": _list_hazards()})

    body = {}
    if event.get("body"):
        try:
            body = json.loads(event["body"])
        except json.JSONDecodeError:
            return _response(400, {"error": "Invalid JSON body"})

    if method == "POST" and path == "/hazards":
        now = int(time.time())
        hazard_type = body.get("type", "black_ice")
        if hazard_type not in HAZARD_SEVERITY:
            hazard_type = "black_ice"
        item = {
            "id": f"hz-{uuid.uuid4().hex[:6]}",
            "type": hazard_type,
            "label": body.get("label") or f"{hazard_type.replace('_', ' ').title()} reported",
            "x": int(body.get("x", 2)),
            "y": int(body.get("y", 2)),
            "confirmations": 1,
            "cleared": False,
            "createdAt": now,
            "updatedAt": now,
            "ttl": now + 14400,
        }
        _save_hazard(item)
        item["confidence"] = compute_confidence(item, now)
        return _response(201, {"hazard": item})

    if method == "POST" and path.startswith("/hazards/") and path.endswith("/confirm"):
        hazard_id = path.split("/")[2]
        item = _get_hazard(hazard_id)
        if not item:
            return _response(404, {"error": "Hazard not found"})
        now = int(time.time())
        item["confirmations"] = int(item.get("confirmations", 1)) + 1
        item["cleared"] = False
        item["updatedAt"] = now
        _save_hazard(item)
        item["confidence"] = compute_confidence(item, now)
        return _response(200, {"hazard": item})

    if method == "POST" and path.startswith("/hazards/") and path.endswith("/clear"):
        hazard_id = path.split("/")[2]
        item = _get_hazard(hazard_id)
        if not item:
            return _response(404, {"error": "Hazard not found"})
        now = int(time.time())
        item["cleared"] = True
        item["updatedAt"] = now
        _save_hazard(item)
        item["confidence"] = 0.0
        return _response(200, {"hazard": item})

    if method == "POST" and path == "/route":
        start = tuple(body.get("start", [0, 0]))
        end = tuple(body.get("end", [4, 4]))
        hazards = _list_hazards()

        fastest_path, fastest_cost, fastest_hits = _dijkstra(start, end, hazards, avoid_hazards=False)
        safe_path, safe_cost, safe_hits = _dijkstra(start, end, hazards, avoid_hazards=True)

        return _response(
            200,
            {
                "fastest": {
                    "path": fastest_path,
                    "steps": len(fastest_path) - 1,
                    "hazardsEncountered": len(fastest_hits),
                    "safetyScore": max(10, int(100 - sum(h["confidence"] * 30 for h in fastest_hits))),
                },
                "safest": {
                    "path": safe_path,
                    "steps": len(safe_path) - 1,
                    "hazardsEncountered": len(safe_hits),
                    "safetyScore": max(10, int(100 - sum(h["confidence"] * 30 for h in safe_hits))),
                },
            },
        )

    if method == "POST" and path == "/ask":
        question = body.get("question", "").strip()
        if not question:
            return _response(400, {"error": "Question is required"})
        start = tuple(body.get("start", [0, 0]))
        end = tuple(body.get("end", [4, 4]))
        hazards = _list_hazards()
        _, _, fastest_hits = _dijkstra(start, end, hazards, avoid_hazards=False)
        _, _, safe_hits = _dijkstra(start, end, hazards, avoid_hazards=True)
        fastest_info = {
            "hazardsEncountered": len(fastest_hits),
            "safetyScore": max(10, int(100 - sum(h["confidence"] * 30 for h in fastest_hits))),
        }
        safest_info = {
            "hazardsEncountered": len(safe_hits),
            "safetyScore": max(10, int(100 - sum(h["confidence"] * 30 for h in safe_hits))),
        }
        return _response(200, ask_walk_assistant(question, hazards, safest_info, fastest_info))

    return _response(404, {"error": "Not found"})
