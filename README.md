# Anandham – Night Food Monitor

A hostel food management and responsibility scheduling web application for students at Anandham Foundation Hostel.

## Technology Stack

- **Frontend:** React 19, Vite 8, JavaScript (ES6+), CSS (Claymorphism & Sculpted Porcelain UI, Light/Dark themes), React Router 7
- **Backend:** Java 21, Spring Boot 4.2, Maven, Spring Web, Spring Data JPA, Spring Security (Stateless JWT), Flyway (`V1`–`V8`), Springdoc OpenAPI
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

- **Phase 1–4 (Complete):** Environment setup, architecture/schema/API/design docs, frontend UI, PostgreSQL Flyway migrations (`V1`–`V8`), JWT auth, rotation/fairness/notification/food/dashboard/history services, REST controllers, and integration tests.
- **Cooking & Cleaning Rotations:** Admin manual & multi-day cooking scheduling (`1–3` cooks per day, round-robin auto-continuation), cleaning schedule preview/auto-generation/removal, and cycle tracking.
- **Daily Food Logging:** Mandatory daily food details for assigned cooks before duty completion, with cook-only/admin edit enforcement.
- **Auth, Profiles & Sign-Up Requests:** Public sign-up request flow on the login page for admin review, persistent user profile photos, and credential/password management.
- **UI/UX & Performance:** Claymorphism design system, Sculpted Porcelain login page, persistent Light/Dark mode toggle, route-level code splitting, mobile touch-target polish, and batched dashboard/food/notification queries.

## Running Locally

### 1. Backend (`backend/`)
1. Copy `backend/.env.example` to `backend/.env` and configure:
   - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` (Local PostgreSQL or Supabase PostgreSQL)
   - For **Supabase PostgreSQL**, copy the **Session pooler** URI (port `5432`, IPv4-compatible) from *Connect -> Session pooler* in Supabase and format as:
     `jdbc:postgresql://aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require`
     with `DB_USERNAME=postgres.<project-ref>` (avoid Transaction pooler `:6543` because Flyway uses advisory locks). Flyway will automatically create all tables (`V1`–`V8`) on startup.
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
