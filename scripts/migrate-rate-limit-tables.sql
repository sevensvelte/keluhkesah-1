-- Migration: Add Rate Limit and Violation tracking tables
-- Created for advanced rate limiting with database persistence

-- Create RateLimit table for sliding window algorithm
CREATE TABLE IF NOT EXISTS "RateLimit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "identifier" TEXT NOT NULL UNIQUE,
    "requests" JSONB NOT NULL,
    "windowEnd" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for fast lookups
CREATE INDEX IF NOT EXISTS "RateLimit_identifier_idx" ON "RateLimit"("identifier");
CREATE INDEX IF NOT EXISTS "RateLimit_windowEnd_idx" ON "RateLimit"("windowEnd");

-- Create RateLimitViolation table for tracking repeat offenders
CREATE TABLE IF NOT EXISTS "RateLimitViolation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "identifier" TEXT NOT NULL UNIQUE,
    "violationCount" INTEGER NOT NULL DEFAULT 1,
    "lastReset" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for violation tracking
CREATE INDEX IF NOT EXISTS "RateLimitViolation_identifier_idx" ON "RateLimitViolation"("identifier");

-- Add composite index on Post table for duplicate detection optimization
CREATE INDEX IF NOT EXISTS "Post_message_from_timestamp_idx" ON "Post"("message", "from", "timestamp" DESC);

-- Add composite index on Comment table for duplicate detection and pagination
CREATE INDEX IF NOT EXISTS "Comment_postId_timestamp_idx" ON "Comment"("postId", "timestamp" DESC);

-- Add indexes for pagination and sorting
CREATE INDEX IF NOT EXISTS "Post_timestamp_idx" ON "Post"("timestamp" DESC);
