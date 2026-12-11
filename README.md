# FootPredict AI — International Football Analytics & Prediction Platform

A full-stack football data science platform built on the [International Football Results dataset (1872–2026) by Mart Jürisoo](https://www.kaggle.com/datasets/martj42/international-football-results-from-1872-to-2017).

Explore 45,000+ real international matches, analyse national teams, run statistical studies, train four machine-learning models with a strictly chronological (leakage-free) methodology, and generate single-match outcome predictions.

## What's inside

| Page | Purpose |
| --- | --- |
| **Overview** | KPIs (matches, teams, tournaments, goals, outcome splits) and 6 interactive charts, with year/team/tournament/country filters |
| **Match Explorer** | Searchable, sortable, paginated match database with CSV export |
| **Team Analytics** | Full historical profile for any national team + two-team comparison with head-to-head |
| **Statistical Analysis** | Descriptive statistics, goals/margin distributions, home-advantage by decade, neutral vs non-neutral venues, automatic interpretations |
| **ML Lab** | Train Logistic Regression, Decision Tree, Random Forest and Gradient Boosting; tune hyperparameters; compare accuracy/precision/recall/F1, confusion matrix, classification report, feature importance |
| **Match Prediction** | Predict H/D/A probabilities for any fixture; form and head-to-head computed only from matches before the fixture date |
| **Data Management** | CSV upload, column/type validation, missing-value and duplicate detection, anomaly detection, quality report, cleaned-CSV download |

## Data science methodology (no leakage)

- Features are engineered **chronologically**: each match's feature row uses only matches played **strictly earlier** (last-5 form, averages, all-time win rate per team, venue and tournament category). The match's own score never enters its features.
- **Chronological train/test split**: models train on older matches and are evaluated on the most recent 10–40%. No random shuffling.
- **TimeSeriesSplit**-style expanding-window cross-validation is reported alongside the hold-out metrics.
- Extreme historical scorelines (e.g. 31-0) are **kept and documented**, never silently deleted.
- Nothing on the platform is fabricated: if no dataset is uploaded the app shows an onboarding screen; if no model is trained there is no prediction.

## Architecture

```
├── src/                    # React + TypeScript + Tailwind + Recharts frontend
│   ├── lib/                # CSV parsing, cleaning, feature engineering, ML engine, Supabase persistence
│   ├── pages/              # One page per navigation entry
│   └── components/         # Shared UI + onboarding
├── backend/                # FastAPI + pandas + scikit-learn backend (optional, local Python)
│   ├── main.py             # API endpoints
│   ├── preprocessing.py    # Cleaning pipeline
│   ├── features.py         # Leakage-free feature engineering
│   ├── train.py            # Pipelines + RandomizedSearchCV + TimeSeriesSplit
│   ├── evaluation.py       # Metrics
│   └── predict.py          # Single-match prediction
├── requirements.txt        # Python dependencies
└── supabase/               # Database schema (datasets, matches, trained_models)
```

The hosted app runs the frontend with the full ML engine in the browser (all four algorithms implemented and trained on the real uploaded dataset) and persists datasets plus trained-model evaluations in Supabase, so no Python server is needed in the preview. The `backend/` folder contains the equivalent production Python service for local use.

## Run the frontend

```bash
npm install
npm run dev
```

Open the preview, go to **Data Management**, and upload `results.csv`.

## Run the Python backend (optional, local)

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r ../requirements.txt
uvicorn main:app --reload --port 8000
```

### API endpoints

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | Service + dataset status |
| POST | `/api/data/upload` | Upload and validate `results.csv` |
| GET | `/api/data/statistics` | Global dataset statistics |
| GET | `/api/matches` | Filter, paginate matches (`team`, `tournament`, `date_from`, `date_to`, `result`, `limit`, `offset`) |
| GET | `/api/teams` | All national teams |
| GET | `/api/teams/{team}/statistics` | One team's historical record |
| POST | `/api/models/train` | Train an algorithm (`algorithm`, `test_fraction`, `hyperparams`), saved with joblib |
| GET | `/api/models/evaluation` | Metrics of all persisted models |
| POST | `/api/predict` | H/D/A probabilities for a fixture |

- http://127.0.0.1:8000/docs?utm_source=chatgpt.com#/default/upload_data_api_data_upload_post

## Get the dataset

1. Download the dataset from Kaggle: https://www.kaggle.com/datasets/martj42/international-football-results-from-1872-to-2017
2. Unzip and locate `results.csv` (optionally `goalscorers.csv`, `shootouts.csv`, `former_names.csv`).
3. Upload `results.csv` on the **Data Management** page (drag & drop or file picker). Optional files can also be uploaded for validation and quality reports.

## Train the ML models

1. Open **ML Lab**.
2. Pick an algorithm and adjust its hyperparameters (or accept defaults).
3. Press **Train model** — the model fits on the chronological training slice, evaluates on the most recent slice, runs expanding-window CV, and is saved to the database.
4. Repeat for all four algorithms to fill the comparison chart and table.

## Launch the application

- Hosted: the Vite dev server runs automatically; everything works end-to-end in the preview.
- Local: `npm run dev` (frontend) and optionally `uvicorn main:app --reload` in `backend/` (Python API on port 8000 ).


