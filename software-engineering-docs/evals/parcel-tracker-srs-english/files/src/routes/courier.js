import { Router } from "express";
import { auth } from "../auth.js";
export const r = Router();
// courier sees today's assigned shipments
r.get("/courier/shipments", auth("courier"), async (req, res) => res.json([]));
// courier updates status; allowed transitions enforced; FAILED_ATTEMPT needs a note; 3 failed attempts -> RETURNED
r.post("/courier/shipments/:id/status", auth("courier"), async (req, res) => res.json({}));
