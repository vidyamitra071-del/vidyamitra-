import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createTutorEmailOtp,
  hashTutorEmail,
  verifyTutorEmailOtp,
} from '../lib/auth/tutor-email-otp.ts'

test('tutor email OTP is bound to the user and normalized registered email', () => {
  process.env.CONTACT_HASH_SECRET = 'test-only-secret-for-email-otp'
  const challenge = createTutorEmailOtp('tutor-1', 'Tutor@Example.test')
  assert.match(challenge.otp, /^\d{6}$/)
  assert.match(challenge.emailHash, /^[0-9a-f]{64}$/)
  assert.match(challenge.otpHash, /^[0-9a-f]{64}$/)
  assert.equal(hashTutorEmail(' tutor@example.test '), challenge.emailHash)
  assert.equal(verifyTutorEmailOtp('tutor-1', challenge.emailHash, challenge.otp, challenge.otpHash), true)
  assert.equal(verifyTutorEmailOtp('another-user', challenge.emailHash, challenge.otp, challenge.otpHash), false)
  const otherOtp = challenge.otp === '111111' ? '222222' : '111111'
  assert.equal(verifyTutorEmailOtp('tutor-1', challenge.emailHash, otherOtp, challenge.otpHash), false)
})
