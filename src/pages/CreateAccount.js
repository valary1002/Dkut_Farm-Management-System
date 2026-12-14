import React, { useState } from 'react'
import { Link, useHistory } from 'react-router-dom'

import { Input, Label, HelperText, Select } from '@windmill/react-ui'
import { useAuth } from '../context/AuthContext'
import AuthPage from '../components/AuthPage'
import AvatarUploader, { resizeAvatarImage } from '../components/AvatarUploader'

function CreateAccount() {
  const history = useHistory()
  const { register, uploadAvatar, isLoading, error } = useAuth()

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    role: 'Customer',
    universityAffiliation: '',
    userCategory: '',
    staffCategory: '',
    universityIdNumber: '',
    agreeToTerms: false
  })

  const [formErrors, setFormErrors] = useState({})
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [avatarFile, setAvatarFile] = useState(null)
  const [accountCreated, setAccountCreated] = useState(false)

  const validateForm = () => {
    const errors = {}

    if (!formData.fullName.trim()) {
      errors.fullName = 'Full name is required'
    } else if (formData.fullName.trim().length < 3) {
      errors.fullName = 'Name must be at least 3 characters'
    }

    if (!formData.email.trim()) {
      errors.email = 'Email is required'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = 'Please enter a valid email'
    }

    if (!formData.phone.trim()) {
      errors.phone = 'Phone number is required'
    } else if (!/^\+?[0-9]{10,15}$/.test(formData.phone.replace(/\s|-/g, ''))) {
      errors.phone = 'Please enter a valid phone number'
    }

    if (!formData.password) {
      errors.password = 'Password is required'
    } else if (formData.password.length < 8) {
      errors.password = 'Password must be at least 8 characters'
    }

    if (!formData.confirmPassword) {
      errors.confirmPassword = 'Please confirm your password'
    } else if (formData.password !== formData.confirmPassword) {
      errors.confirmPassword = 'Passwords do not match'
    }

    if (!formData.agreeToTerms) {
      errors.agreeToTerms = 'You must agree to the terms'
    }

    if (!['MEMBER', 'EXTERNAL'].includes(formData.universityAffiliation)) {
      errors.universityAffiliation = 'Select your university affiliation'
    } else if (formData.universityAffiliation === 'MEMBER') {
      if (!['STUDENT', 'STAFF'].includes(formData.userCategory)) errors.userCategory = 'Select Student or Staff'
      if (formData.userCategory === 'STAFF' && !['ACADEMIC', 'NON_ACADEMIC'].includes(formData.staffCategory)) errors.staffCategory = 'Select a staff category'
      if (['STUDENT', 'STAFF'].includes(formData.userCategory) && !/^[A-Za-z0-9/-]{4,20}$/.test(formData.universityIdNumber.trim())) {
        errors.universityIdNumber = 'Use 4–20 letters, numbers, / or -.'
      }
    }

    return errors
  }

  const handleRegister = async (e) => {
    e.preventDefault()
    setSubmitError('')
    const errors = validateForm()

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors)
      return
    }

    setFormErrors({})

    const result = await register({
      fullName: formData.fullName,
      email: formData.email,
      phone: formData.phone,
      password: formData.password,
      role: formData.role,
      universityAffiliation: formData.universityAffiliation,
      userCategory: formData.userCategory,
      staffCategory: formData.staffCategory,
      universityIdNumber: formData.universityIdNumber,
      agreeToTerms: formData.agreeToTerms
    })

    if (result && result.success) {
      setAccountCreated(true)
      if (avatarFile) {
        try {
          const resizedFile = await resizeAvatarImage(avatarFile)
          await uploadAvatar(resizedFile)
          history.push('/app/dashboard')
        } catch {
          setSubmitError("Account created, but the photo couldn't be uploaded. You can add it later in your profile.")
        }
      } else {
        history.push('/app/dashboard')
      }
    } else {
      setSubmitError(result?.error || 'Registration failed')
    }
  }

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target
    const updated = {
      ...formData,
      [name]: type === 'checkbox' ? checked : value
    }
    if (name === 'universityAffiliation') {
      updated.userCategory = ''
      updated.staffCategory = ''
      updated.universityIdNumber = ''
    } else if (name === 'userCategory') {
      updated.staffCategory = ''
      updated.universityIdNumber = ''
    }
    setFormData(updated)

    setFormErrors({ ...formErrors, [name]: '', ...(name === 'universityAffiliation' ? { userCategory: '', staffCategory: '', universityIdNumber: '' } : {}), ...(name === 'userCategory' ? { staffCategory: '', universityIdNumber: '' } : {}) })
  }

  return (
    <AuthPage pageClassName="auth-page--register">
      <div className="auth-card__content">
                <h1 className="auth-title">Create your account</h1>
                <p className="auth-intro">Join the DKUT farming community.</p>

                {(error || (submitError && !accountCreated)) && (
                  <div className="auth-error" role="alert">
                    {error || submitError}
                  </div>
                )}

                {accountCreated ? (
                  <div className="space-y-4">
                    <p className={submitError ? 'auth-error' : 'avatar-uploader__status'} role={submitError ? 'alert' : 'status'}>
                      {submitError || 'Your account has been created successfully.'}
                    </p>
                    <button type="button" className="auth-submit" onClick={() => history.push('/app/dashboard')}>Continue to your account</button>
                  </div>
                ) : <form onSubmit={handleRegister} className="space-y-4">
                  <div className="auth-register-avatar">
                    <p className="auth-register-avatar__label">Profile photo (optional)</p>
                    <AvatarUploader deferred name={formData.fullName || formData.email} onFileSelected={setAvatarFile} />
                  </div>
                  <div>
                    <Label>
                      <span className="text-gray-700 dark:text-gray-200">Full Name *</span>
                    </Label>
                    <Input
                      className="auth-input"
                      type="text"
                      name="fullName"
                      placeholder="John Kipchoge"
                      value={formData.fullName}
                      onChange={handleInputChange}
                    />
                    {formErrors.fullName && <HelperText valid={false}>{formErrors.fullName}</HelperText>}
                  </div>

                  <div>
                    <Label>
                      <span className="text-gray-700 dark:text-gray-200">Email Address *</span>
                    </Label>
                    <Input
                      className="auth-input"
                      type="email"
                      name="email"
                      placeholder="your@email.com"
                      value={formData.email}
                      onChange={handleInputChange}
                    />
                    {formErrors.email && <HelperText valid={false}>{formErrors.email}</HelperText>}
                  </div>

                  <div>
                    <Label>
                      <span className="text-gray-700 dark:text-gray-200">Phone Number *</span>
                    </Label>
                    <Input
                      className="auth-input"
                      type="tel"
                      name="phone"
                      placeholder="+254712345678"
                      value={formData.phone}
                      onChange={handleInputChange}
                    />
                    {formErrors.phone && <HelperText valid={false}>{formErrors.phone}</HelperText>}
                  </div>

                  <div>
                    <Label>
                      <span className="text-gray-700 dark:text-gray-200">Account Type *</span>
                    </Label>
                    <Select name="role" value={formData.role} onChange={handleInputChange} className="auth-input">
                      <option value="Customer">Customer (Buy Produce and Apply for Jobs)</option>
                      <option value="Admin" disabled>Admin (provisioned by an authorized administrator)</option>
                    </Select>
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      Browse and purchase farm produce or apply for casual jobs on the farm
                    </p>
                  </div>

                  <div>
                    <Label><span className="text-gray-700 dark:text-gray-200">Are you affiliated with the university? *</span></Label>
                    <Select name="universityAffiliation" value={formData.universityAffiliation} onChange={handleInputChange} className="auth-input" required>
                      <option value="">Select affiliation</option>
                      <option value="MEMBER">Yes – University Member</option>
                      <option value="EXTERNAL">No – External User</option>
                    </Select>
                    {formErrors.universityAffiliation && <HelperText valid={false}>{formErrors.universityAffiliation}</HelperText>}
                  </div>

                  {formData.universityAffiliation === 'MEMBER' && <>
                    <div>
                      <Label><span className="text-gray-700 dark:text-gray-200">Select your category: *</span></Label>
                      <Select name="userCategory" value={formData.userCategory} onChange={handleInputChange} className="auth-input" required>
                        <option value="">Select category</option><option value="STUDENT">Student</option><option value="STAFF">Staff</option>
                      </Select>
                      {formErrors.userCategory && <HelperText valid={false}>{formErrors.userCategory}</HelperText>}
                    </div>
                    {formData.userCategory === 'STAFF' && <div>
                      <Label><span className="text-gray-700 dark:text-gray-200">Staff Category: *</span></Label>
                      <Select name="staffCategory" value={formData.staffCategory} onChange={handleInputChange} className="auth-input" required>
                        <option value="">Select staff category</option><option value="ACADEMIC">Academic Staff</option><option value="NON_ACADEMIC">Non-Academic Staff</option>
                      </Select>
                      {formErrors.staffCategory && <HelperText valid={false}>{formErrors.staffCategory}</HelperText>}
                    </div>}
                    {['STUDENT', 'STAFF'].includes(formData.userCategory) && <div>
                      <Label><span className="text-gray-700 dark:text-gray-200">{formData.userCategory === 'STUDENT' ? 'Student ID Number' : 'Staff ID Number'} *</span></Label>
                      <Input className="auth-input" name="universityIdNumber" value={formData.universityIdNumber} onChange={handleInputChange} required minLength="4" maxLength="20" pattern="[A-Za-z0-9/-]{4,20}" />
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">4–20 characters: letters, numbers, / or -.</p>
                      {formErrors.universityIdNumber && <HelperText valid={false}>{formErrors.universityIdNumber}</HelperText>}
                    </div>}
                  </>}

                  <div>
                    <Label>
                      <span className="text-gray-700 dark:text-gray-200">Password *</span>
                    </Label>
                    <div className="relative mt-1">
                      <Input
                        className="auth-input"
                        type={showPassword ? 'text' : 'password'}
                        name="password"
                        placeholder="At least 8 characters"
                        value={formData.password}
                        onChange={handleInputChange}
                      />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="auth-eye" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                        {showPassword ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    {formErrors.password && <HelperText valid={false}>{formErrors.password}</HelperText>}
                  </div>

                  <div>
                    <Label>
                      <span className="text-gray-700 dark:text-gray-200">Confirm Password *</span>
                    </Label>
                    <div className="relative mt-1">
                      <Input
                        className="auth-input"
                        type={showConfirmPassword ? 'text' : 'password'}
                        name="confirmPassword"
                        placeholder="Re-enter password"
                        value={formData.confirmPassword}
                        onChange={handleInputChange}
                      />
                      <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="auth-eye" aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}>
                        {showConfirmPassword ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    {formErrors.confirmPassword && <HelperText valid={false}>{formErrors.confirmPassword}</HelperText>}
                  </div>

                  <div>
                    <Label check>
                      <Input type="checkbox" name="agreeToTerms" checked={formData.agreeToTerms} onChange={handleInputChange} />
                      <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">I agree to the <Link className="auth-link underline" to="/terms" target="_blank" rel="noopener noreferrer">Terms and Conditions</Link> and <Link className="auth-link underline" to="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link> *</span>
                    </Label>
                    {formErrors.agreeToTerms && <HelperText valid={false}>{formErrors.agreeToTerms}</HelperText>}
                  </div>

                  <button type="submit" className="auth-submit" disabled={isLoading}>{isLoading ? 'Creating account…' : 'Create account'}</button>
                </form>}

                <hr className="auth-divider" />

                <p className="text-center text-sm text-gray-600 dark:text-gray-400">
                  Already have an account?{' '}
                  <Link className="auth-link" to="/login">Log in here</Link>
                </p>

      </div>
    </AuthPage>
  )
}

export default CreateAccount
