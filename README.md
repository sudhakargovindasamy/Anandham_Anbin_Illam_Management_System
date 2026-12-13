# Anbin Illam (Anandham Hostel Community Platform)

An expandable hostel home and community management web platform for students at **Anandham Foundation Hostel**. Initially launched with Night Food, Cooking, and Cleaning duty scheduling, the platform is designed as an unlimited hub to support additional hostel modules and student workflows over time.

## Technology Stack

- **Frontend:** React 19, Vite 8, JavaScript (ES6+), CSS (Claymorphism & Sculpted Porcelain UI, Light/Dark themes), React Router 7, `tesseract.js` (bilingual OCR), `qrcode` (PWA sharing)
- **Backend:** Java 21, Spring Boot 4.2, Maven, Spring Web, Spring Data JPA, Spring Security (Stateless JWT), Flyway (`V1`–`V9`), Springdoc OpenAPI
- **Database:** PostgreSQL (Supabase-ready HikariCP config; H2 for tests)

## Project Structure

```text
Anandham-Night-Food-Monitor/
│
├── frontend/                  # Independent React + Vite application
├── backend/                   # Independent Spring Boot + Maven application
├── documentation/             # Architecture, database, design system, and API docs
├── README.md
└── .gitignore
```

## Current Features & Status

- **Phase 1–4 (Complete):** Environment setup, architecture/schema/API/design docs, frontend UI, PostgreSQL Flyway migrations (`V1`–`V9`), JWT auth, rotation/fairness/notification/food/dashboard/history/billing services, REST controllers, and integration tests.
- **Cooking & Cleaning Rotations:** Admin manual & multi-day cooking scheduling (`1–3` cooks per day, round-robin auto-continuation), cleaning schedule preview/auto-generation/removal, and cycle tracking.
- **Billing & Bilingual OCR Expense Analytics (`/billing`):** Receipt capture/upload with in-browser `tesseract.js` (`eng+tam` Tamil & English OCR + contrast preprocessing), Admin verification queue, Category Donut & Daily Spending Bar Charts, CSV export, and printable monthly reports.
- **Notifications & App Sharing:** Automated same-day cooking/cleaning in-app reminders (`8:00 AM` cron + on-demand), frosted `NotificationDrawer`, free 1-click Admin WhatsApp links, and Admin-only **Share App QR** (`AppQrModal` + installable PWA `manifest.webmanifest`).
- **Auth, Profiles & Sign-Up Requests:** Public sign-up request flow on the Anbin Illam login page, interactive manual photo cropper (`256×256`), centered Account Settings & Admin Management modals.
- **UI/UX & Performance:** Claymorphism design system, Sculpted Porcelain login page with Anbin Illam splash-to-corner animation, Light/Dark mode toggle, Instagram-style floating mobile dock, and batched dashboard/food/notification queries.

## Running Locally

### 1. Backend (`backend/`)
1. Copy `backend/.env.example` to `backend/.env` and configure:
   - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` (Local PostgreSQL or Supabase PostgreSQL)
   - For **Supabase PostgreSQL**, copy the **Session pooler** URI (port `5432`, IPv4-compatible) from *Connect -> Session pooler* in Supabase and format as:
     `jdbc:postgresql://aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require`
     with `DB_USERNAME=postgres.<project-ref>` (avoid Transaction pooler `:6543` because Flyway uses advisory locks). Flyway will automatically create all tables (`V1`–`V9`) on startup.
   - `JWT_SECRET` (at least 32 characters)
   - `APP_ADMIN_USERNAME` and `APP_ADMIN_PASSWORD` (used to bootstrap the initial `ADMIN` account if none exists)
   - `CORS_ALLOWED_ORIGINS` (default `http://localhost:5173`)
   - `SMS_PROVIDER` (`NONE` in dev or `HTTP_GATEWAY` with `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_ID`)
2. Run tests:
   ```bash
   cd backend
   mvn test
   ```
3. Start the API server (default `http://localhost:8080`, Swagger UI at `/swagger-ui.html`):
   ```bash
   cd backend
   mvn spring-boot:run
   ```

### 2. Frontend (`frontend/`)
1. Copy `frontend/.env.example` to `frontend/.env` (`VITE_API_BASE_URL=http://localhost:8080`).
2. Install dependencies, lint, and run the dev server (default `http://localhost:5173`):
   ```bash
   cd frontend
   npm install
   npm run lint
   npm run dev
   ```

## Production Deployment

- **Backend (Render via Docker):**
  - Root Directory: `backend`
  - Language / Runtime: **Docker** (uses `backend/Dockerfile`, Java 21 + Maven multi-stage build)
  - Health Check Path: `/actuator/health`
  - Keep-Warm Workflow: `.github/workflows/keep-render-warm.yml` pings `RENDER_HEALTH_URL` every 10 minutes to prevent cold starts.
- **Frontend (Firebase Hosting):**
  - Build command: `cd frontend && npm ci && npm run build`
  - Public directory: `frontend/dist` (SPA rewrite `** -> /index.html`, with `manifest.webmanifest` & `sw.js` for PWA installability)
