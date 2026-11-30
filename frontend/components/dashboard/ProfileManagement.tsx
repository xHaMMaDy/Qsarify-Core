'use client'

import React, { useState, useEffect } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Eye, EyeOff, User, Mail, Lock, Edit, Save, X, Shield } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { isValidEmail, isValidName, sanitizeInput } from '@/lib/utils/validation'

interface UserProfile {
  id: string
  user_id: string
  title?: string
  first_name: string
  last_name: string
  email: string
  bio?: string
  created_at: string
}

interface ValidationErrors {
  first_name?: string
  last_name?: string
  email?: string
  currentPassword?: string
  newPassword?: string
  confirmPassword?: string
}

interface PasswordStrength {
  score: number
  feedback: string
  color: string
}

export default function ProfileManagement() {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [errors, setErrors] = useState<ValidationErrors>({})
  const [supabase, setSupabase] = useState<Awaited<ReturnType<typeof createClient>> | null>(null)
  
  // Password change modal state
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordStrength, setPasswordStrength] = useState<PasswordStrength>({ score: 0, feedback: '', color: 'bg-muted-foreground' })
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  
  // Form state for editing
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    email: '',
    title: '',
    bio: ''
  })

  // Initialize supabase client
  useEffect(() => {
    createClient().then(setSupabase)
  }, [])

  // Enhanced validation with sanitization
  const validateAndSanitizeInput = (value: string, fieldName: string, validationType: 'name' | 'email' | 'text'): { value: string; error?: string } => {
    const sanitized = sanitizeInput(value)
    
    if (!sanitized || sanitized.trim().length === 0) {
      return { value: sanitized, error: `${fieldName} is required` }
    }
    
    switch (validationType) {
      case 'name':
        if (!isValidName(sanitized)) {
          return { value: sanitized, error: `${fieldName} must contain only letters, spaces, hyphens, and apostrophes` }
        }
        break
      case 'email':
        if (!isValidEmail(sanitized)) {
          return { value: sanitized, error: 'Please enter a valid email address' }
        }
        break
    }
    
    return { value: sanitized }
  }

  const calculatePasswordStrength = (password: string): PasswordStrength => {
    let score = 0
    let feedback = 'Very Weak'
    let color = 'bg-destructive'

    if (password.length >= 8) score++
    if (/[a-z]/.test(password)) score++
    if (/[A-Z]/.test(password)) score++
    if (/\d/.test(password)) score++
    if (/[@$!%*?&]/.test(password)) score++

    switch (score) {
      case 0:
      case 1:
        feedback = 'Very Weak'
        color = 'bg-destructive'
        break
      case 2:
        feedback = 'Weak'
        color = 'bg-orange-500'
        break
      case 3:
        feedback = 'Fair'
        color = 'bg-amber-500'
        break
      case 4:
        feedback = 'Good'
        color = 'bg-destructive'
        break
      case 5:
        feedback = 'Strong'
        color = 'bg-emerald-500'
        break
    }

    return { score, feedback, color }
  }

  // Update password strength when newPassword changes
  useEffect(() => {
    if (newPassword) {
      setPasswordStrength(calculatePasswordStrength(newPassword))
    } else {
      setPasswordStrength({ score: 0, feedback: '', color: 'bg-muted-foreground' })
    }
  }, [newPassword])

  // Fetch user profile
  const fetchProfile = async () => {
    try {
      setIsLoading(true)
      const response = await fetch('/api/dashboard/profile')
      const data = await response.json()
      
      if (response.ok) {
        setProfile(data.profile)
        setFormData({
          first_name: data.profile.first_name || '',
          last_name: data.profile.last_name || '',
          email: data.profile.email || '',
          title: data.profile.title || '',
          bio: data.profile.bio || ''
        })
      } else {
        console.error('Failed to fetch profile:', data.error)
      }
    } catch (error) {
      console.error('Error fetching profile:', error)
    } finally {
      setIsLoading(false)
    }
  }

  // Save profile changes with enhanced validation
  const handleSave = async () => {
    const newErrors: ValidationErrors = {}
    const sanitizedData = { ...formData }
    
    // Validate and sanitize first name
    const firstNameValidation = validateAndSanitizeInput(formData.first_name, 'First name', 'name')
    sanitizedData.first_name = firstNameValidation.value
    if (firstNameValidation.error) newErrors.first_name = firstNameValidation.error
    
    // Validate and sanitize last name
    const lastNameValidation = validateAndSanitizeInput(formData.last_name, 'Last name', 'name')
    sanitizedData.last_name = lastNameValidation.value
    if (lastNameValidation.error) newErrors.last_name = lastNameValidation.error
    
    // Validate and sanitize email
    if (formData.email) {
      const emailValidation = validateAndSanitizeInput(formData.email, 'Email', 'email')
      sanitizedData.email = emailValidation.value
      if (emailValidation.error) newErrors.email = emailValidation.error
    }
    
    // Sanitize optional fields
    sanitizedData.title = sanitizeInput(formData.title)
    sanitizedData.bio = sanitizeInput(formData.bio)
    
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }
    
    try {
      setIsSaving(true)
      setErrors({})
      
      const response = await fetch('/api/dashboard/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(sanitizedData),
      })
      
      const data = await response.json()
      
      if (response.ok) {
        setProfile(data.profile)
        setFormData({
          first_name: data.profile.first_name || '',
          last_name: data.profile.last_name || '',
          email: data.profile.email || '',
          title: data.profile.title || '',
          bio: data.profile.bio || ''
        })
        setIsEditing(false)
      } else {
        console.error('Failed to update profile:', data.error)
        if (data.field) {
          setErrors({ [data.field]: data.error })
        } else {
          setErrors({ email: data.error })
        }
      }
    } catch (error) {
      console.error('Error updating profile:', error)
    } finally {
      setIsSaving(false)
    }
  }

  // Handle password change
  const handlePasswordChange = async () => {
    const newErrors: ValidationErrors = {}
    
    // Validate password fields
    if (!currentPassword) newErrors.currentPassword = 'Current password is required'
    if (!newPassword) newErrors.newPassword = 'New password is required'
    if (!confirmPassword) newErrors.confirmPassword = 'Please confirm your new password'
    if (newPassword && confirmPassword && newPassword !== confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match'
    }
    if (newPassword && newPassword.length < 8) {
      newErrors.newPassword = 'Password must be at least 8 characters long'
    }
    
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }
    
    try {
      setIsChangingPassword(true)
      setErrors({})
      
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      })
      
      const data = await response.json()
      
      if (response.ok) {
        // Reset form and close modal
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
        setIsPasswordModalOpen(false)
        toast.success('Password changed successfully!')
      } else {
        setErrors({ currentPassword: data.error })
      }
    } catch (error) {
      console.error('Error changing password:', error)
      setErrors({ currentPassword: 'An error occurred while changing password' })
    } finally {
      setIsChangingPassword(false)
    }
  }

  // Cancel editing
  const handleCancel = () => {
    if (profile) {
      setFormData({
        first_name: profile.first_name || '',
        last_name: profile.last_name || '',
        email: profile.email || '',
        title: profile.title || '',
        bio: profile.bio || ''
      })
    }
    setIsEditing(false)
    setErrors({})
  }

  // Load profile on component mount
  useEffect(() => {
    fetchProfile()
  }, [])

  if (isLoading) {
    return (
      <div className="w-full max-w-4xl mx-auto rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-stone-800 rounded w-1/4"></div>
          <div className="h-4 bg-stone-800 rounded w-1/2"></div>
          <div className="h-4 bg-stone-800 rounded w-1/3"></div>
        </div>
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="w-full max-w-4xl mx-auto rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-6">
        <p className="text-center text-stone-500">Failed to load profile</p>
      </div>
    )
  }

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-stone-100">Profile</h1>
        <p className="text-stone-500 text-sm mt-1">Manage your account settings and personal information</p>
      </div>

      {/* Profile Header */}
      <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-12 h-12 bg-rose-500/10 rounded-full flex items-center justify-center">
              <User className="w-6 h-6 text-rose-400" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-stone-100">
                {profile.first_name} {profile.last_name}
              </h2>
              <p className="text-sm text-stone-500">
                {profile.title || 'User'}
              </p>
            </div>
          </div>
          <span className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400 text-xs font-medium">
            <Shield className="w-3 h-3" />
            <span>Verified</span>
          </span>
        </div>
      </div>

      {/* Profile Information */}
      <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-semibold text-stone-200">Personal Information</h3>
          <div className="flex space-x-2">
            {!isEditing ? (
              <button
                onClick={() => setIsEditing(true)}
                className="flex items-center space-x-1.5 px-3 py-2 bg-stone-800/60 hover:bg-stone-700/60 border border-stone-700/50 text-stone-300 rounded-xl transition-colors text-sm"
              >
                <Edit className="w-4 h-4" />
                <span>Edit</span>
              </button>
            ) : (
              <>
                <button
                  onClick={handleSave}
                  disabled={isSaving}
                  className="flex items-center space-x-1.5 px-3 py-2 bg-rose-500 hover:bg-rose-600 text-white rounded-xl transition-colors text-sm disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? 'Saving...' : 'Save'}</span>
                </button>
                <button
                  onClick={handleCancel}
                  className="flex items-center space-x-1.5 px-3 py-2 bg-stone-800/60 hover:bg-stone-700/60 border border-stone-700/50 text-stone-300 rounded-xl transition-colors text-sm"
                >
                  <X className="w-4 h-4" />
                  <span>Cancel</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {/* Error Alert */}
          {Object.keys(errors).length > 0 && (
            <div className="border border-red-500/20 bg-red-500/10 rounded-xl p-3">
              <p className="text-red-400 text-sm">Please correct the errors below and try again.</p>
            </div>
          )}
          {/* First Name */}
          <div className="space-y-2">
            <Label htmlFor="first_name" className="text-stone-400 text-sm">First Name</Label>
            {isEditing ? (
              <div>
                <Input
                  id="first_name"
                  value={formData.first_name}
                  onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                  className={`bg-stone-900/60 border-stone-800/60 text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 rounded-xl ${errors.first_name ? 'border-red-500' : ''}`}
                />
                {errors.first_name && (
                  <p className="text-sm text-red-400 mt-1">{errors.first_name}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-stone-300">{profile.first_name}</p>
            )}
          </div>

          {/* Last Name */}
          <div className="space-y-2">
            <Label htmlFor="last_name" className="text-stone-400 text-sm">Last Name</Label>
            {isEditing ? (
              <div>
                <Input
                  id="last_name"
                  value={formData.last_name}
                  onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                  className={`bg-stone-900/60 border-stone-800/60 text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 rounded-xl ${errors.last_name ? 'border-red-500' : ''}`}
                />
                {errors.last_name && (
                  <p className="text-sm text-red-400 mt-1">{errors.last_name}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-stone-300">{profile.last_name}</p>
            )}
          </div>

          {/* Email */}
          <div className="space-y-2">
            <Label htmlFor="email" className="flex items-center space-x-1 text-stone-400 text-sm">
              <Mail className="w-4 h-4" />
              <span>Email Address</span>
            </Label>
            {isEditing ? (
              <div>
                <Input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className={`bg-stone-900/60 border-stone-800/60 text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 rounded-xl ${errors.email ? 'border-red-500' : ''}`}
                />
                {errors.email && (
                  <p className="text-sm text-red-400 mt-1">{errors.email}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-stone-300">{profile.email}</p>
            )}
          </div>

          {/* Password */}
          <div className="space-y-2">
            <Label className="flex items-center space-x-1 text-stone-400 text-sm">
              <Lock className="w-4 h-4" />
              <span>Password</span>
            </Label>
            <div className="flex items-center justify-between">
              <p className="text-sm text-stone-500">••••••••</p>
              <Dialog open={isPasswordModalOpen} onOpenChange={setIsPasswordModalOpen}>
                <DialogTrigger asChild>
                  <button className="px-3 py-2 bg-stone-800/60 hover:bg-stone-700/60 border border-stone-700/50 text-stone-300 rounded-xl transition-colors text-sm">
                    Change Password
                  </button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-md bg-stone-900 border border-stone-800/60 text-stone-100">
                  <DialogHeader>
                    <DialogTitle className="text-stone-100">Change Password</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    {/* Current Password */}
                    <div className="space-y-2">
                      <Label htmlFor="current_password" className="text-stone-400 text-sm">Current Password</Label>
                      <div className="relative">
                        <Input
                          id="current_password"
                          type={showCurrentPassword ? 'text' : 'password'}
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className={`bg-stone-900/60 border-stone-800/60 text-stone-200 placeholder:text-stone-600 pr-10 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 rounded-xl ${errors.currentPassword ? 'border-red-500' : ''}`}
                        />
                        <button
                          type="button"
                          className="absolute right-0 top-0 h-full px-3 py-2 text-stone-500 hover:text-stone-300"
                          onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                        >
                          {showCurrentPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {errors.currentPassword && (
                        <p className="text-sm text-red-400">{errors.currentPassword}</p>
                      )}
                    </div>

                    {/* New Password */}
                    <div className="space-y-2">
                      <Label htmlFor="new_password" className="text-stone-400 text-sm">New Password</Label>
                      <div className="relative">
                        <Input
                          id="new_password"
                          type={showNewPassword ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className={`bg-stone-900/60 border-stone-800/60 text-stone-200 placeholder:text-stone-600 pr-10 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 rounded-xl ${errors.newPassword ? 'border-red-500' : ''}`}
                        />
                        <button
                          type="button"
                          className="absolute right-0 top-0 h-full px-3 py-2 text-stone-500 hover:text-stone-300"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                        >
                          {showNewPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {errors.newPassword && (
                        <p className="text-sm text-red-400">{errors.newPassword}</p>
                      )}
                      
                      {/* Password Strength Meter */}
                      {newPassword && (
                        <div className="space-y-2">
                          <div className="flex justify-between text-sm">
                            <span className="text-stone-400">Password Strength:</span>
                            <span className={`font-medium ${
                              passwordStrength.score <= 2 ? 'text-red-400' :
                              passwordStrength.score <= 3 ? 'text-amber-400' :
                              'text-emerald-400'
                            }`}>
                              {passwordStrength.feedback}
                            </span>
                          </div>
                          <div className="w-full bg-stone-800 rounded-full h-2">
                            <div
                              className={`h-2 rounded-full transition-all duration-300 ${passwordStrength.color}`}
                              style={{ width: `${(passwordStrength.score / 5) * 100}%` }}
                            ></div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Confirm Password */}
                    <div className="space-y-2">
                      <Label htmlFor="confirm_password" className="text-stone-400 text-sm">Confirm New Password</Label>
                      <div className="relative">
                        <Input
                          id="confirm_password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className={`bg-stone-900/60 border-stone-800/60 text-stone-200 placeholder:text-stone-600 pr-10 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 rounded-xl ${errors.confirmPassword ? 'border-red-500' : ''}`}
                        />
                        <button
                          type="button"
                          className="absolute right-0 top-0 h-full px-3 py-2 text-stone-500 hover:text-stone-300"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {errors.confirmPassword && (
                        <p className="text-sm text-red-400">{errors.confirmPassword}</p>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex justify-end space-x-2 pt-4">
                      <button
                        onClick={() => {
                          setIsPasswordModalOpen(false)
                          setCurrentPassword('')
                          setNewPassword('')
                          setConfirmPassword('')
                          setErrors({})
                        }}
                        className="px-4 py-2 bg-stone-800/60 hover:bg-stone-700/60 border border-stone-700/50 text-stone-300 rounded-xl transition-colors text-sm"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handlePasswordChange}
                        disabled={isChangingPassword}
                        className="px-4 py-2 bg-rose-500 hover:bg-rose-600 text-white rounded-xl transition-colors text-sm disabled:opacity-50"
                      >
                        {isChangingPassword ? 'Updating...' : 'Update Password'}
                      </button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>

          {/* Bio */}
          <div className="space-y-2">
            <Label htmlFor="bio" className="text-stone-400 text-sm">Bio</Label>
            {isEditing ? (
              <textarea
                id="bio"
                value={formData.bio}
                onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                className="w-full min-h-[80px] px-3 py-2 rounded-xl bg-stone-900/60 border border-stone-800/60 text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40"
                placeholder="Tell us about yourself..."
              />
            ) : (
              <p className="text-sm text-stone-400">
                {profile.bio || 'No bio provided'}
              </p>
            )}
          </div>

          {/* Member Since */}
          <div className="space-y-2">
            <Label className="text-stone-400 text-sm">Member Since</Label>
            <p className="text-sm text-stone-300">
              {new Date(profile.created_at).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
              })}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
