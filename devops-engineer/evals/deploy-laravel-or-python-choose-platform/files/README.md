# bookings-api

FastAPI + PostgreSQL + Alembic. About 300 users today (a clinic booking app); the frontend is a separate static site.

Local run:

    python -m venv .venv && .venv/bin/pip install -r requirements.txt
    alembic upgrade head
    uvicorn app.main:app --reload
