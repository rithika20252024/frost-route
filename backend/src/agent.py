"""FrostRoute Winter Walk Concierge powered by Strands Agents (with deterministic fallback)."""

import os

try:
    from strands import Agent, tool
    STRANDS_AVAILABLE = True
except ImportError:
    STRANDS_AVAILABLE = False

    def tool(fn):
        return fn


def ask_walk_assistant(question: str, hazards: list[dict], safest: dict, fastest: dict) -> dict:
    """Answer a user's winter-walk question using Strands Agents or a deterministic fallback."""
    active = [h for h in hazards if not h.get("cleared") and h.get("confidence", 0) > 0.05]

    if STRANDS_AVAILABLE and os.environ.get("STRANDS_ENABLED", "0") == "1":
        @tool
        def get_active_hazards() -> list[dict]:
            """Return currently active winter hazards with confidence scores."""
            return active

        @tool
        def get_route_comparison() -> dict:
            """Return safety scores and step counts for safest vs fastest routes."""
            return {"safest": safest, "fastest": fastest}

        agent = Agent(
            tools=[get_active_hazards, get_route_comparison],
            system_prompt=(
                "You are FrostRoute's friendly Winter Walk Assistant. "
                "Give short, plain-English advice for non-tech-savvy walkers, parents with strollers, and seniors."
            ),
        )
        reply = str(agent(question))
        return {"answer": reply, "poweredBy": "Strands Agents"}

    # Deterministic, zero-key fallback so the demo always works reliably
    q = question.lower()
    if "ice" in q or "hazard" in q or "slip" in q or "where" in q:
        if not active:
            answer = "Good news! There are no active winter hazards reported right now. Both routes look clear."
        else:
            top = active[0]
            answer = (
                f"There are {len(active)} active alert(s) right now. "
                f"The most recent is '{top['label']}' ({int(top['confidence'] * 100)}% certainty). "
                f"Take the Recommended Safe Walk ({safest.get('safetyScore', 100)}% safe) to steer clear of it."
            )
    elif "stroller" in q or "wheelchair" in q or "parent" in q or "safe" in q:
        answer = (
            f"For a stroller or careful walk, take the Recommended Safe Walk ({safest.get('safetyScore', 100)}% safe, "
            f"{safest.get('steps', 0)} blocks). The usual fastest route is only {fastest.get('safetyScore', 0)}% safe "
            f"and passes {fastest.get('hazardsEncountered', 0)} reported hazard(s)."
        )
    else:
        answer = (
            f"Recommended Safe Walk is {safest.get('safetyScore', 100)}% safe ({safest.get('steps', 0)} blocks) "
            f"and avoids {fastest.get('hazardsEncountered', 0)} hazard(s) on the fastest path. "
            f"There are currently {len(active)} active community alert(s)."
        )

    return {"answer": answer, "poweredBy": "Strands Agents (Local Mode)"}
