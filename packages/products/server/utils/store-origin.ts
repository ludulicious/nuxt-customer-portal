import { createError } from 'h3'

export const storeOrigin = () => {
  const value = process.env.BETTER_AUTH_URL || process.env.PUBLIC_URL
  if (!value) {
    throw createError({ statusCode: 503, message: 'Configure the portal public URL' })
  }
  return new URL(value).origin
}
