# Auckland Weekend Planner Infrastructure

This directory contains the AWS CDK stack and Lambda handlers for the serverless backend.

## Completed Features

- CDK stack provisioning for:
  - DynamoDB single-table design (`PlannerData` with PK/SK + TTL)
  - S3 image caching bucket with CloudFront CDN distribution (OAC)
  - API Gateway HTTP API (`/api/v2/plan`, `/api/v2/agent`, `/api/v2/events`, `/api/v2/metrics`)
  - Three distinct, resilient ingestion Lambda functions with staggered EventBridge scheduling
- **Staggered Ingestion Schedules (EventBridge)**:
  - **Eventfinda** (`PreWarmingCron`): Monday & Friday at 2:00 AM NZST (`cron(0 14 ? * SUN,THU *)`)
  - **OurAuckland** (`OurAucklandSurfaceIngest`): Monday & Friday at 2:15 AM NZST (`cron(15 14 ? * SUN,THU *)`)
  - **Auckland for Kids** (`AucklandKidsIngest`): Monday & Friday at 2:30 AM NZST (`cron(30 14 ? * SUN,THU *)`)
- **Serverless Headless Browser (Playwright + Chromium)**:
  - `OurAucklandSurfaceIngest` runs `@sparticuz/chromium` (1536MB memory) to pass Cloudflare Turnstile anti-bot challenges and extract full official council event listings within an authenticated browser session.
  - Features randomized jitter delays (500ms–1200ms) and bot challenge detection guardrails.
- **Multi-Source Deduplication & Quality Filter (`lambda/shared/dedupe.ts`)**:
  - Cross-source title normalization and Levenshtein similarity scoring.
  - Global quality gate: blocks invalid or challenge titles (`Events`, `Just a moment...`, `403 Forbidden`, `Untitled event`) and adult content keywords.
  - Provenance tracking via `seenInSources` and `canonicalSource`.
- Multi-LLM fallback chain in the API Lambda (Gemini 2.5 Flash Lite -> Gemini 2.5 Flash -> AWS Bedrock Claude 4.5 Haiku).
- SSM Parameter Store runtime secrets and parameter loading with warm-Lambda caching.

## Planned Features

- Narrow IAM permissions to specific Bedrock model ARNs.
- Restrict CORS allowOrigins for production domains.
- Add structured logging, metrics, and alarms.
- Add integration tests for API and cron handlers.
- Expand dev dry-run coverage for ingest Lambdas if more sources are added.

## Prerequisites

- Node.js 22+
- AWS CLI configured
- Bedrock model access in ap-southeast-2
- Eventfinda credentials


## Build and Deploy

```bash
cd infrastructure
npm install
npm run build
npx cdk bootstrap aws://<account-id>/ap-southeast-2
npx cdk deploy
```

After deployment, take the CloudFormation output InfrastructureStack.ApiV2Url and append /api/v2/plan for frontend usage.

The same base URL also serves `/api/v2/events`, `/api/v2/agent`, and `/api/v2/metrics`.

Example:

```text
https://abc123.execute-api.ap-southeast-2.amazonaws.com/ + api/v2/plan
= https://abc123.execute-api.ap-southeast-2.amazonaws.com/api/v2/plan
```

## Runtime Parameters

Expected SSM path:

- /AucklandPlanner/Config/GEMINI_API_KEY
- /AucklandPlanner/Config/EVENTFINDA_USERNAME
- /AucklandPlanner/Config/EVENTFINDA_PASSWORD
- INGEST_DRY_RUN=true can be used in a dev environment to run the ingest path without DynamoDB writes or image uploads.

The Lambda handlers read the base configuration from SSM and cache it in memory between warm invocations.

## Useful Commands

```bash
# Compare infrastructure changes
npx cdk diff

# Deploy stack updates
npx cdk deploy

# Tail API logs
aws logs tail /aws/lambda/InfrastructureStack-ApiHandler --follow --region ap-southeast-2

# Tail Eventfinda cron logs
aws logs tail /aws/lambda/InfrastructureStack-PreWarmingCron --follow --region ap-southeast-2

# Tail OurAuckland Playwright ingest logs
aws logs tail /aws/lambda/InfrastructureStack-OurAucklandSurfaceIngest --follow --region ap-southeast-2

# Tail Auckland for Kids ingest logs
aws logs tail /aws/lambda/InfrastructureStack-AucklandKidsIngest --follow --region ap-southeast-2

# Run full database and log diagnostic inspection
npx ts-node scratch/inspect_all.ts

# Run all unit tests
npm test

# Run a dev dry-run locally (no DynamoDB writes or image uploads)
INGEST_DRY_RUN=true npm test -- --runInBand test/dedupe.test.ts

# Destroy all deployed resources
npx cdk destroy
```

## Detailed Deployment Instructions

See DEPLOYMENT_GUIDE.md at repository root.
