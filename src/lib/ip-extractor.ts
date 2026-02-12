import { headers } from 'next/headers';

/**
 * Extract real client IP from request headers
 * Handles multiple proxy layers (Cloudflare, Vercel, nginx, etc.)
 */
export function getClientIp(): string {
  try {
    const headersList = headers();
    
    // Try Cloudflare header first
    const cfConnectingIp = headersList.get('cf-connecting-ip');
    if (cfConnectingIp) return cfConnectingIp;
    
    // Try X-Forwarded-For (supports multiple IPs, take first)
    const xForwardedFor = headersList.get('x-forwarded-for');
    if (xForwardedFor) {
      return xForwardedFor.split(',')[0].trim();
    }
    
    // Try X-Real-IP
    const xRealIp = headersList.get('x-real-ip');
    if (xRealIp) return xRealIp;
    
    // Try Vercel header
    const xVercelForwardedFor = headersList.get('x-vercel-forwarded-for');
    if (xVercelForwardedFor) return xVercelForwardedFor;
    
    // Fallback: use a hash of available data
    return 'unknown-ip';
  } catch (error) {
    return 'unknown-ip';
  }
}

/**
 * Get User-Agent from request
 */
export function getUserAgent(): string {
  try {
    const headersList = headers();
    return headersList.get('user-agent') || 'unknown-agent';
  } catch (error) {
    return 'unknown-agent';
  }
}

/**
 * Create a unique identifier combining IP + User-Agent hash
 * More resistant to IP rotation attacks than IP alone
 */
export function getRateLimitIdentifier(): string {
  const ip = getClientIp();
  const userAgent = getUserAgent();
  
  // Simple hash of IP + UA combination
  const combined = `${ip}::${userAgent}`;
  
  // Simple string hash (non-cryptographic, fast)
  let hash = 0;
  for (let i = 0; i < combined.length; i++) {
    const char = combined.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  
  return `${ip}_${Math.abs(hash).toString(36)}`;
}

/**
 * Create identifier for IP-only tracking (for statistics)
 */
export function getIpOnlyIdentifier(): string {
  return getClientIp();
}
