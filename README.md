# Inbox & Allocation Backend (Node + TypeScript)

This sample implements core backend logic for inbox + allocation:
1.atomic allocate
2.claim, resolve
3.operator status with grace window & worker
4.schema + seed data

## Prereqs
1.PostgreSQL running locally
2.`psql` or ability to run the migrations via the provided script

## Quick start (local)
1.Clone files into a directory as shown.
2.Copy `.env.example` -> `.env` and edit `DATABASE_URL`.
3.Install dependencies:

## .env

DATABASE_URL=postgres://postgres:psql_password@localhost:5432/inbox_alloc
PORT=3000
GRACE_DEFAULT_SECONDS=60
