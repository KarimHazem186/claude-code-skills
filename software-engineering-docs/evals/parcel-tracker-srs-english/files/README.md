# Parcel Tracker API

REST API for a small courier company. Merchants create shipments, couriers update status from the road,
recipients track a parcel by its tracking number without logging in. PostgreSQL, JWT for merchants and couriers.
Rate limit: 60 requests/minute per IP on the public tracking endpoint.
