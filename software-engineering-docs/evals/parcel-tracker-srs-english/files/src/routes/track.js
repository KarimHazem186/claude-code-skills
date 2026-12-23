import { Router } from "express";
import rateLimit from "express-rate-limit";
export const r = Router();
// public: recipient tracks by tracking number; returns status history without phone or address
r.get("/track/:trackingNo", rateLimit({ windowMs: 60_000, max: 60 }), async (req, res) => res.json({}));
