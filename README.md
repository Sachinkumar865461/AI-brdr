# AI-brdr

Personal AI assistant for Windows and Web. Local-first, privacy-focused, and built for long-term use. The official and only assistant name is **AI brdr** (also for voice/TTS), created by Sachin Kumar Ratour ji.

## Technology Stack

- **Monorepo:** npm Workspaces
- **Web:** React + TypeScript + Vite + Tailwind CSS
- **Desktop:** Electron + TypeScript
- **Backend:** Node.js + TypeScript + Express
- **Database:** SQLite (`better-sqlite3`)
- **Validation:** Zod
- **Testing:** Vitest
- **Code quality:** ESLint, Prettier, strict TypeScript

## Repository Layout

```text
apps/
  web/        Browser application
  desktop/    Windows Electron application
  server/     Express API and SQLite database
packages/
  shared/     Shared types and Zod schemas
  ui/         Shared Tailwind design system
docs/         Architecture, setup, security, and API documentation
tests/        End-to-end tests
```

## Prerequisites

- Node.js 20 or newer (Node 26 verified on this machine)
- npm (bundled with Node.js)
- Git
- Microsoft Visual Studio C++ Build Tools (required to build `better-sqlite3` on Windows)

## Current Status

Local backend (Node.js + Express + SQLite), shared API contracts, and the React/TypeScript dashboard are running with real health/readiness telemetry, an Asia/Kolkata session-start greeting, and fixed identity responses. AI conversation, voice, memory, and Windows automation are not yet implemented.

## Guiding Principles

- Private by default: user data stays in a local SQLite database.
- No telemetry or analytics without explicit opt-in.
- Secrets are never stored in plain text or committed to Git.
- Strict separation between the Electron UI and operating system access.

## Planned Capabilities

Hindi / English / Hinglish conversation, natural female voice, AI coding assistance, short- and long-term memory, plans and project progress tracking, internet search, Windows automation, file and document management, and personalized AI behavior. Cloud AI first, with local AI via Ollama later.
