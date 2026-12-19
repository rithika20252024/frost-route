# FrostRoute ❄️

**Safe Winter Walk & Accessibility Navigator** — built for the **Build for winter, run it on AWS** hackathon.

- **Live App:** https://frost-route.amplify.app/
- **API Endpoint:** https://qebt0pkfs7.execute-api.ap-south-1.amazonaws.com

---

## 🎯 Objective
Winter evenings bring sudden black ice, unshoveled sidewalks, slushy crossings, and broken streetlights. Standard navigation apps optimize purely for **shortest distance**, often routing pedestrians, parents with strollers, wheelchair users, and seniors straight through hazardous blocks.

**FrostRoute** computes and compares the **Usual Fastest Route** against the **Recommended Safe Walk**, dynamically rerouting around active winter hazards while automatically decaying stale reports over time.

---

## 💡 Unique Selling Proposition (USP)
1. **Recency-Weighted Hazard Decay (The Hard Part):** Winter hazards are temporary—ice melts and sidewalks get shoveled. FrostRoute scores every report using an exponential time-decay model (90-minute half-life) combined with neighbor confirmations, plus automatic DynamoDB TTL expiration.
2. **Non-Tech-Savvy First UI:** Plain-English landmarks (*Holiday Market*, *Central Station*), tap-to-report neighborhood blocks, and one-click **👍 Still There** / **✅ It's Cleared** community updates.
3. **Built-in Strands Agents Concierge:** Users can ask natural questions like *"Is it safe with a stroller?"* or *"Where is the black ice?"* and receive plain-English guidance grounded in live route and hazard data.

---

## 👥 Stakeholders
- **Everyday Pedestrians & Commuters:** Walking to transit stations or holiday markets after dark.
- **Accessibility & Caregivers:** Parents with strollers, wheelchair users, and elderly walkers who need ice-free, well-lit paths.
- **Local Communities & Volunteers:** Neighbors who report, confirm, or mark hazards as cleared in real time.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS| A[AWS Amplify\nNext.js + Tailwind]
    A -->|REST / JSON| G[Amazon API Gateway\nHTTP API]
    G -->|Invoke| L[AWS Lambda\nPython 3.12]
    L -->|Read / Write + TTL| D[(Amazon DynamoDB\nFrostRouteHazards)]
    L -->|Tool Calls| S[Strands Agents\nWinter Walk Concierge]
```

---

## 🛠️ Tech Stack
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **Hosting:** AWS Amplify
- **API & Compute:** Amazon API Gateway (HTTP API v2) + AWS Lambda (Python 3.12)
- **Database:** Amazon DynamoDB (with `ttl` Time-to-Live enabled)
- **AI Agent:** Strands Agents (`backend/src/agent.py`)
- **Infrastructure as Code:** AWS SAM (`backend/template.yaml`)

---

## 🧮 Algorithms

### 1. Recency-Weighted Hazard Confidence
Each hazard's confidence score $C \in [0, 1]$ decays exponentially with age $\Delta t$ (half-life $T_{1/2} = 5400\text{ s}$ / 90 minutes) and scales with neighbor confirmations $k$:

$$C = \min\left(1.0,\; 2^{-\Delta t / T_{1/2}} \cdot \min(1.0,\; 0.55 + 0.15(k - 1))\right)$$

Cleared hazards immediately drop to $C = 0$.

### 2. Safe-Path Routing (Weighted Dijkstra)
- **Fastest Route:** Uniform edge cost ($1.0$ per block).
- **Recommended Safe Walk:** Edge cost $= 1.0 + \text{severity}(\text{type}) \times C$, where severity weights are `black_ice: 10.0`, `unshoveled: 6.0`, `unlit: 4.0`, `slush: 3.0`.

---

## 📁 Project Structure

```text
frost-route/
├── backend/
│   ├── template.yaml           # AWS SAM template (API Gateway, Lambda, DynamoDB)
│   └── src/
│       ├── app.py              # Lambda handler, DynamoDB integration, Dijkstra & decay logic
│       ├── agent.py            # Strands Agents Winter Walk Concierge
│       ├── local_server.py     # Local HTTP wrapper for development
│       └── requirements.txt    # Python dependencies
├── frontend/
│   ├── app/
│   │   ├── page.tsx            # Interactive map, route comparison, hazard feed & AI assistant
│   │   ├── layout.tsx          # App layout
│   │   └── globals.css         # Tailwind CSS styles
│   ├── next.config.ts          # Next.js configuration
│   └── package.json            # Node dependencies
└── README.md
```

---

## 🚀 Implementation & Deployment

### Local Development
1. **Start Backend:**
   ```bash
   python3 backend/src/local_server.py
   ```
2. **Start Frontend:**
   ```bash
   cd frontend && npm install && npm run dev
   ```
   Open `http://localhost:3000`.

### AWS Cloud Deployment (`ap-south-1`)
1. **DynamoDB:** Create table `FrostRouteHazards` with partition key `id` (`String`) and enable TTL on `ttl`.
2. **Lambda:** Deploy `backend/src/app.py` and `backend/src/agent.py` to `frost-route-api` (Python 3.12) with `HAZARDS_TABLE=FrostRouteHazards`.
3. **API Gateway:** Create an HTTP API routing `GET /hazards`, `POST /hazards`, `POST /hazards/{id}/confirm`, `POST /hazards/{id}/clear`, `POST /route`, and `POST /ask` to `frost-route-api` with CORS enabled.
4. **AWS Amplify:** Connect this GitHub repository (`main` branch, root directory `frontend`) with `NEXT_PUBLIC_API_URL` set to the API Gateway Invoke URL.
