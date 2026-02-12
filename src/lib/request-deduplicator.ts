/**
 * Request deduplication utility
 * Prevents duplicate API calls when user clicks multiple times rapidly
 * Uses a cache with automatic expiration
 */

interface PendingRequest {
  promise: Promise<any>;
  timestamp: number;
}

class RequestDeduplicator {
  private cache: Map<string, PendingRequest> = new Map();
  private cacheTimeout: number;

  constructor(cacheTimeoutMs: number = 1000) {
    this.cacheTimeout = cacheTimeoutMs;
  }

  /**
   * Create a cache key from function name and arguments
   */
  private createKey(fnName: string, args: any[]): string {
    try {
      return `${fnName}::${JSON.stringify(args)}`;
    } catch {
      return `${fnName}::${String(args)}`;
    }
  }

  /**
   * Execute function with deduplication
   * If same request is in-flight, return cached promise
   */
  async execute<T>(
    fnName: string,
    fn: (...args: any[]) => Promise<T>,
    args: any[] = []
  ): Promise<T> {
    const key = this.createKey(fnName, args);
    const now = Date.now();

    // Check if request is already in-flight
    const cached = this.cache.get(key);
    if (cached && now - cached.timestamp < this.cacheTimeout) {
      return cached.promise;
    }

    // Create new request
    const promise = fn(...args);

    // Store in cache
    this.cache.set(key, {
      promise,
      timestamp: now,
    });

    // Auto-cleanup after timeout
    promise
      .finally(() => {
        setTimeout(() => {
          this.cache.delete(key);
        }, this.cacheTimeout);
      })
      .catch(() => {
        // Ignore errors during cleanup
      });

    return promise;
  }

  /**
   * Clear all cache entries
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get cache size
   */
  size(): number {
    return this.cache.size;
  }
}

// Export singleton instance
export const requestDeduplicator = new RequestDeduplicator(1000);

/**
 * Higher-order function to wrap API calls with deduplication
 */
export function withDeduplication<T extends (...args: any[]) => Promise<any>>(
  fn: T,
  timeoutMs: number = 1000
): T {
  const dedup = new RequestDeduplicator(timeoutMs);

  return (async (...args: any[]) => {
    return dedup.execute(fn.name || 'anonymous', fn, args);
  }) as T;
}

/**
 * React hook for deduplicating async operations
 */
export function useDedupAsync<T>(
  asyncFn: (...args: any[]) => Promise<T>,
  deps: any[] = []
) {
  const dedup = new RequestDeduplicator(1000);

  return async (...args: any[]): Promise<T> => {
    return dedup.execute(asyncFn.name || 'anonymous', asyncFn, args);
  };
}
