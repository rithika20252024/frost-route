# FrostRoute

FrostRoute is a safe winter walk and accessibility navigator that routes pedestrians around black ice, unshoveled sidewalks, slushy crossings, and unlit streets using recency-weighted hazard scoring on AWS.

- **Live Application:** https://frost-route.amplify.app/
- **API Endpoint:** https://qebt0pkfs7.execute-api.ap-south-1.amazonaws.com
- **Repository:** https://github.com/rithika20252024/frost-route

## Table of Contents

- [Objective](#objective)
- [Key Features](#key-features)
- [Stakeholders](#stakeholders)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Algorithms](#algorithms)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [API Reference](#api-reference)
- [Deployment](#deployment)

---

## Objective

Winter evenings introduce rapidly changing sidewalk hazards—black ice, unshoveled snowbanks, slush, and broken streetlights. Standard navigation tools optimize strictly for shortest distance, which frequently routes pedestrians, parents with strollers, wheelchair users, and older adults through unsafe blocks.

FrostRoute computes and compares the **Usual Fastest Route** against a **Recommended Safe Walk**, dynamically avoiding active hazards while expiring stale reports automatically.

## Key Features

1. **Full-Viewport Day/Night Cartographic Map:** Interactive street map with crisp daylight mode and an atmospheric **After Dark** mode displaying warm amber streetlight glow halos along lit arterial corridors. Compares the **Usual Fastest Route** (dashed vermilion) and **Recommended Safe Walk** (solid alpine teal) with on-map callout pills and animated flow indicators.
2. **Recency-Weighted Hazard Decay:** Scores every report with an exponential time-decay function (90-minute half-life) boosted by neighbor confirmations and zeroed out when marked cleared, backed by DynamoDB TTL (4-hour expiration). Includes a **Time-Decay Preview** scrubber (`Now` to `+3h`) and live decay curve.
3. **Accessibility Mobility Profiles:** Three profiles producing distinct routes on the map—**Standard**, **Stroller / Wheel** (prefers curb-cut, shoveled, slush-free corridors), and **After Dark** (prefers well-lit arterial avenues away from dark side streets).
4. **Live Walk Simulator & Safety Check-In:** Animates a pedestrian marker block-by-block from origin to destination with a live turn-by-turn guidance banner that reroutes dynamically if hazards change mid-walk, plus a one-click caregiver **Check-In** message.
5. **Municipal Crew Dispatch Priority & Corridor Analytics:** Ranks active hazards into `P1 / P2 / P3` dispatch tiers combining severity, confidence, confirmations, and hub proximity. The **Insights** modal compares all mobility profiles side-by-side (`GET /analytics`) and exports field reports to **311 CSV**.
6. **Warm Shelters, Geo-Radius & Saved Trips:** Toggleable layer for heated indoor refuges, Haversine geo-radius filtering (`360m` / `600m` / `900m`) with map overlay, hazard-type filters, and `localStorage`-persisted favorite trips.
7. **AWS Stack Inspector & Demo Scenarios:** Slide-over telemetry drawer showing recent Lambda latencies, DynamoDB TTL records, honest `Live` / `Local` / `Simulated` / `Preview` status badges, and the equivalent OpenSearch `geo_distance` query preview. Includes one-click demo scenarios (*Market Rush*, *Ice Storm*, *Lights Out*, *All Cleared*).
8. **Winter Walk Assistant (Strands Agents):** Plain-English Q&A grounded in live route, lighting, profile, and hazard data, with a deterministic zero-key fallback when `STRANDS_ENABLED=0`.

## Stakeholders

- **Pedestrians and Commuters:** People walking to transit stations, clinics, or winter markets after dark.
- **Caregivers and Accessibility Users:** Parents with strollers, wheelchair users, and older adults requiring ice-free, shoveled, well-lit routes.
- **Local Communities and City Crews:** Neighbors who report, confirm, or clear hazards, and municipal teams prioritizing salt dispatch.

## Architecture

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS| A[AWS Amplify - Next.js]
    A -->|REST / JSON| G[Amazon API Gateway - HTTP API]
    G -->|Invoke| L[AWS Lambda - Python 3.12]
    L -->|Read / Write + TTL| D[(Amazon DynamoDB - FrostRouteHazards)]
    L -->|Tool Calls| S[Strands Agents - Walk Assistant]
```

> **Note on local vs. live services:** In local mode (`LOCAL_MODE=1`), DynamoDB is simulated in memory with TTL expiration, geo-radius filtering runs via Haversine distance inside Lambda (the inspector shows the equivalent OpenSearch `geo_distance` query as a preview schema), and Strands Agents uses its deterministic fallback unless `STRANDS_ENABLED=1` is configured with AWS credentials.

## Tech Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4
- **Hosting:** AWS Amplify
- **API & Compute:** Amazon API Gateway (HTTP API v2), AWS Lambda (Python 3.12)
- **Database:** Amazon DynamoDB (`FrostRouteHazards` with TTL on `ttl`)
- **AI Agent:** Strands Agents (`backend/src/agent.py`)
- **Infrastructure as Code:** AWS SAM (`backend/template.yaml`)

## Algorithms

### 1. Recency-Weighted Hazard Confidence

Each hazard's confidence score $C \in [0, 1]$ decays exponentially with age $\Delta t$ (half-life $T_{1/2} = 5400\text{ s}$, or 90 minutes) and scales with neighbor confirmations $k$:

$$C = \min\left(1.0,\; 2^{-\Delta t / T_{1/2}} \cdot \min(1.0,\; 0.55 + 0.15(k - 1))\right)$$

Hazards marked as cleared immediately drop to $C = 0$.

### 2. Profile-Weighted Safe Routing (Dijkstra)

- **Fastest Route:** Uniform edge cost ($1.0$ per block).
- **Recommended Safe Walk:** Combines hazard penalties (`severity(type, profile) * C`) with per-profile sidewalk/lighting preferences (`PROFILE_NODE_BIAS`) so `Standard`, `Stroller / Wheel`, and `After Dark` each optimize for their real-world mobility constraints.

| Hazard Type | Standard | Stroller / Wheel | After Dark |
| --- | ---: | ---: | ---: |
| `black_ice` | 10.0 | 14.0 | 18.0 |
| `unshoveled` | 6.0 | 16.0 | 8.0 |
| `unlit` | 4.0 | 5.0 | 15.0 |
| `slush` | 3.0 | 10.0 | 5.0 |

### 3. Municipal Dispatch Priority Score

Each active hazard receives a `0–100` priority score (`P1 ≥ 70`, `P2 ≥ 45`, `P3 < 45`) weighting severity (48%), confidence (30%), confirmations (12%), and transit-hub proximity (10%).

## Project Structure

```text
frost-route/
├── backend/
│   ├── template.yaml                  # AWS SAM template (API Gateway, Lambda, DynamoDB)
│   ├── tests/
│   │   └── test_app.py                # 22 unittest cases covering decay, routing, analytics, validation
│   └── src/
│       ├── app.py                     # Lambda handler, DynamoDB, Dijkstra, decay, analytics, scenarios
│       ├── agent.py                   # Strands Agents Winter Walk Assistant
│       ├── local_server.py            # Threaded local HTTP wrapper for development
│       └── requirements.txt           # Python dependencies
├── frontend/
│   ├── app/
│   │   ├── components/
│   │   │   ├── AwsInspector.tsx       # Live Lambda trace, DynamoDB TTL, OpenSearch preview drawer
│   │   │   ├── DecayCurve.tsx         # Inline SVG 90-minute exponential decay chart
│   │   │   ├── ErrorBoundary.tsx      # React recovery boundary
│   │   │   ├── Icons.tsx              # Custom stroke SVG icons
│   │   │   ├── InsightsModal.tsx      # Corridor analytics matrix & 311 CSV export
│   │   │   ├── NeighborhoodMap.tsx    # Day/Night SVG map, routes, shelters, live walker avatar
│   │   │   ├── ReportDrawer.tsx       # Anchored field-report composer
│   │   │   ├── WalkAssistantDock.tsx  # Floating Walk Assistant dock
│   │   │   └── types.ts               # Shared TypeScript interfaces & metadata
│   │   ├── page.tsx                   # Full-viewport spatial application shell
│   │   ├── layout.tsx                 # Root layout (IBM Plex Sans & IBM Plex Mono)
│   │   └── globals.css                # Tailwind v4 styles & motion tokens
│   ├── next.config.ts                 # Next.js configuration
│   └── package.json                   # Node dependencies
└── README.md
```

## Getting Started

### Prerequisites

- Python 3.12+
- Node.js 18+ and npm

### Run Locally

1. Start the local backend API (runs on `http://localhost:3001`):
   ```bash
   python3 backend/src/local_server.py
   ```
2. Start the Next.js frontend (runs on `http://localhost:3000`):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

### Run Tests & Checks

```bash
# Backend unit tests (22 tests)
python -m unittest discover -s backend/tests -v

# Frontend lint, type-check, and production build
cd frontend
npm run lint
npx tsc --noEmit
npm run build
```

## API Reference

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/hazards` | List hazards (`offsetSec`, `nearLat`, `nearLon`, `radiusM`), `storageMode`, `geoEngine`, and `environment` telemetry |
| `GET` | `/analytics` | Return hazard breakdowns by type/tier and a side-by-side safety matrix across all mobility profiles |
| `POST` | `/hazards` | Create a validated hazard report with 4-hour TTL |
| `POST` | `/hazards/{id}/confirm` | Confirm an existing hazard and refresh recency |
| `POST` | `/hazards/{id}/clear` | Mark a hazard cleared (`confidence = 0.0`) |
| `POST` | `/route` | Compute Fastest vs. Safe Walk with `profile`, `offsetSec`, `directions`, and explainable `comparison` |
| `POST` | `/ask` | Ask the Strands Agents Winter Walk Assistant |
| `POST` | `/demo/reset` | Restore default local demo hazards (`LOCAL_MODE=1`) |
| `POST` | `/demo/scenario` | Switch demo scenarios (`market_rush`, `black_ice_storm`, `after_dark_outage`, `all_cleared`) |

## Deployment

Deployed on AWS (`ap-south-1`):

1. **DynamoDB:** Create table `FrostRouteHazards` with partition key `id` (`String`) and enable TTL on `ttl`.
2. **Lambda:** Deploy `backend/src/app.py` and `backend/src/agent.py` to `frost-route-api` (Python 3.12) with environment variable `HAZARDS_TABLE=FrostRouteHazards`.
3. **API Gateway:** Create an HTTP API routing `GET /hazards`, `GET /analytics`, `POST /hazards`, `POST /hazards/{id}/confirm`, `POST /hazards/{id}/clear`, `POST /route`, `POST /ask`, `POST /demo/reset`, and `POST /demo/scenario` to `frost-route-api` with CORS enabled.
4. **AWS Amplify:** Connect this repository (`main` branch, root directory `frontend`) with `NEXT_PUBLIC_API_URL` set to the API Gateway Invoke URL.
