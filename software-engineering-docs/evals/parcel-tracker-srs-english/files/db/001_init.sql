CREATE TABLE merchants (id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE couriers (id SERIAL PRIMARY KEY, name TEXT NOT NULL, phone TEXT UNIQUE NOT NULL, zone TEXT NOT NULL, active BOOLEAN DEFAULT true);
CREATE TABLE shipments (
  id SERIAL PRIMARY KEY, tracking_no TEXT UNIQUE NOT NULL, merchant_id INT NOT NULL REFERENCES merchants(id),
  courier_id INT REFERENCES couriers(id), recipient_name TEXT NOT NULL, recipient_phone TEXT NOT NULL, address TEXT NOT NULL,
  zone TEXT NOT NULL, cod_amount_cents INT DEFAULT 0, status TEXT NOT NULL DEFAULT 'CREATED', created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE status_events (id SERIAL PRIMARY KEY, shipment_id INT NOT NULL REFERENCES shipments(id), status TEXT NOT NULL, note TEXT, by_courier INT REFERENCES couriers(id), at TIMESTAMPTZ DEFAULT now());
-- status flow: CREATED -> ASSIGNED -> PICKED_UP -> OUT_FOR_DELIVERY -> DELIVERED | FAILED_ATTEMPT -> RETURNED
