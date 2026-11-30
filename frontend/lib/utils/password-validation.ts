export interface PasswordStrength {
  score: number // 0-4 (0: very weak, 4: very strong)
  feedback: string[]
  isValid: boolean
}

export function validatePasswordStrength(password: string): PasswordStrength {
  const feedback: string[] = []
  let score = 0

  // Check length
  if (password.length >= 8) {
    score += 1
  } else {
    feedback.push('At least 8 characters')
  }

  // Check for lowercase
  if (/[a-z]/.test(password)) {
    score += 1
  } else {
    feedback.push('At least one lowercase letter')
  }

  // Check for uppercase
  if (/[A-Z]/.test(password)) {
    score += 1
  } else {
    feedback.push('At least one uppercase letter')
  }

  // Check for numbers
  if (/\d/.test(password)) {
    score += 1
  } else {
    feedback.push('At least one number')
  }

  // Check for special characters
  if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    score += 1
  } else {
    feedback.push('At least one special character')
  }

  // Bonus points for longer passwords
  if (password.length >= 12) {
    score = Math.min(score + 1, 4)
  }

  return {
    score: Math.min(score, 4),
    feedback,
    isValid: score >= 3 && password.length >= 8
  }
}

export function getPasswordStrengthLabel(score: number): string {
  switch (score) {
    case 0:
    case 1:
      return 'Very Weak'
    case 2:
      return 'Weak'
    case 3:
      return 'Good'
    case 4:
      return 'Strong'
    default:
      return 'Very Weak'
  }
}

export function getPasswordStrengthColor(score: number): string {
  switch (score) {
    case 0:
    case 1:
      return 'text-destructive'
    case 2:
      return 'text-orange-400'
    case 3:
      return 'text-amber-400'
    case 4:
      return 'text-emerald-400'
    default:
      return 'text-destructive'
  }
}

export function getPasswordStrengthBarColor(score: number): string {
  switch (score) {
    case 0:
    case 1:
      return 'bg-destructive'
    case 2:
      return 'bg-orange-500'
    case 3:
      return 'bg-amber-500'
    case 4:
      return 'bg-emerald-500'
    default:
      return 'bg-destructive'
  }
}