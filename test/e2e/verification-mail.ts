import { once } from 'node:events'
import { createServer, type AddressInfo } from 'node:net'
import { createInterface } from 'node:readline'
import type { Pool } from 'pg'

// Capture the message delivered by the portal without contacting a mail provider.
export async function withVerificationMail(pool: Pool, email: string, run: (code: () => string) => Promise<void>) {
  let otp = ''
  const server = createServer((socket) => {
    let receiving = false
    let body = ''
    socket.write('220 localhost\r\n')
    createInterface({ input: socket }).on('line', (line) => {
      if (receiving && line !== '.') {
        body += line + '\n'
        return
      }
      if (receiving) {
        receiving = false
        if (body.includes(email)) {
          otp = body.replace(/=\n/g, '').match(/(?:^|[>\s`])(\d{6})(?:[<\s`]|$)/m)?.[1] || ''
        }
      } else if (line === 'DATA') {
        receiving = true
        socket.write('354 Start mail input\r\n')
        return
      } else if (line === 'QUIT') {
        socket.end('221 Bye\r\n')
        return
      }
      socket.write('250 OK\r\n')
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  try {
    await pool.query(
      "INSERT INTO public.portal_email_settings(provider,smtp_host,smtp_port,smtp_security,from_email) VALUES ('SMTP','127.0.0.1',$1,'NONE','portal@example.test')",
      [port]
    )
    try {
      await run(() => otp)
    } finally {
      await pool.query("DELETE FROM public.portal_email_settings WHERE smtp_host='127.0.0.1' AND smtp_port=$1", [port])
    }
  } finally {
    server.close()
  }
}
