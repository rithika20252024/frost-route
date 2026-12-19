# FrostRoute

FrostRoute is a safe winter walk and accessibility navigator that routes pedestrians around black ice, unshoveled sidewalks, slushy crossings, and unlit streets using recency-weighted hazard scoring on AWS.

- **Live Application:** https://frost-route.amplify.app/
- **API Endpoint:** https://qebt0pkfs7.execute-api.ap-south-1.amazonaws.com

## Table of Contents

- [Objective](#objective)
- [Unique Selling Proposition](#unique-selling-proposition)
- [Stakeholders](#stakeholders)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Algorithms](#algorithms)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Deployment](#deployment)

---

## Objective

Winter evenings introduce rapidly changing sidewalk hazards—black ice, unshoveled snowbanks, slush, and broken streetlights. Standard navigation tools optimize strictly for shortest distance, which frequently routes pedestrians, parents with strollers, wheelchair users, and older adults through unsafe blocks.

FrostRoute solves this by computing and comparing the **Usual Fastest Route** against a **Recommended Safe Walk**, dynamically avoiding active hazards while expiring stale reports automatically.

## Unique Selling Proposition

1. **Recency-Weighted Hazard Decay:** Winter hazards are temporary. FrostRoute scores each report using an exponential time-decay function (90-minute half-life) combined with neighbor confirmations, backed by DynamoDB Time-to-Live (TTL) expiration. A live **Time-Decay Preview** scrubber and decay curve let users visualize how older alerts lose weight and unblock routes.
2. **Cartographic Route Comparison & Explainable Detours:** Draws the **Usual Fastest Route** (dashed vermilion) against the **Recommended Safe Walk** (solid alpine teal) on an interactive street map with **accessibility profiles** (`Standard`, `Stroller / Wheel`, `After Dark`), micro-metrics (`Safety`, `Lit`, `Clear`), plain-English turn-by-turn steps, and clickable *"Avoids…"* detour chips.
3. **One-Click Geo-Radius & AWS Live Inspector:** Supports Haversine geo-radius filtering (`GET /hazards?nearLat=...&nearLon=...&radiusM=...`) with a live map overlay, plus an **AWS Stack Inspector** displaying recent Lambda call latencies, DynamoDB TTL records, and the equivalent OpenSearch `geo_distance` query.
4. **Winter Walk Assistant (Strands Agents):** Lets users ask natural-language questions (such as *"Is it safe with a stroller?"*) grounded in live route, lighting, and hazard data.

## Stakeholders

- **Pedestrians and Commuters:** People walking to transit stations, clinics, or winter markets after dark.
- **Caregivers and Accessibility Users:** Parents with strollers, wheelchair users, and older adults who require ice-free, well-lit paths.
- **Local Communities:** Neighbors who report, confirm, or clear hazards in real time.

## Architecture

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS| A[AWS Amplify - Next.js]
    A -->|REST / JSON| G[Amazon API Gateway - HTTP API]
    G -->|Invoke| L[AWS Lambda - Python 3.12]
    L -->|Read / Write + TTL| D[(Amazon DynamoDB - FrostRouteHazards)]
    L -->|Tool Calls| S[Strands Agents - Walk Assistant]
```

## Tech Stack

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **Hosting:** AWS Amplify
- **API & Compute:** Amazon API Gateway (HTTP API v2), AWS Lambda (Python 3.12)
- **Database:** Amazon DynamoDB (with `ttl` attribute enabled)
- **AI Agent:** Strands Agents (`backend/src/agent.py`)
- **Infrastructure as Code:** AWS SAM (`backend/template.yaml`)

## Algorithms

### 1. Recency-Weighted Hazard Confidence

Each hazard's confidence score $C \in [0, 1]$ decays exponentially with age $\Delta t$ (half-life $T_{1/2} = 5400\text{ s}$, or 90 minutes) and scales with neighbor confirmations $k$:

$$C = \min\left(1.0,\; 2^{-\Delta t / T_{1/2}} \cdot \min(1.0,\; 0.55 + 0.15(k - 1))\right)$$

Hazards marked as cleared immediately drop to $C = 0$.

### 2. Safe-Path Routing (Weighted Dijkstra)

- **Fastest Route:** Uniform edge cost ($1.0$ per block).
- **Recommended Safe Walk:** Edge cost $= 1.0 + \text{severity}(\text{type}) \times C$, where severity weights are `black_ice: 10.0`, `unshoveled: 6.0`, `unlit: 4.0`, and `slush: 3.0`.

## Project Structure

```text
frost-route/
├── backend/
│   ├── template.yaml           # AWS SAM template (API Gateway, Lambda, DynamoDB)
│   └── src/
│       ├── app.py              # Lambda handler, DynamoDB integration, Dijkstra & decay logic
│       ├── agent.py            # Strands Agents Winter Walk Assistant
│       ├── local_server.py     # Local HTTP wrapper for development
│       └── requirements.txt    # Python dependencies
├── frontend/
│   ├── app/
│   │   ├── page.tsx            # Interactive map, route comparison, hazard feed, and assistant
│   │   ├── layout.tsx          # Root layout
│   │   └── globals.css         # Tailwind CSS styles
│   ├── next.config.ts          # Next.js configuration
│   └── package.json            # Node dependencies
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

### Run Tests

```bash
python -m unittest discover -s backend/tests -v
```

### API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/hazards` | List hazards (supports `offsetSec`, `nearLat`, `nearLon`, `radiusM`) |
| `POST` | `/hazards` | Create a new hazard report with input validation & 4h TTL |
| `POST` | `/hazards/{id}/confirm` | Confirm an existing hazard and refresh recency |
| `POST` | `/hazards/{id}/clear` | Mark a hazard cleared (`confidence = 0.0`) |
| `POST` | `/route` | Compute Fastest vs. Safe Walk with `profile`, `offsetSec`, `directions`, and `comparison` |
| `POST` | `/ask` | Ask the Strands Agents Winter Walk Assistant |
| `POST` | `/demo/reset` | Restore default local demo hazards (`LOCAL_MODE=1`) |
| `POST` | `/demo/scenario` | Switch demo scenarios (`market_rush`, `black_ice_storm`, `after_dark_outage`, `all_cleared`) |

## Deployment

Deployed on AWS (`ap-south-1`):

1. **DynamoDB:** Create table `FrostRouteHazards` with partition key `id` (`String`) and enable TTL on `ttl`.
2. **Lambda:** Deploy `backend/src/app.py` and `backend/src/agent.py` to `frost-route-api` (Python 3.12) with environment variable `HAZARDS_TABLE=FrostRouteHazards`.
3. **API Gateway:** Create an HTTP API routing `GET /hazards`, `POST /hazards`, `POST /hazards/{id}/confirm`, `POST /hazards/{id}/clear`, `POST /route`, and `POST /ask` to `frost-route-api` with CORS enabled.
4. **AWS Amplify:** Connect this repository (`main` branch, root directory `frontend`) with `NEXT_PUBLIC_API_URL` set to the API Gateway Invoke URL.
