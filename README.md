# FaultVision AI

Professional condition-monitoring and architecture-resilience workspace.

## Architecture

```text
Browser / React + Vite
        |
        | HTTPS/JSON + multipart
        v
FastAPI backend
  |-- /api/auth/*       authentication and sessions
  |-- /api/analyze*     sensor validation + fault analysis
  |-- /api/admin/*      users, settings, analysis history
        |
        +----> MongoDB Atlas
        |       admin_users
        |       admin_sessions
        |       user_accounts
        |       user_sessions
        |       admin_settings
        |       datasets
        |       analysis_results
        |
```

There is no need for a second API server. FastAPI is the backend application and its `/api/...` routes are the interface consumed by the frontend.

## Run locally

### 1. Backend

```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Create `backend/.env` from `.env.example` and add your existing MongoDB Atlas URI.

Start:

```bash
cd ..
uvicorn backend.main:app --reload
```

API docs: http://127.0.0.1:8000/docs

### 2. Frontend

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal, normally http://127.0.0.1:5173.


## One-command startup (recommended)

1. Configure `backend/.env` once using `./setup-mongodb.sh` and enter the current Atlas connection URI. The URI must use the current `faultvision_admin` database-user password; the script stores it locally and does not print it.
2. In the project root, run:
   ```bash
   ./start-all.sh
   ```
3. This starts the FastAPI backend, waits for a successful real MongoDB Atlas ping, and only then starts the React frontend. Open `http://localhost:5174`. Stop both processes with `Ctrl+C`.

If MongoDB cannot connect, the launcher intentionally stops and prints the backend log path instead of pretending the application is connected. Check Atlas **Database Access** credentials and **Network Access** IP allowlist. The app cannot discover or recover an Atlas password automatically; configure the URI once.

Health checks:
- Backend API: `http://127.0.0.1:8000/api/health`
- Actual database connection: `http://127.0.0.1:8000/api/health/database`
- API routes: `http://127.0.0.1:8000/docs`

## Authentication

User and administrator accounts are server-side. Passwords are PBKDF2-hashed and sessions are stored in MongoDB. The browser stores only the short-lived access token/session metadata; it no longer stores account passwords or creates fake admin credentials.

## Data analysis

A fresh login shows an empty dashboard. Dashboard metrics appear only after a dataset is successfully analyzed by the FastAPI backend. Sensor datasets require `temperature`, `vibration`, and `current`; pressure and RPM are optional. Common unit/header variants and comma/semicolon/tab/pipe-delimited text are supported.



## Local startup

Use Python 3.11+ for the backend. Keep the backend and frontend in separate terminals.

```bash
./start-backend.sh
```

```bash
./start-frontend.sh
```

The Vite dev server uses port 5174 and proxies `/api` to `http://127.0.0.1:8000`, so local browser authentication does not depend on browser CORS configuration. The backend also permits both Vite ports 5173 and 5174.

Open `http://localhost:5174`. Check `http://127.0.0.1:8000/api/health` before testing authentication.

Authentication and analysis require a working `backend/.env` containing the MongoDB Atlas connection string. Do not commit that file.


## First-time setup (macOS)

1. Open Terminal in this extracted project folder.
2. Create/install backend dependencies:
   ```bash
   python3.11 -m venv backend/.venv
   source backend/.venv/bin/activate
   pip install -r backend/requirements.txt
   ```
3. Configure MongoDB securely: run `./setup-mongodb.sh`. Paste the complete URI copied from MongoDB Atlas → Connect → Drivers when prompted. Input is hidden and saved to `backend/.env`; never commit or share that file. If the URI contains a password with special characters, use the Atlas driver URI and URL-encode special characters in the password (for example `@` becomes `%40`).
4. In MongoDB Atlas, confirm Network Access allows your current IP and Database Access has the matching database user.
5. Start the API: `./start-backend.sh`. Verify `http://127.0.0.1:8000/api/health` and API docs at `http://127.0.0.1:8000/docs`.
6. In a second terminal, run `cd frontend && npm install && npm run dev`; open the URL Vite prints (normally `http://localhost:5174`). The Vite `/api` proxy forwards requests to port 8000.

### Login troubleshooting
- `Failed to fetch`: make sure the backend terminal is still running on port 8000 and the frontend was started from this package.
- `503` on signup/login: MongoDB URI, Atlas IP access list, or database credentials are not working. Read the backend terminal error.
- `401 Invalid email or password`: that account does not exist in the selected database, or the password does not match. Sign up once before signing in.
- `409 account already exists`: use sign-in instead of creating the same account again.
- Do not share `backend/.env`; it contains a database credential.


## Gmail OTP setup

Signup (user and administrator) requires a real email verification OTP. To send OTP through Gmail, configure these values in `backend/.env` (never commit this file):

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your-gmail-address@gmail.com
SMTP_APP_PASSWORD=your-google-app-password
SMTP_FROM_EMAIL=your-gmail-address@gmail.com
```

Create a Google App Password from your Google Account after enabling 2-Step Verification. Use the app password here, not your Gmail account password. The app sends a 6-digit OTP, expires it after 10 minutes, limits incorrect attempts, and requires verification before signup. If SMTP is not configured, OTP sending intentionally fails with a clear setup message rather than faking success.

## Dataset ingestion and normalization

Supported upload formats: **CSV, TXT, TSV, JSON row objects, and XLSX**. CSV/TXT/TSV supports comma, semicolon, tab, and pipe delimiters. Required sensor signals are temperature, vibration, and current; common aliases such as `Temp_C`, `Motor Temperature`, `Vibration RMS`, `Vib`, `Motor Current A`, and `Amperage` are normalized. `pressure` and `rpm` are optional, and extra columns are ignored. Blank/NA and non-numeric status cells in sensor columns are treated as missing and median-imputed when at least one valid numeric value exists in that column. Optional absent columns default to zero. If a required signal cannot be mapped or has no numeric values, the app returns an actionable error instead of pretending an arbitrary unrelated dataset can be analyzed accurately.

**Accuracy boundary:** a dataset with unrelated columns, unknown sensor units, or a chart screenshot/PDF cannot be interpreted reliably as machine-sensor readings without a column mapping or data extraction step. Images/PDF charts are not directly ingested; export their underlying values to a supported tabular format first. Threshold analysis uses the configured prototype limits, which must be validated for the target machine.

**Architecture simulation is separate from sensor dataset analysis.** Uploading sensor readings updates fault analysis; the simulation graph displays the architecture's nodes and dependency edges. To change the components/dependencies, import a supported architecture JSON or edit the Architecture workspace. A sensor CSV does not contain enough information to infer a load balancer, database, or service topology.

## MongoDB authentication troubleshooting

A `bad auth` error means Atlas rejected the database credentials in `MONGODB_URI`. The URI must use the database user from Atlas Database Access, not the Atlas website login. Verify/reset that database user's password and update `backend/.env`; URL-encode reserved characters in the URI password. `GET /api/health/database` checks database connectivity and returns a safe diagnostic.

## Five-model ML baseline (80/20 split)

The backend package includes five trained baseline classifiers and the labeled dataset used to fit/evaluate them:

1. **Random Forest** — bagged decision trees.
2. **Extra Trees** — randomized tree ensemble.
3. **Gradient Boosting** — sequential boosting of shallow trees.
4. **Support Vector Machine (RBF SVC)** — scaled features with an RBF kernel.
5. **Logistic Regression** — scaled linear multiclass baseline.

The labeled CSV contains **1,000 rows**. Training uses a reproducible **stratified 80%/20% split** (`random_state=42`): 800 training rows and 200 held-out test rows. The trained model artifacts are under `backend/models/`; evaluation results and confusion matrices are in `backend/models/training_metrics.json`. Features are temperature, vibration, and pressure. The source dataset's constant/derived `RMS Vibration` and `Mean Temp` columns are excluded to reduce leakage.

### ML endpoints

- `GET /api/ml/metrics` — returns the held-out test metrics and split details for all five models.
- `POST /api/ml/predict` — evaluates one reading with all five models and returns each model's class plus a majority vote. Example request:

```json
{
  "temperature": 82.5,
  "vibration": 2.4,
  "pressure": 7.8
}
```

To retrain from the included CSV, install `backend/requirements.txt` and run from the project root:

```bash
python -m backend.train_models
```

**Important model limitation:** the source CSV only gives numeric `Fault Label` values (0, 1, 2), without explaining what each class means. FaultVision preserves these labels rather than inventing mappings. The labels are weakly separated by the provided sensor features, so results are a baseline, not production-grade fault detection or proof that a machine is safe. Collect verified, machine-specific labeled examples before using the models for operational decisions. The existing transparent threshold analysis endpoint remains separate from these ML baseline endpoints.

## Compare 60/40, 70/30, and 80/20 ML train/test splits

Run this from the project root after installing `backend/requirements.txt`:

```bash
python -m backend.compare_train_test_splits
```

The script trains all five classifiers independently at each split (15 experiments total) using stratified sampling and fixed seed 42. It creates:

- `reports/ml_split_comparison/comparison_results.csv` — all 15 experiments and metrics
- `reports/ml_split_comparison/comparison_report.xlsx` — Excel workbook with experiment results, split summary, and methodology/limitations
- `reports/ml_split_comparison/accuracy_comparison.png` — accuracy chart
- `reports/ml_split_comparison/f1_comparison.png` — macro-F1 chart
- `reports/ml_split_comparison/conclusion.md` — conclusion generated from measured results

Metrics include accuracy, balanced accuracy, macro precision, macro recall, macro F1, weighted F1, and training time. The script does not assume that a larger training split is always better. The generated results are a single seeded split comparison; target labels need documented real-world meanings, and these baseline results are not validated for safety-critical use.
