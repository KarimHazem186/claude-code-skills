import { Router } from "express";
import { auth } from "../auth.js";
export const r = Router();
// merchant creates a shipment; tracking_no generated; zone required
r.post("/shipments", auth("merchant"), async (req, res) => res.status(201).json({}));
// merchant lists own shipments, filter by status, paginated (20 per page)
r.get("/shipments", auth("merchant"), async (req, res) => res.json([]));
// merchant cancels a shipment only while status is CREATED
r.delete("/shipments/:id", auth("merchant"), async (req, res) => res.status(204).end());
// dispatcher assigns a courier by zone (merchant admin acts as dispatcher in v1)
r.post("/shipments/:id/assign", auth("merchant"), async (req, res) => res.json({}));
