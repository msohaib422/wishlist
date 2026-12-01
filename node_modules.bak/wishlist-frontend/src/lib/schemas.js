import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
})

const passwordRule = z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Must contain a letter').regex(/[0-9]/, 'Must contain a number')

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name'),
    email: z.string().email('Enter a valid email'),
    password: passwordRule,
    role: z.enum(['buyer', 'dealer']),
    city: z.string().min(1, 'City is required'),
    state: z.string().min(1, 'State is required'),
    phone: z.string().optional(),
    businessName: z.string().optional(),
    addressLine1: z.string().optional(),
    pincode: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.role === 'dealer') {
      if (!v.phone || v.phone.length < 7) ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Phone is required for dealers' })
      if (!v.businessName || v.businessName.length < 2) ctx.addIssue({ code: 'custom', path: ['businessName'], message: 'Business name is required' })
      if (!v.addressLine1) ctx.addIssue({ code: 'custom', path: ['addressLine1'], message: 'Business address is required' })
      if (!v.pincode) ctx.addIssue({ code: 'custom', path: ['pincode'], message: 'PIN code is required' })
    }
  })

export const forgotSchema = z.object({ email: z.string().email('Enter a valid email') })
export const resetSchema = z.object({
  token: z.string().min(10, 'Invalid reset token'),
  password: passwordRule,
})
