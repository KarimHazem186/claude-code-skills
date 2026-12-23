from flask import Flask, request, jsonify
import sqlite3, datetime

app = Flask(__name__)

def db():
    return sqlite3.connect("queue.db")

@app.post("/queue")            # reception adds a patient (name, phone, visit_type: new|follow_up)
def add():
    d = request.json
    if not d.get("name") or d.get("visit_type") not in ("new", "follow_up"):
        return jsonify(error="INVALID"), 400
    return jsonify(number=next_number()), 201

@app.post("/queue/next")       # doctor calls the next patient; follow_up patients wait max 3 places
def call_next():
    return jsonify(called=None)

@app.get("/screen")            # TV screen: current number and next three
def screen():
    return jsonify(current=None, upcoming=[])

def next_number():
    today = datetime.date.today().isoformat()
    row = db().execute("select max(number) from visits where day = ?", (today,)).fetchone()
    return 1 if row[0] is None else row[0] + 1
