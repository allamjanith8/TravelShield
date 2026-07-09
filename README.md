# TravelShield AI - Full Stack Application

Production-ready full-stack web application built from the [Figma mobile design](https://www.figma.com/design/YXUeFW76TOeo36gS9yyEQ0/Untitled--Copy-?node-id=6-3).

## Architecture

```
travelshield/
├── frontend/          React + TypeScript + Tailwind + Vite + Zustand
├── backend/           Node.js + Express + Prisma + PostgreSQL
├── docker-compose.yml Full stack orchestration
└── docs/              API, database, deployment guides
```

## Figma Screens Implemented (21 screens)

| Screen | Route |
|--------|-------|
| Splash | `/` |
| Onboarding (3 slides) | `/onboarding` |
| Login | `/login` |
| Register | `/register` |
| Forgot / Reset Password | `/forgot-password`, `/reset-password` |
| Dashboard (Home) | `/dashboard` |
| Live Map | `/map` |
| Emergency SOS | `/sos` |
| Smart Alerts | `/alerts` |
| Tourist Profile | `/profile` |
| Safety Score | `/safety-score` |
| Travel AI Chat | `/travel-ai` |
| Digital Tourist ID | `/digital-id` |
| Travel History | `/travel-history` |
| Emergency Contacts | `/emergency-contacts` |
| Settings | `/settings` |
| Admin Dashboard | `/admin` |

## Design System (from Figma)

- **Background:** `#050b1f` (navy)
- **Cards:** `#0a1330` with glass blur
- **Accent:** `#00e5ff` / `#00b8d4` (cyan)
- **Success:** `#4ade80` | **SOS:** `#ef4444`
- **Fonts:** Orbitron (brand), Space Grotesk (headings), Inter (body)

## Quick Start

### Prerequisites
- Node.js 20+
- PostgreSQL 16+ (or Docker)

### 1. Database

```bash
cd travelshield/backend
cp .env.example .env
# Edit DATABASE_URL in .env

npm install
npx prisma generate
npx prisma db push
npm run db:seed
```

### 2. Backend

```bash
npm run dev
# API: http://localhost:5000
```

### 3. Frontend

```bash
cd ../frontend
npm install
npm run dev
# App: http://localhost:5173
```

### Docker (all services)

```bash
cd travelshield
docker compose up --build
# Frontend: http://localhost
# API: http://localhost:5000
```

## Demo Accounts

| Role | Email | Password |
|------|-------|----------|
| User | alex@travelshield.ai | User@123456 |
| Admin | admin@travelshield.ai | Admin@123456 |

## Features

- JWT authentication with refresh tokens
- Role-based access control (USER / ADMIN)
- Email verification & password reset flows
- Real-time safety dashboard with AI score
- Interactive map with safe zones & POIs
- Hold-to-activate SOS emergency system
- Smart alerts with filtering & pagination
- Travel AI chat assistant
- Digital tourist passport with blockchain hash
- Travel history timeline
- Emergency contacts management
- Admin analytics & user management
- Rate limiting, CORS, Helmet, XSS sanitization

## Documentation

- [API Reference](./docs/API.md)
- [Database Schema](./docs/DATABASE.md)
- [Deployment Guide](./docs/DEPLOYMENT.md)

## Tech Stack

**Frontend:** React 18, TypeScript, Tailwind CSS, React Router 7, Zustand, Axios, Lucide Icons, Vite

**Backend:** Node.js, Express, Prisma ORM, PostgreSQL, JWT, bcrypt, Winston, express-validator

**DevOps:** Docker, Docker Compose, Vercel (frontend), Railway/Render (backend)

## Testing & CI/CD Reports

TravelShield features a comprehensive test suite covering four testing modalities. Reports are generated in Excel and HTML formats, uploaded as build artifacts, and published to GitHub Pages.

### 1. Test Suite Modalities
- **Appium Mobile E2E Tests:** Validates 310 E2E cases (Splash, Onboarding, Authentication, Dashboard, Interactive Map, SOS holding countdown, Travel AI chat, digital ID verification, settings, theme switching, and network resilience). Saves Excel reports, HTML dashboards, logs, and screenshots.
- **Selenium Web E2E Tests:** Performs 300+ test cases verifying responsiveness, viewport boundaries, login validation, SQL injection/XSS sanitization, and server error handling.
- **DAST Security Scan:** Runs automated vulnerability checks (RBAC validation, IDOR resistance, rate-limiting, and input sanitization audits) yielding detailed JSON and Excel sheets.
- **Performance Load Tests:** Simulates concurrent users accessing backend services to capture average, median, p95, and p99 response times.

### 2. Reports Folder Structure (Local Output)
When tests run, results are collected under the project root:
```
Test Results/
├── Excel/
│   └── Automation_Test_Report.xlsx      # Detailed Appium test spreadsheet
├── HTML/
│   └── execution-report.html            # Interactive E2E web dashboard
├── Screenshots/
│   └── TS-MOB-XXX_failure.png           # Automated screenshots on error
├── Logs/
│   └── execution-log.txt                # Full text console log of the test run
└── Summary/
    └── summary.md                       # Markdown summary for GHA display
```

### 3. Setup & Execution Instructions

#### Running Appium Tests Locally
1. Ensure Appium is installed:
   ```bash
   npm install -g appium
   appium driver install uiautomator2
   ```
2. Navigate to the Appium folder and install dependencies:
   ```bash
   cd frontend/appium-tests
   npm install
   ```
3. Run the test runner (runs in simulation mode if no active emulator is detected, or runs E2E if Emulator + Appium are up):
   ```bash
   npm test
   ```

#### Running Selenium Tests Locally
1. Ensure Chrome or Edge is installed.
2. Install dependencies:
   ```bash
   cd frontend/selenium-tests
   npm install
   ```
3. Run tests:
   ```bash
   npm test
   ```

#### Running DAST & Load Tests Locally
1. Ensure the backend server is running (`npm run dev` inside `backend`).
2. Run DAST:
   ```bash
   cd backend
   node automated_test/dast-runner.js
   ```
3. Run Load tests:
   ```bash
   cd backend
   node automated_test/load-test-runner.js
   ```

### 4. GitHub Actions CI/CD Pipeline
Every push to `main` executes `.github/workflows/testing-and-reports.yml` consisting of:
- **`appium-testing`**: Runs E2E tests, builds HTML/Excel/Logs/Summary reports, uploads artifacts, and publishes the HTML pages.
- **`selenium-testing`**: Executes web tests and uploads `Selenium-Test-Report` artifact.
- **`dast-security-scan`**: Injects SQLite seed data, starts the Node server, scans endpoints, and uploads reports.
- **`performance-load-testing`**: Checks concurrent load response, generating benchmark statistics.

### 5. GitHub Pages Deployment
HTML reports are automatically restructured and published to the `gh-pages` branch.
- **Live HTML Dashboard URL:** `https://<github-username>.github.io/<repository-name>/reports/latest/execution-report.html`
- **History Logs URL:** `https://<github-username>.github.io/<repository-name>/reports/history/build-<build-number>/`

## License

MIT

