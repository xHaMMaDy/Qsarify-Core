// Security utilities for enhanced protection
import { NextRequest, NextResponse } from 'next/server'
import { createRateLimiter } from './validation'

// Rate limiters for different endpoints
const profileUpdateLimiter = createRateLimiter(5, 60000) // 5 requests per minute
const passwordChangeLimiter = createRateLimiter(3, 300000) // 3 requests per 5 minutes
const generalApiLimiter = createRateLimiter(100, 60000) // 100 requests per minute

// Security headers
export function addSecurityHeaders(response: NextResponse): NextResponse {
  // Prevent XSS attacks
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('X-XSS-Protection', '1; mode=block')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  
  // Content Security Policy
  const isDev = process.env.NODE_ENV !== 'production'
  const csp = isDev
    ? "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data: http: https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' http: https: ws: wss: data: blob:; frame-ancestors 'none'; base-uri 'self';"
    : "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'self';"

  response.headers.set('Content-Security-Policy', csp)
  
  return response
}

// Rate limiting middleware
export function checkRateLimit(request: NextRequest, endpoint: string): boolean {
  const clientIP = request.headers.get('x-forwarded-for') || 'unknown'
  const identifier = `${clientIP}-${endpoint}`
  
  switch (endpoint) {
    case 'profile-update':
      return profileUpdateLimiter(identifier)
    case 'password-change':
      return passwordChangeLimiter(identifier)
    default:
      return generalApiLimiter(identifier)
  }
}

// Input validation for common attacks
export function detectSuspiciousInput(input: string): boolean {
  const suspiciousPatterns = [
    /<script[^>]*>.*?<\/script>/gi, // Script tags
    /javascript:/gi, // JavaScript protocol
    /on\w+\s*=/gi, // Event handlers
    /\beval\s*\(/gi, // eval() calls
    /\bexec\s*\(/gi, // exec() calls
    /\bunion\s+select/gi, // SQL injection
    /\bdrop\s+table/gi, // SQL injection
    /\binsert\s+into/gi, // SQL injection
    /\bdelete\s+from/gi, // SQL injection
  ]
  
  return suspiciousPatterns.some(pattern => pattern.test(input))
}

// Sanitize file uploads
export function validateFileUpload(file: File): { valid: boolean; error?: string } {
  const allowedTypes = [
    'text/csv',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain'
  ]
  
  const maxSize = 10 * 1024 * 1024 // 10MB
  
  if (!allowedTypes.includes(file.type)) {
    return { valid: false, error: 'Invalid file type' }
  }
  
  if (file.size > maxSize) {
    return { valid: false, error: 'File too large' }
  }
  
  // Check for suspicious file names
  const suspiciousExtensions = ['.exe', '.bat', '.cmd', '.scr', '.pif', '.com']
  const fileName = file.name.toLowerCase()
  
  if (suspiciousExtensions.some(ext => fileName.endsWith(ext))) {
    return { valid: false, error: 'Suspicious file extension' }
  }
  
  return { valid: true }
}

// Log security events
export function logSecurityEvent(event: string, details: any, request?: NextRequest) {
  const timestamp = new Date().toISOString()
  const clientIP = request?.headers.get('x-forwarded-for') || 'unknown'
  const userAgent = request?.headers.get('user-agent') || 'unknown'
  
  console.warn(`[SECURITY] ${timestamp} - ${event}`, {
    clientIP,
    userAgent,
    details
  })
}

// Session security validation
export function validateSessionSecurity(session: any, _request: NextRequest): boolean {
  return Boolean(session?.user)
}

const securityUtils = {
  addSecurityHeaders,
  checkRateLimit,
  detectSuspiciousInput,
  validateFileUpload,
  logSecurityEvent,
  validateSessionSecurity
}

export default securityUtils
