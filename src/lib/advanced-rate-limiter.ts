"use server"

import { PrismaClient } from '@prisma/client';
import { getRateLimitIdentifier } from './ip-extractor';

const prisma = new PrismaClient();

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  waitSeconds?: number;
}

/**
 * Advanced rate limiter with:
 * - Database persistence (survives server restarts)
 * - Sliding window algorithm (more accurate than fixed window)
 * - Tiered penalties for repeat violators
 * - Exponential backoff for abusers
 */
class AdvancedRateLimiter {
  private windowMs: number;
  private maxRequests: number;
  private windowName: string;

  constructor(windowMs: number, maxRequests: number, windowName: string) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.windowName = windowName;
  }

  /**
   * Check rate limit using sliding window algorithm
   */
  async check(identifier: string): Promise<RateLimitResult> {
    try {
      const now = Date.now();
      const windowStart = now - this.windowMs;

      // Get existing rate limit record
      let rateLimitRecord = await prisma.rateLimit.findUnique({
        where: { identifier },
      });

      // Parse timestamps array
      let requestTimestamps: number[] = [];
      if (rateLimitRecord) {
        try {
          requestTimestamps = JSON.parse(
            JSON.stringify(rateLimitRecord.requests)
          ) as number[];
        } catch {
          requestTimestamps = [];
        }
      }

      // Filter out old timestamps (outside sliding window)
      const recentRequests = requestTimestamps.filter(
        (timestamp) => timestamp > windowStart
      );

      // Check if limit exceeded
      if (recentRequests.length >= this.maxRequests) {
        // Get violation count for exponential backoff
        const violation = await prisma.rateLimitViolation.findUnique({
          where: { identifier },
        });

        const violationCount = violation?.violationCount || 1;
        const waitMultiplier = Math.pow(2, Math.min(violationCount - 1, 5)); // Cap at 32x
        const baseWait = this.windowMs / 1000;
        const waitSeconds = Math.ceil(baseWait * waitMultiplier);

        // Increment violation count
        await prisma.rateLimitViolation.upsert({
          where: { identifier },
          update: {
            violationCount: {
              increment: 1,
            },
            lastReset: new Date(),
          },
          create: {
            identifier,
            violationCount: 1,
          },
        });

        return {
          allowed: false,
          remaining: 0,
          resetTime: now + recentRequests[0] + this.windowMs - now,
          waitSeconds,
        };
      }

      // Add new request timestamp
      recentRequests.push(now);

      // Update or create rate limit record
      if (rateLimitRecord) {
        await prisma.rateLimit.update({
          where: { identifier },
          data: {
            requests: recentRequests,
            windowEnd: new Date(now + this.windowMs),
            updatedAt: new Date(),
          },
        });
      } else {
        await prisma.rateLimit.create({
          data: {
            identifier,
            requests: recentRequests,
            windowEnd: new Date(now + this.windowMs),
          },
        });
      }

      // Reset violation count if good behavior (more than 24h without violations)
      const violation = await prisma.rateLimitViolation.findUnique({
        where: { identifier },
      });

      if (violation) {
        const lastResetTime = violation.lastReset.getTime();
        const hoursSinceLastReset = (now - lastResetTime) / (1000 * 60 * 60);

        if (hoursSinceLastReset > 24 && recentRequests.length <= this.maxRequests / 2) {
          // User is behaving well, reset violations
          await prisma.rateLimitViolation.update({
            where: { identifier },
            data: {
              violationCount: 1,
              lastReset: new Date(),
            },
          });
        }
      }

      return {
        allowed: true,
        remaining: this.maxRequests - recentRequests.length,
        resetTime: now + this.windowMs,
      };
    } catch (error) {
      console.error(`[RateLimiter] Error in ${this.windowName}:`, error);
      // Fail open - allow request on error to prevent blocking
      return {
        allowed: true,
        remaining: this.maxRequests - 1,
        resetTime: Date.now() + this.windowMs,
      };
    }
  }
}

// Create instances for different endpoints
export const postRateLimiter = new AdvancedRateLimiter(
  10 * 60 * 1000, // 10 minutes
  5, // 5 posts per window
  'post'
);

export const commentRateLimiter = new AdvancedRateLimiter(
  5 * 60 * 1000, // 5 minutes
  10, // 10 comments per window
  'comment'
);

export const loveRateLimiter = new AdvancedRateLimiter(
  1000, // 1 second
  3, // 3 loves per second
  'love'
);

/**
 * Convenience function to check rate limit and throw error if exceeded
 */
export async function checkRateLimit(
  limiter: AdvancedRateLimiter,
  identifier: string
): Promise<RateLimitResult> {
  return await limiter.check(identifier);
}

/**
 * Cleanup old rate limit records (run periodically)
 */
export async function cleanupOldRateLimits(): Promise<void> {
  try {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    
    await Promise.all([
      prisma.rateLimit.deleteMany({
        where: {
          windowEnd: {
            lt: oneHourAgo,
          },
        },
      }),
      // Clean violations older than 7 days
      prisma.rateLimitViolation.deleteMany({
        where: {
          lastReset: {
            lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
          },
        },
      }),
    ]);
  } catch (error) {
    console.error('[RateLimiter] Cleanup failed:', error);
  }
}
