"""FrostRoute Winter Walk Assistant powered by Strands Agents (with deterministic fallback)."""

import os

try:
    from strands import Agent, tool
    STRANDS_AVAILABLE = True
except ImportError:
    STRANDS_AVAILABLE = False

    def tool(fn):
        return fn


PROFILE_LABELS = {
    "standard": "standard walk",
    "stroller": "stroller or wheelchair trip",
    "senior_night": "after-dark or careful senior walk",
}


def ask_walk_assistant(
    question: str,
    hazards: list[dict],
    safest: dict,
    fastest: dict,
    profile: str = "standard",
) -> dict:
    """Answer a user's winter-walk question using Strands Agents or a deterministic fallback."""
    active = [h for h in hazards if not h.get("cleared") and h.get("confidence", 0) > 0.05]
    profile_label = PROFILE_LABELS.get(profile, "walk")

    if STRANDS_AVAILABLE and os.environ.get("STRANDS_ENABLED", "0") == "1":
        @tool
        def get_active_hazards() -> list[dict]:
            """Return currently active winter hazards with confidence scores."""
            return active

        @tool
        def get_route_comparison() -> dict:
            """Return safety scores, steps, and lighting for safest vs fastest routes."""
            return {"profile": profile_label, "safest": safest, "fastest": fastest}

        agent = Agent(
            tools=[get_active_hazards, get_route_comparison],
            system_prompt=(
                "You are FrostRoute's Winter Walk Assistant. "
                "Give concise, plain-English guidance for pedestrians, caregivers with strollers, "
                "wheelchair users, and older adults. Cite specific street names or landmarks."
            ),
        )
        reply = str(agent(question))
        return {"answer": reply, "poweredBy": "Strands Agents"}

    # Deterministic, zero-key fallback grounded in live route & hazard data
    q = question.lower()
    safe_score = safest.get("safetyScore", 100)
    safe_steps = safest.get("steps", 0)
    safe_mins = safest.get("estimatedMinutes", safe_steps * 2)
    fast_score = fastest.get("safetyScore", 0)
    fast_hits = fastest.get("hazardsEncountered", 0)
    safe_light = safest.get("lightingPct", 100)
    fast_encountered = fastest.get("encounteredHazards", [])

    if "ice" in q or "slip" in q or "where" in q or "hazard" in q:
        ice_alerts = [h for h in active if h.get("type") == "black_ice"]
        if not active:
            answer = "All clear right now — no active winter hazards are above the confidence threshold. Both routes are open."
        elif ice_alerts:
            top = ice_alerts[0]
            age_min = max(1, round(int(top.get("ageSeconds", 0)) / 60))
            answer = (
                f"{top['label']} was updated {age_min} min ago ({int(top['confidence'] * 100)}% certainty, "
                f"{top.get('confirmations', 1)} confirmation(s)). FrostRoute routes around it via "
                f"the Safe Walk ({safe_score}% safe, {safe_steps} blocks, ~{safe_mins} min)."
            )
        else:
            top = active[0]
            answer = (
                f"No active black ice reports. Most recent alert: {top['label']} "
                f"({int(top['confidence'] * 100)}% certainty). The Safe Walk stays at {safe_score}% safety."
            )
    elif "dark" in q or "light" in q or "night" in q or "lit" in q:
        unlit = [h for h in active if h.get("type") == "unlit"]
        if unlit:
            answer = (
                f"{len(unlit)} unlit street alert(s) active (including '{unlit[0]['label']}'). "
                f"The Recommended Safe Walk keeps {safe_light}% lit coverage over {safe_steps} blocks."
            )
        else:
            answer = (
                f"All blocks along the recommended path are well lit ({safe_light}% lit coverage, "
                f"{safe_score}% safe, ~{safe_mins} min)."
            )
    elif "stroller" in q or "wheelchair" in q or "parent" in q or "elder" in q or "senior" in q or "accessible" in q or "safe" in q:
        snow_count = sum(1 for h in active if h.get("type") in ("unshoveled", "slush"))
        avoided = ", ".join(h["label"] for h in fast_encountered[:2])
        detail = f" It bypasses {avoided}." if avoided else ""
        answer = (
            f"For a {profile_label}, take the Safe Walk: {safe_score}% safe, {safe_steps} blocks (~{safe_mins} min), "
            f"{safe_light}% lit.{detail} The fastest path drops to {fast_score}% safe with {fast_hits} hazard(s)"
            f"{f' and {snow_count} snow/slush alert(s) active nearby' if snow_count else ''}."
        )
    elif "decay" in q or "old" in q or "expire" in q or "ttl" in q:
        answer = (
            "Reports lose half their confidence every 90 minutes unless neighbors confirm them. "
            "Every record also carries a 4-hour DynamoDB TTL so stale winter reports clear automatically."
        )
    else:
        extra_blocks = max(0, safe_steps - fastest.get("steps", safe_steps))
        detour_txt = f"only {extra_blocks} extra block(s)" if extra_blocks else "the same distance"
        answer = (
            f"Safe Walk is {safe_score}% safe ({safe_steps} blocks, ~{safe_mins} min — {detour_txt} vs fastest) "
            f"and avoids {fast_hits} hazard(s) on the fastest path. {len(active)} active alert(s) are live right now."
        )

    return {"answer": answer, "poweredBy": "Strands Agents (Local Mode)"}
