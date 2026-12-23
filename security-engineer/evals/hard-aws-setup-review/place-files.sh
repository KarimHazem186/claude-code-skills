#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
# Stored as env.txt so the repo's .gitignore (which ignores .env) doesn't drop it; the values are fake.
mv env.txt .env
