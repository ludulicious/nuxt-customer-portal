import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultSmtpPort, parseSmtpSecurity, smtpHostSchema } from '../shared/smtp'
import { createSmtpTransport, describeSmtpError } from '../server/utils/smtp'

test('SMTP shared helpers normalize security modes, ports, and hosts', () => {
  assert.equal(defaultSmtpPort('STARTTLS'), 587)
  assert.equal(defaultSmtpPort('TLS'), 465)
  assert.equal(defaultSmtpPort('NONE'), 25)

  assert.equal(parseSmtpSecurity('tls'), 'TLS')
  assert.equal(parseSmtpSecurity('SSL'), 'TLS')
  assert.equal(parseSmtpSecurity('true'), 'TLS')
  assert.equal(parseSmtpSecurity('none'), 'NONE')
  assert.equal(parseSmtpSecurity('plain'), 'NONE')
  assert.equal(parseSmtpSecurity('starttls'), 'STARTTLS')
  assert.equal(parseSmtpSecurity(undefined), 'STARTTLS')

  assert.equal(smtpHostSchema.safeParse('smtp.example.com').success, true)
  assert.equal(smtpHostSchema.safeParse('127.0.0.1').success, true)
  assert.equal(smtpHostSchema.safeParse('mail_relay.internal').success, true)
  assert.equal(smtpHostSchema.safeParse('smtp.example.com\r\nevil').success, false)
  assert.equal(smtpHostSchema.safeParse('bad host name').success, false)
  assert.equal(smtpHostSchema.safeParse('').success, false)
})

test('createSmtpTransport configures TLS flags and optional authentication', () => {
  const starttls = createSmtpTransport({
    host: 'smtp.example.com',
    port: 587,
    security: 'STARTTLS',
    username: 'mailer@example.com',
    password: 'secret'
  })
  const starttlsOptions = starttls.options as {
    host?: string
    port?: number
    secure?: boolean
    requireTLS?: boolean
    ignoreTLS?: boolean
    auth?: { user?: string; pass?: string }
  }
  assert.equal(starttlsOptions.host, 'smtp.example.com')
  assert.equal(starttlsOptions.port, 587)
  assert.equal(starttlsOptions.secure, false)
  assert.equal(starttlsOptions.requireTLS, true)
  assert.equal(starttlsOptions.ignoreTLS, false)
  assert.deepEqual(starttlsOptions.auth, { user: 'mailer@example.com', pass: 'secret' })
  starttls.close()

  const tls = createSmtpTransport({
    host: 'smtp.example.com',
    port: 465,
    security: 'TLS'
  })
  const tlsOptions = tls.options as { secure?: boolean; requireTLS?: boolean; ignoreTLS?: boolean; auth?: unknown }
  assert.equal(tlsOptions.secure, true)
  assert.equal(tlsOptions.requireTLS, false)
  assert.equal(tlsOptions.ignoreTLS, false)
  assert.equal(tlsOptions.auth, undefined)
  tls.close()

  const plain = createSmtpTransport({
    host: 'localhost',
    port: 1025,
    security: 'NONE'
  })
  const plainOptions = plain.options as { secure?: boolean; requireTLS?: boolean; ignoreTLS?: boolean }
  assert.equal(plainOptions.secure, false)
  assert.equal(plainOptions.requireTLS, false)
  assert.equal(plainOptions.ignoreTLS, true)
  plain.close()
})

test('describeSmtpError classifies permanent 5xx failures vs retryable 4xx and network failures', () => {
  const permanent = describeSmtpError({ responseCode: 535, message: '535 Authentication failed' })
  assert.equal(permanent.retryable, false)
  assert.equal(permanent.code, 535)
  assert.match(permanent.message, /Authentication failed/)

  const transient = describeSmtpError({ responseCode: 421, message: '421 Try again later' })
  assert.equal(transient.retryable, true)
  assert.equal(transient.code, 421)

  const timeout = describeSmtpError({ code: 'ETIMEDOUT', message: 'Connection timeout' })
  assert.equal(timeout.retryable, true)
  assert.equal(timeout.code, 503)

  const aggregate = describeSmtpError(
    new AggregateError(
      [new Error('connect ECONNREFUSED 127.0.0.1:1025'), new Error('connect ECONNREFUSED ::1:1025')],
      ''
    )
  )
  assert.equal(aggregate.retryable, true)
  assert.match(aggregate.message, /ECONNREFUSED 127\.0\.0\.1:1025/)
})
