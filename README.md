# FrostRoute

Safe Winter Walk & Accessibility Navigator — built for the **Build for winter, run it on AWS** hackathon.

## Problem
Walking home from a holiday market—or navigating with a stroller, wheelchair, or elderly parent—after dark in winter means dealing with black ice, unshoveled sidewalks, and unlit paths.

## The Hard Part
Winter hazards change fast. FrostRoute scores each crowdsourced hazard by **recency + confirmation count** (with automatic TTL decay) so stale reports don't block good routes while fresh black-ice reports trigger immediate rerouting.

## AWS Stack
- **Frontend:** AWS Amplify (Next.js / React)
- **API & Compute:** Amazon API Gateway + AWS Lambda
- **Storage & Search:** Amazon DynamoDB (TTL-enabled hazard reports) + OpenSearch (geo-radius queries)
- **Local Dev:** LocalStack + AWS SAM CLI
