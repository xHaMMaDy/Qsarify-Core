// Validation utilities
export function isValidSMILES(smiles: string): boolean {
  if (!smiles || typeof smiles !== "string") return false

  // Basic SMILES validation - check for common patterns
  const smilesPattern = /^[A-Za-z0-9@+\-[\]()=#$:./\\%]+$/
  return smilesPattern.test(smiles.trim()) && smiles.trim().length > 0
}

export function validateSMILESList(smilesList: string[]): { valid: string[]; invalid: string[] } {
  const valid: string[] = []
  const invalid: string[] = []

  smilesList.forEach((smiles) => {
    const trimmed = smiles.trim()
    if (trimmed && isValidSMILES(trimmed)) {
      valid.push(trimmed)
    } else if (trimmed) {
      invalid.push(trimmed)
    }
  })

  return { valid, invalid }
}

export function validateFile(file: File, allowedExtensions: string[]): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: "No file provided" }
  }

  const extension = file.name.toLowerCase().split(".").pop()
  if (!extension || !allowedExtensions.includes(`.${extension}`)) {
    return {
      valid: false,
      error: `Invalid file type. Allowed: ${allowedExtensions.join(", ")}`,
    }
  }

  // Check file size (max 10MB)
  const maxSize = 10 * 1024 * 1024
  if (file.size > maxSize) {
    return {
      valid: false,
      error: "File size too large. Maximum 10MB allowed.",
    }
  }

  return { valid: true }
}

// Enhanced input sanitization
export function sanitizeInput(input: string): string {
  if (!input || typeof input !== 'string') return ''
  
  return input
    .trim()
    .replace(/[<>"'&]/g, '') // Remove potential XSS characters
    .replace(/javascript:/gi, '') // Remove javascript: protocol
    .replace(/on\w+=/gi, '') // Remove event handlers
    .slice(0, 1000) // Limit length to prevent DoS
}

// Sanitize HTML content
export function sanitizeHtml(input: string): string {
  if (!input || typeof input !== 'string') return ''
  
  return input
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/&/g, '&amp;')
}

// Validate email format
export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false
  
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
  return emailRegex.test(email.trim()) && email.length <= 254
}

// Validate name fields
export function isValidName(name: string): boolean {
  if (!name || typeof name !== 'string') return false
  
  const nameRegex = /^[a-zA-Z\s'-]{1,50}$/
  return nameRegex.test(name.trim())
}

// Rate limiting helper
export function createRateLimiter(maxRequests: number, windowMs: number) {
  const requests = new Map<string, number[]>()
  
  return (identifier: string): boolean => {
    const now = Date.now()
    const userRequests = requests.get(identifier) || []
    
    // Remove old requests outside the window
    const validRequests = userRequests.filter(time => now - time < windowMs)
    
    if (validRequests.length >= maxRequests) {
      return false // Rate limit exceeded
    }
    
    validRequests.push(now)
    requests.set(identifier, validRequests)
    return true
  }
}

// Session validation
export function validateSession(session: any): boolean {
  if (!session || !session.user) return false
  
  // Check if session is expired
  if (session.expires_at && Date.now() / 1000 > session.expires_at) {
    return false
  }
  
  // Check if user has required fields
  return !!(session.user.id && session.user.email)
}

// CSRF token validation
export function generateCSRFToken(): string {
  const bytes = new Uint8Array(32)
  globalThis.crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
}

export function validateCSRFToken(token: string, sessionToken: string): boolean {
  return token === sessionToken && token.length > 10
}
