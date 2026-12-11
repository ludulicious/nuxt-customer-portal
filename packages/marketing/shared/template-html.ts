import { z } from 'zod'
import { renderEmailTemplate, validateEmailTemplateSyntax } from '@nuxt-customer-portal/core/shared/email-template'
import type { LetterTemplate, TemplateContent } from './letter-design'

export const layoutFields = [
  'locale',
  'subject',
  'preheader',
  'brand_name',
  'brand_tagline',
  'brand_primary_color',
  'brand_logo',
  'brand_logo_light',
  'brand_logo_dark',
  'brand_icon_light',
  'brand_icon_dark',
  'current_year',
  'brand_logo_url',
  'accent',
  'accent_text',
  'on_accent',
  'pale',
  'edge',
  'banner_color',
  'banner_text',
  'artwork_url',
  'eyebrow',
  'title',
  'subtitle',
  'body',
  'actions',
  'closing',
  'signature',
  'appointment_details',
  'footer'
] as const
const fields = new Set<string>(layoutFields)
const actionFields = new Set([...fields, 'action_url', 'action_label'])
export type LayoutValues = Record<(typeof layoutFields)[number], string>
export type LayoutAction = { action_url: string; action_label: string }
export interface StoredLayout {
  content: TemplateContent
  html: string | null
  revision: number
}

const actionMarkup = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 10px">
  <tr><td bgcolor="{{accent}}" style="border-radius:7px">
    <a href="{{action_url}}" style="display:inline-block;padding:13px 20px;font:bold 15px/1.3 Arial,sans-serif;text-decoration:none;color:{{on_accent}}">{{action_label}}</a>
  </td></tr>
</table>`
const actionBlock = /{{\s*#each\s+actions\s*}}([\s\S]*?){{\s*\/each\s*}}/g

function parseLayout(source: string, extraFields?: Iterable<string>) {
  const repeats: string[] = []
  const allowed = new Set<string>(fields)
  const allowedInAction = new Set<string>(actionFields)
  if (extraFields) {
    for (const key of extraFields) {
      allowed.add(key)
      allowedInAction.add(key)
    }
  }
  const layout = source.replace(actionBlock, (_, markup: string) => {
    validateEmailTemplateSyntax(markup, allowedInAction)
    if (!/{{\s*action_url\s*}}/.test(markup)) {
      throw new Error('missingActionUrl')
    }
    const key = 'action_block_' + repeats.length
    repeats.push(markup)
    allowed.add(key)
    return '{{' + key + '}}'
  })
  validateEmailTemplateSyntax(layout, allowed)
  if (!/{{\s*body\s*}}/.test(layout)) {
    throw new Error('missing:body')
  }
  if (/{{[^}]*$/.test(layout)) {
    throw new Error('incomplete')
  }
  return { layout, repeats, allowed, allowedInAction }
}

export function validateLayoutHtml(source: string, extraFields?: Iterable<string>): string | null {
  if (!source.trim()) {
    return 'invalid'
  }
  if (source.length > 100_000) {
    return 'tooLong'
  }
  try {
    parseLayout(source, extraFields)
    return null
  } catch (error) {
    return error instanceof Error ? error.message : 'invalid'
  }
}

export const layoutHtmlSchema = z
  .string()
  .trim()
  .min(1)
  .max(100_000)
  .superRefine((source, ctx) => {
    if (source.length > 100_000) {
      return
    }
    try {
      parseLayout(source)
    } catch (error) {
      ctx.addIssue({ code: 'custom', message: error instanceof Error ? error.message : 'invalid' })
    }
  })

export function renderLayout(
  source: string,
  values: Omit<LayoutValues, 'actions'> & Record<string, string>,
  actions: LayoutAction[],
  extraFields?: Iterable<string>
) {
  const { layout, repeats, allowed, allowedInAction } = parseLayout(source, extraFields)
  const drawButtons = (markup: string) =>
    actions
      .map((action) => renderEmailTemplate(markup, { ...values, actions: '', ...action }, allowedInAction))
      .join('\n')
  const buttons = drawButtons(actionMarkup)
  const slots: Record<string, string> = { ...values, actions: buttons }
  repeats.forEach((markup, index) => {
    slots['action_block_' + index] = drawButtons(markup)
  })
  // A pasted transactional template can supply just the message slot. Keep recipient links in that message.
  if (!repeats.length && !/{{\s*actions\s*}}/.test(layout)) {
    slots.body += buttons
  }
  if (!/{{\s*footer\s*}}/.test(layout)) {
    slots.body += values.footer
  }
  return renderEmailTemplate(layout, slots, allowed)
}

const serif = "Georgia,'Times New Roman',serif"
const heading = `<div style="font:700 11px/1.5 Arial,sans-serif;letter-spacing:1.9px;text-transform:uppercase">{{eyebrow}}</div>`
const cover = `<td width="100" align="right" style="padding-left:12px">
  {{#if artwork_url}}
  <img src="{{artwork_url}}" alt="" width="96" style="display:block;width:96px;max-width:100%;height:auto">
  {{else}}
  <table role="presentation" width="82" height="110" cellpadding="0" cellspacing="0" bgcolor="#fffdf7" style="border-left:4px solid {{accent}};border-bottom:3px solid {{edge}}">
    <tr><td valign="top" style="padding:12px 8px;color:{{accent_text}};font:italic 14px/1.25 ${serif}">{{title}}</td></tr>
  </table>
  {{/if}}
</td>`

export function defaultLayout(kind: LetterTemplate) {
  const newsletter = kind === 'newsletter'
  const title = `${heading}
    <h1 style="font:700 36px/1.13 ${serif};color:${newsletter ? '{{banner_text}}' : '#2b2630'};margin:12px 0 0">{{title}}</h1>
    {{#if subtitle}}<div style="font:italic 32px/1.15 ${serif};color:${newsletter ? '{{banner_text}}' : '{{accent_text}}'}">{{subtitle}}</div>{{/if}}`
  const hero = newsletter
    ? `<td align="center" bgcolor="{{banner_color}}" {{#if artwork_url}}background="{{artwork_url}}"{{/if}}
    style="background-color:{{banner_color}};background-size:cover;background-position:center;color:{{banner_text}}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td align="center" style="padding:44px 26px;color:{{banner_text}};{{#if artwork_url}}background-color:rgba(30,18,34,.48){{/if}}">${title}</td>
    </tr></table>
  </td>`
    : `<td bgcolor="{{pale}}" class="inset" style="padding:26px 36px;background:{{pale}};color:{{accent_text}}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td>${title}</td>${kind === 'download' ? '\n      ' + cover : ''}
    </tr></table>
  </td>`

  return `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:480px){.inset{padding:22px!important}.outside{padding:8px 0!important}h1{font-size:29px!important}}
    .message p{margin:0 0 16px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#f5f3f5;color:#2b2630;font:16px/1.6 Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:22px 10px">
      <table role="presentation" align="center" width="620" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:620px;background:white;border:1px solid #e6e1e6;border-radius:10px;overflow:hidden">
        <tr><td style="padding:15px 34px" align="${newsletter ? 'center' : 'left'}">
          {{#if brand_logo_url}}
          <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="46" style="display:block;width:auto;height:46px;max-width:180px;object-fit:contain">
          {{else}}
          <strong style="font:700 23px ${serif};color:{{accent_text}}">{{brand_name}}</strong>
          {{/if}}
        </td></tr>
        <tr>${hero}</tr>
        <tr><td class="inset message" style="padding:30px 36px;color:#332e37;font:16px/1.65 Arial,sans-serif">
          {{body}}
          {{#if actions}}<div style="margin:20px 0">
            {{#each actions}}
            ${actionMarkup}
            {{/each}}
          </div>{{/if}}
          <div style="padding-top:16px;color:#645c66">{{closing}}
            <div style="color:{{accent_text}};font:italic 28px/1.35 ${serif}">{{signature}}</div>
          </div>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" style="border-top:1px solid #e6e1e6;padding:14px 36px;color:#625b66;font:12px/1.55 Arial,sans-serif">
          {{appointment_details}}{{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`
}
