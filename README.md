# YOUGO — Goo Fast Gambia

MVP V1.0 monorepo for the Gambian ride-hailing platform.

## Applications
- `apps/client`: passenger mobile app (Expo / React Native)
- `apps/driver`: driver mobile app (Expo / React Native)
- `apps/operations`: operations web app
- `packages/shared`: shared domain types and validation
- `supabase/migrations`: database schema and policies
- `supabase/functions`: server-side dispatch and ride workflows

## Product constraints
- Market: The Gambia; currency: GMD.
- Vehicle categories: cars and Tuk Tuk.
- Drivers are independent vehicle owners.
- Dispatch assignment must be server-authoritative and atomic; no simulated assignment.
- Electronic payment integrations remain out of scope until providers are verified.

## Safety and delivery
- Never expose Supabase service-role or secret keys in client applications.
- All exposed tables require RLS and least-privilege policies.
- Work directly on `main`; no branches or pull requests.
- A commit is not a deployment. Builds and deployments require separate verification.

## Current status
Initial repository scaffold. Features are not yet implemented or production-ready.
