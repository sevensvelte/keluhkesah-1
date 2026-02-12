#!/bin/bash

echo "[v0] Generating Prisma client..."
npx prisma generate

echo "[v0] Pushing schema to database..."
npx prisma db push --skip-generate

echo "[v0] Database setup complete!"
