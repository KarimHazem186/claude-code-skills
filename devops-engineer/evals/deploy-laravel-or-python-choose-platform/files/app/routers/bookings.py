from datetime import datetime
from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import text
from app.db import SessionLocal

router = APIRouter()


class BookingIn(BaseModel):
    patient_name: str
    phone: str
    starts_at: datetime


@router.get("")
def list_bookings(limit: int = 50, offset: int = 0):
    with SessionLocal() as s:
        rows = s.execute(text("select id, patient_name, starts_at from bookings order by starts_at desc limit :l offset :o"), {"l": min(limit, 100), "o": offset})
        return [dict(r._mapping) for r in rows]


@router.post("")
def create_booking(b: BookingIn):
    with SessionLocal() as s:
        s.execute(text("insert into bookings (patient_name, phone, starts_at) values (:n, :p, :t)"), {"n": b.patient_name, "p": b.phone, "t": b.starts_at})
        s.commit()
    return {"ok": True}
