import { randomUUID } from 'node:crypto'
import { connect as connectSocket, isIP, type Socket } from 'node:net'
import { createTransport } from 'nodemailer'
import type { SmtpSecurity } from '../../shared/smtp'

export interface SmtpConfig {
  host: string
  port: number
  security: SmtpSecurity
  username?: string
  password?: string
}

export interface SmtpAttachment {
  filename: string
  content: Buffer
  contentType?: string
  contentId?: string
}

export interface SmtpMessage {
  from: string
  to: string[]
  cc?: string[]
  subject: string
  text?: string
  html?: string
  headers?: Record<string, string>
  attachments?: SmtpAttachment[]
}

const RETRYABLE_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'ESOCKET',
  'ECONNECTION',
  'EAI_AGAIN',
  'EDNS'
])

const SMTP_CONNECT_TIMEOUT_MS = 7500

const openSmtpSocket = (host: string, port: number): Promise<Socket> =>
  new Promise((resolve, reject) => {
    const socket = connectSocket({
      host,
      port,
      autoSelectFamily: true
    })
    let settled = false
    const cleanup = () => {
      socket.setTimeout(0)
      socket.removeListener('connect', onConnect)
      socket.removeListener('error', onError)
      socket.removeListener('timeout', onTimeout)
    }
    const onConnect = () => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      resolve(socket)
    }
    const onError = (error: Error) => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      socket.destroy()
      reject(error)
    }
    const onTimeout = () => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      const timeoutError = Object.assign(new Error(`Connection to ${host}:${port} timed out`), { code: 'ETIMEDOUT' })
      socket.destroy(timeoutError)
      reject(timeoutError)
    }
    socket.setTimeout(SMTP_CONNECT_TIMEOUT_MS)
    socket.once('connect', onConnect)
    socket.once('error', onError)
    socket.once('timeout', onTimeout)
  })

export const createSmtpTransport = (config: SmtpConfig, connection?: Socket) =>
  createTransport({
    host: config.host,
    port: config.port,
    secure: config.security === 'TLS',
    requireTLS: config.security === 'STARTTLS',
    ignoreTLS: config.security === 'NONE',
    tls: !isIP(config.host) ? { servername: config.host } : undefined,
    connection,
    auth: config.username ? { user: config.username, pass: config.password ?? '' } : undefined,
    connectionTimeout: SMTP_CONNECT_TIMEOUT_MS,
    greetingTimeout: SMTP_CONNECT_TIMEOUT_MS,
    socketTimeout: 10000
  })

export const verifySmtpConnection = async (config: SmtpConfig) => {
  // Resolve via the OS resolver (dns.lookup) so /etc/hosts, local resolvers, and Docker names work alongside public DNS.
  let socket: Socket | undefined
  try {
    socket = await openSmtpSocket(config.host, config.port)
    const transport = createSmtpTransport(config, socket)
    try {
      await transport.verify()
    } finally {
      transport.close()
    }
  } catch (error) {
    throw new Error(describeSmtpError(error).message, { cause: error })
  } finally {
    socket?.destroy()
  }
}

export const sendSmtpEmail = async (config: SmtpConfig, message: SmtpMessage) => {
  const socket = await openSmtpSocket(config.host, config.port)
  const transport = createSmtpTransport(config, socket)
  try {
    const info = await transport.sendMail({
      from: message.from,
      to: message.to,
      cc: message.cc?.length ? message.cc : undefined,
      subject: message.subject,
      text: message.text,
      html: message.html,
      headers: message.headers,
      attachments: message.attachments?.map((attachment) => ({
        filename: attachment.filename,
        content: attachment.content,
        contentType: attachment.contentType,
        cid: attachment.contentId
      }))
    })
    return { id: info.messageId || `smtp:${randomUUID()}` }
  } finally {
    transport.close()
    socket.destroy()
  }
}

const extractSmtpErrorMessage = (error: unknown): string => {
  if (error instanceof AggregateError && error.errors.length) {
    const details = error.errors.map((item) => (item instanceof Error ? item.message : String(item))).filter(Boolean)
    if (details.length) {
      return details.join('; ')
    }
  }
  const candidate = error as { message?: string; code?: string } | undefined
  return candidate?.message?.trim() || candidate?.code || 'SMTP server rejected the message'
}

export const describeSmtpError = (error: unknown): { retryable: boolean; code: number; message: string } => {
  const candidate = error as { responseCode?: number; code?: string; message?: string } | undefined
  const responseCode = typeof candidate?.responseCode === 'number' ? candidate.responseCode : undefined
  const errorCode = typeof candidate?.code === 'string' ? candidate.code.toUpperCase() : ''
  const message = extractSmtpErrorMessage(error)
  if (responseCode && responseCode >= 500) {
    return { retryable: false, code: responseCode, message }
  }
  if ((responseCode && responseCode >= 400 && responseCode < 500) || RETRYABLE_ERROR_CODES.has(errorCode)) {
    return { retryable: true, code: responseCode ?? 503, message }
  }
  return { retryable: true, code: responseCode ?? 503, message }
}
