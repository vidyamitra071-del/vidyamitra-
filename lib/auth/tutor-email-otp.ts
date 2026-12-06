import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'

const otpDigits = 6

function hmac(value: string) {
  const secret = process.env.CONTACT_HASH_SECRET
  if (!secret) throw new Error('Tutor email verification is not configured.')
  return createHmac('sha256', secret).update(`vidyamitra:tutor-email-otp:v1:${value}`).digest('hex')
}

export function createTutorEmailOtp(userId: string, email: string) {
  const otp = randomInt(0, 10 ** otpDigits).toString().padStart(otpDigits, '0')
  const emailHash = hmac(`email:${email.trim().toLowerCase()}`)
  const otpHash = hmac(`otp:${userId}:${emailHash}:${otp}`)
  return { otp, emailHash, otpHash }
}

export function hashTutorEmail(email: string) {
  return hmac(`email:${email.trim().toLowerCase()}`)
}

export function verifyTutorEmailOtp(userId: string, emailHash: string, otp: string, expectedHash: string) {
  const actual = Buffer.from(hmac(`otp:${userId}:${emailHash}:${otp}`), 'hex')
  const expected = Buffer.from(expectedHash, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
