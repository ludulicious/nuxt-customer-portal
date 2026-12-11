import type { MarketingBadgeColor } from './badge-colors'
import type { LetterTemplate } from './letter-design'
import { letterPalette } from './letter-palette'
import { renderLayout, type LayoutAction, type LayoutValues } from './template-html'
import type { Locale } from './types'
import type { VisualStyleField } from './visual-styles'

export type VisualStyleThemeCategory = 'newsletter' | 'download' | 'personal' | 'announcement' | 'appointment'

export interface VisualStyleTheme {
  id: string
  category: VisualStyleThemeCategory
  baseLayout: LetterTemplate
  name: Record<Locale, string>
  description: Record<Locale, string>
  fields: Record<Locale, VisualStyleField[]>
  html: string
  sample: Record<
    Locale,
    {
      subject: string
      eyebrow: string
      title: string
      subtitle: string
      bodyHtml: string
      closing: string
      signature: string
      actionLabel?: string
      extras?: Record<string, string>
      appointmentDetails?: string
    }
  >
}

export function themeCategoryBadgeColor(category: VisualStyleThemeCategory): MarketingBadgeColor {
  switch (category) {
    case 'newsletter':
      return 'info'
    case 'download':
      return 'success'
    case 'personal':
      return 'primary'
    case 'announcement':
      return 'warning'
    case 'appointment':
      return 'secondary'
  }
}

const serif = "Georgia,'Times New Roman',serif"
const sans = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

const standardActionMarkup = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 10px">
  <tr><td bgcolor="{{accent}}" style="border-radius:7px">
    <a href="{{action_url}}" style="display:inline-block;padding:12px 22px;font:600 15px/1.3 ${sans};text-decoration:none;color:{{on_accent}}">{{action_label}}</a>
  </td></tr>
</table>`

const centeredActionMarkup = `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 10px">
  <tr><td bgcolor="{{accent}}" style="border-radius:999px">
    <a href="{{action_url}}" style="display:inline-block;padding:13px 28px;font:600 15px/1.3 ${sans};text-decoration:none;color:{{on_accent}}">{{action_label}}</a>
  </td></tr>
</table>`

const editorialHtml = `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:480px){.inset{padding:24px 20px!important}.outside{padding:10px 6px!important}h1{font-size:28px!important}}
    .message p{margin:0 0 16px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#f6f1ea;color:#27221f;font:16px/1.7 ${sans}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:28px 12px">
      <table role="presentation" align="center" width="620" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:620px;background:#ffffff;border:1px solid #e7dfd4;border-radius:6px;overflow:hidden">
        <tr><td align="center" style="padding:24px 36px 18px;border-bottom:1px solid #ece5db">
          {{#if brand_logo_url}}
          <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="42" style="display:block;width:auto;height:42px;max-width:180px;object-fit:contain;margin:0 auto">
          {{else}}
          <strong style="font:700 22px ${serif};letter-spacing:.4px;color:{{accent_text}}">{{brand_name}}</strong>
          {{/if}}
        </td></tr>
        <tr><td align="center" class="inset" style="padding:32px 42px 22px">
          {{#if eyebrow}}<div style="font:700 11px/1.4 ${sans};letter-spacing:2.2px;text-transform:uppercase;color:{{accent_text}}">{{eyebrow}}</div>{{/if}}
          <h1 style="font:700 34px/1.18 ${serif};color:#1f1a17;margin:10px 0 0">{{title}}</h1>
          {{#if subtitle}}<div style="font:italic 20px/1.4 ${serif};color:#6b6058;margin-top:8px">{{subtitle}}</div>{{/if}}
          <div style="width:48px;height:2px;background:{{accent}};margin:22px auto 0"></div>
        </td></tr>
        {{#if artwork_url}}
        <tr><td class="inset" style="padding:0 36px 24px">
          <img src="{{artwork_url}}" alt="" width="548" style="display:block;width:100%;height:auto;border-radius:6px">
        </td></tr>
        {{/if}}
        <tr><td class="inset message" style="padding:10px 42px 32px;color:#352e29;font:16px/1.75 ${sans}">
          {{body}}
          {{#if highlight_note}}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0">
            <tr><td bgcolor="{{pale}}" style="padding:18px 22px;background:{{pale}};border-left:3px solid {{accent}};border-radius:0 6px 6px 0;font:italic 16px/1.6 ${serif};color:#27221f">{{highlight_note}}</td></tr>
          </table>
          {{/if}}
          {{#if actions}}<div style="margin:24px 0 12px">
            {{#each actions}}
            ${standardActionMarkup}
            {{/each}}
          </div>{{/if}}
          <div style="padding-top:18px;border-top:1px solid #ece5db;margin-top:24px;color:#6b6058;font-size:15px">
            {{closing}}
            <div style="color:{{accent_text}};font:italic 27px/1.35 ${serif};margin-top:4px">{{signature}}</div>
          </div>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" bgcolor="#faf7f2" style="background:#faf7f2;border-top:1px solid #ece5db;padding:16px 42px;color:#786d64;font:12px/1.6 ${sans}">
          {{appointment_details}}{{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`

const modernStudioHtml = `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:480px){.inset{padding:22px 18px!important}.outside{padding:10px 6px!important}h1{font-size:25px!important}}
    .message p{margin:0 0 15px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#f1f5f9;color:#0f172a;font:15px/1.65 ${sans}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:28px 12px">
      <table role="presentation" align="center" width="600" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden">
        <tr><td bgcolor="{{accent}}" height="5" style="background:{{accent}};font-size:0;line-height:0">&nbsp;</td></tr>
        <tr><td class="inset" style="padding:22px 34px 16px;border-bottom:1px solid #f1f5f9">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td valign="middle">
              {{#if brand_logo_url}}
              <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="34" style="display:block;width:auto;height:34px;max-width:160px;object-fit:contain">
              {{else}}
              <strong style="font:700 18px ${sans};color:#0f172a;letter-spacing:-0.02em">{{brand_name}}</strong>
              {{/if}}
            </td>
            {{#if badge_text}}
            <td align="right" valign="middle">
              <span style="display:inline-block;padding:5px 11px;border-radius:999px;background:{{pale}};color:{{accent_text}};font:600 11px/1.2 ${sans};letter-spacing:.3px">{{badge_text}}</span>
            </td>
            {{/if}}
          </tr></table>
        </td></tr>
        <tr><td class="inset" style="padding:28px 34px 10px">
          <h1 style="font:700 28px/1.22 ${sans};letter-spacing:-0.025em;color:#0f172a;margin:0">{{title}}</h1>
          {{#if subtitle}}<p style="font:400 16px/1.5 ${sans};color:#475569;margin:10px 0 0">{{subtitle}}</p>{{/if}}
        </td></tr>
        {{#if artwork_url}}
        <tr><td class="inset" style="padding:14px 34px 12px">
          <img src="{{artwork_url}}" alt="" width="532" style="display:block;width:100%;height:auto;border-radius:10px;border:1px solid #e2e8f0">
        </td></tr>
        {{/if}}
        <tr><td class="inset message" style="padding:16px 34px 30px;color:#334155;font:15px/1.68 ${sans}">
          {{body}}
          {{#if actions}}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0">
            <tr><td bgcolor="{{pale}}" style="padding:18px 20px 8px;background:{{pale}};border-radius:10px">
              {{#each actions}}
              ${standardActionMarkup}
              {{/each}}
            </td></tr>
          </table>
          {{/if}}
          <div style="padding-top:16px;color:#64748b;font-size:14px">
            {{closing}}
            <div style="color:#0f172a;font:600 16px/1.4 ${sans};margin-top:4px">{{signature}}</div>
          </div>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" bgcolor="#f8fafc" style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 34px;color:#64748b;font:12px/1.55 ${sans}">
          {{appointment_details}}{{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`

const personalLetterHtml = `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:480px){.inset{padding:24px 20px!important}.outside{padding:8px 4px!important}h1{font-size:24px!important}}
    .message p{margin:0 0 16px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#faf8f5;color:#262321;font:16px/1.75 ${sans}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:24px 12px">
      <table role="presentation" align="center" width="580" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:580px;background:#ffffff;border:1px solid #ebe6df;border-radius:8px;overflow:hidden">
        <tr><td class="inset" style="padding:28px 38px 18px">
          {{#if brand_logo_url}}
          <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="34" style="display:block;width:auto;height:34px;max-width:160px;object-fit:contain">
          {{else}}
          <span style="font:600 15px ${serif};color:{{accent_text}}">{{brand_name}}</span>
          {{/if}}
          <div style="height:1px;background:#ece7e0;margin-top:18px"></div>
        </td></tr>
        <tr><td class="inset message" style="padding:8px 38px 32px;color:#2e2a27;font:16px/1.75 ${sans}">
          {{#if title}}<h1 style="font:600 26px/1.28 ${serif};color:#1f1c1a;margin:0 0 18px">{{title}}</h1>{{/if}}
          {{body}}
          {{#if actions}}<div style="margin:22px 0 12px">
            {{#each actions}}
            ${standardActionMarkup}
            {{/each}}
          </div>{{/if}}
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;padding-top:18px;border-top:1px solid #ece7e0;width:100%">
            <tr>
              {{#if sender_photo}}
              <td width="64" valign="middle" style="padding-right:14px">
                <img src="{{sender_photo}}" alt="{{signature}}" width="52" height="52" style="display:block;width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid {{pale}}">
              </td>
              {{/if}}
              <td valign="middle">
                {{#if closing}}<div style="color:#6c655e;font-size:14px">{{closing}}</div>{{/if}}
                <div style="color:{{accent_text}};font:italic 24px/1.3 ${serif};margin-top:2px">{{signature}}</div>
                {{#if sender_role}}<div style="color:#7c746c;font-size:13px;margin-top:2px">{{sender_role}}</div>{{/if}}
              </td>
            </tr>
          </table>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" style="border-top:1px solid #ece7e0;padding:16px 38px;color:#7c746c;font:12px/1.6 ${sans}">
          {{appointment_details}}{{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`

const boldHeroHtml = `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:480px){.inset{padding:24px 20px!important}.outside{padding:8px 4px!important}h1{font-size:29px!important}}
    .message p{margin:0 0 16px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#f3f1f5;color:#241e29;font:16px/1.65 ${sans}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:24px 10px">
      <table role="presentation" align="center" width="620" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:620px;background:#ffffff;border:1px solid #e6e0ea;border-radius:14px;overflow:hidden">
        <tr><td align="center" style="padding:18px 34px;background:#ffffff">
          {{#if brand_logo_url}}
          <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="40" style="display:block;width:auto;height:40px;max-width:180px;object-fit:contain;margin:0 auto">
          {{else}}
          <strong style="font:700 20px ${serif};color:{{accent_text}}">{{brand_name}}</strong>
          {{/if}}
        </td></tr>
        <tr><td align="center" bgcolor="{{banner_color}}" {{#if artwork_url}}background="{{artwork_url}}"{{/if}}
          style="background-color:{{banner_color}};background-size:cover;background-position:center;color:{{banner_text}}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td align="center" class="inset" style="padding:46px 34px;color:{{banner_text}};{{#if artwork_url}}background-color:rgba(20,14,26,.54){{/if}}">
              {{#if eyebrow}}<div style="display:inline-block;padding:5px 14px;border-radius:999px;background:rgba(255,255,255,.18);font:700 11px/1.3 ${sans};letter-spacing:1.6px;text-transform:uppercase;color:{{banner_text}}">{{eyebrow}}</div>{{/if}}
              <h1 style="font:700 36px/1.15 ${serif};color:{{banner_text}};margin:14px 0 0">{{title}}</h1>
              {{#if subtitle}}<p style="font:400 17px/1.5 ${sans};color:{{banner_text}};opacity:.92;margin:12px auto 0;max-width:460px">{{subtitle}}</p>{{/if}}
            </td>
          </tr></table>
        </td></tr>
        <tr><td class="inset message" style="padding:32px 38px;color:#332c38;font:16px/1.68 ${sans}">
          {{body}}
          {{#if actions}}<div style="margin:26px 0 14px;text-align:center">
            {{#each actions}}
            ${centeredActionMarkup}
            {{/each}}
          </div>{{/if}}
          <div style="padding-top:16px;color:#685f70">
            {{closing}}
            <div style="color:{{accent_text}};font:italic 26px/1.35 ${serif};margin-top:2px">{{signature}}</div>
          </div>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" bgcolor="{{pale}}" style="background:{{pale}};border-top:1px solid {{edge}};padding:16px 38px;color:#5c5363;font:12px/1.55 ${sans}">
          {{appointment_details}}{{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`

const guideShowcaseHtml = `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:480px){.inset{padding:22px 18px!important}.outside{padding:8px 4px!important}.cover-col{display:block!important;width:100%!important;padding:16px 0 0!important;text-align:left!important}h1{font-size:27px!important}}
    .message p{margin:0 0 16px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#f4f2f6;color:#27222c;font:16px/1.65 ${sans}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:24px 10px">
      <table role="presentation" align="center" width="620" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:620px;background:#ffffff;border:1px solid #e5e0e8;border-radius:12px;overflow:hidden">
        <tr><td class="inset" style="padding:18px 36px">
          {{#if brand_logo_url}}
          <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="38" style="display:block;width:auto;height:38px;max-width:170px;object-fit:contain">
          {{else}}
          <strong style="font:700 21px ${serif};color:{{accent_text}}">{{brand_name}}</strong>
          {{/if}}
        </td></tr>
        <tr><td bgcolor="{{pale}}" class="inset" style="padding:28px 36px;background:{{pale}};border-top:1px solid {{edge}};border-bottom:1px solid {{edge}}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td valign="middle">
              {{#if eyebrow}}<div style="display:inline-block;padding:4px 10px;border-radius:6px;background:#ffffff;border:1px solid {{edge}};font:700 11px/1.3 ${sans};letter-spacing:1.2px;text-transform:uppercase;color:{{accent_text}}">{{eyebrow}}</div>{{/if}}
              <h1 style="font:700 30px/1.16 ${serif};color:#211c26;margin:12px 0 0">{{title}}</h1>
              {{#if subtitle}}<div style="font:400 15px/1.5 ${sans};color:#574f5e;margin-top:8px">{{subtitle}}</div>{{/if}}
            </td>
            <td width="118" align="right" valign="middle" class="cover-col" style="padding-left:18px">
              {{#if artwork_url}}
              <img src="{{artwork_url}}" alt="" width="104" style="display:block;width:104px;max-width:100%;height:auto;border-radius:6px;border:1px solid {{edge}}">
              {{else}}
              <table role="presentation" width="92" height="122" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="border:1px solid {{edge}};border-left:5px solid {{accent}};border-radius:0 6px 6px 0">
                <tr><td valign="top" style="padding:14px 10px;color:{{accent_text}};font:italic 13px/1.3 ${serif}">{{title}}</td></tr>
              </table>
              {{/if}}
            </td>
          </tr></table>
        </td></tr>
        <tr><td class="inset message" style="padding:30px 36px;color:#332d38;font:16px/1.68 ${sans}">
          {{body}}
          {{#if actions}}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0">
            <tr><td bgcolor="#faf8fb" style="padding:20px 22px 10px;background:#faf8fb;border:1px dashed {{edge}};border-radius:10px">
              {{#each actions}}
              ${standardActionMarkup}
              {{/each}}
            </td></tr>
          </table>
          {{/if}}
          <div style="padding-top:14px;color:#675e6e">
            {{closing}}
            <div style="color:{{accent_text}};font:italic 26px/1.35 ${serif};margin-top:2px">{{signature}}</div>
          </div>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" style="border-top:1px solid #e5e0e8;padding:15px 36px;color:#686070;font:12px/1.55 ${sans}">
          {{appointment_details}}{{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`

const calmMinimalHtml = `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:480px){.inset{padding:22px 18px!important}.outside{padding:8px 4px!important}h1{font-size:24px!important}}
    .message p{margin:0 0 15px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#f8fafc;color:#1e293b;font:15px/1.7 ${sans}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:28px 12px">
      <table role="presentation" align="center" width="580" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:580px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
        <tr><td align="center" class="inset" style="padding:28px 36px 20px">
          {{#if brand_logo_url}}
          <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="36" style="display:block;width:auto;height:36px;max-width:160px;object-fit:contain;margin:0 auto">
          {{else}}
          <strong style="font:600 18px ${sans};color:#0f172a">{{brand_name}}</strong>
          {{/if}}
          <div style="width:36px;height:3px;border-radius:999px;background:{{accent}};margin:16px auto 0"></div>
        </td></tr>
        <tr><td class="inset" style="padding:4px 36px 14px;text-align:center">
          {{#if eyebrow}}<div style="font:600 11px/1.4 ${sans};letter-spacing:1.6px;text-transform:uppercase;color:{{accent_text}}">{{eyebrow}}</div>{{/if}}
          <h1 style="font:600 26px/1.25 ${sans};letter-spacing:-0.02em;color:#0f172a;margin:8px 0 0">{{title}}</h1>
          {{#if subtitle}}<p style="font:400 15px/1.5 ${sans};color:#64748b;margin:8px 0 0">{{subtitle}}</p>{{/if}}
        </td></tr>
        {{#if appointment_details}}
        <tr><td class="inset" style="padding:8px 36px 12px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr><td bgcolor="{{pale}}" style="padding:14px 18px;background:{{pale}};border-radius:8px;color:#1e293b;font:14px/1.55 ${sans}">{{appointment_details}}</td></tr>
          </table>
        </td></tr>
        {{/if}}
        <tr><td class="inset message" style="padding:14px 36px 30px;color:#334155;font:15px/1.7 ${sans}">
          {{body}}
          {{#if actions}}<div style="margin:22px 0 12px">
            {{#each actions}}
            ${standardActionMarkup}
            {{/each}}
          </div>{{/if}}
          <div style="padding-top:16px;color:#64748b;font-size:14px">
            {{closing}}
            <div style="color:{{accent_text}};font:600 16px/1.4 ${sans};margin-top:3px">{{signature}}</div>
          </div>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" style="border-top:1px solid #e2e8f0;padding:16px 36px;color:#64748b;font:12px/1.6 ${sans}">
          {{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`

const photoStoryHtml = `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:480px){.inset{padding:24px 20px!important}.outside{padding:8px 4px!important}h1{font-size:27px!important}}
    .message p{margin:0 0 16px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#f5f2ed;color:#27221e;font:16px/1.7 ${sans}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:26px 10px">
      <table role="presentation" align="center" width="620" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:620px;background:#ffffff;border:1px solid #e7e1d8;border-radius:12px;overflow:hidden">
        <tr><td align="center" style="padding:18px 36px;background:#ffffff">
          {{#if brand_logo_url}}
          <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="38" style="display:block;width:auto;height:38px;max-width:170px;object-fit:contain;margin:0 auto">
          {{else}}
          <strong style="font:700 20px ${serif};color:{{accent_text}}">{{brand_name}}</strong>
          {{/if}}
        </td></tr>
        {{#if artwork_url}}
        <tr><td style="padding:0;line-height:0">
          <img src="{{artwork_url}}" alt="" width="620" style="display:block;width:100%;height:auto;max-height:280px;object-fit:cover">
        </td></tr>
        {{/if}}
        <tr><td class="inset" style="padding:28px 40px 10px">
          {{#if eyebrow}}<div style="font:700 11px/1.4 ${sans};letter-spacing:2px;text-transform:uppercase;color:{{accent_text}}">{{eyebrow}}</div>{{/if}}
          <h1 style="font:700 32px/1.18 ${serif};color:#1e1a17;margin:10px 0 0">{{title}}</h1>
          {{#if subtitle}}<p style="font:400 16px/1.5 ${sans};color:#6b6259;margin:8px 0 0">{{subtitle}}</p>{{/if}}
        </td></tr>
        <tr><td class="inset message" style="padding:14px 40px 32px;color:#352f2a;font:16px/1.72 ${sans}">
          {{body}}
          {{#if actions}}<div style="margin:24px 0 12px">
            {{#each actions}}
            ${standardActionMarkup}
            {{/each}}
          </div>{{/if}}
          <div style="padding-top:18px;border-top:1px solid #eee8df;margin-top:22px;color:#6b6259;font-size:15px">
            {{closing}}
            <div style="color:{{accent_text}};font:italic 26px/1.35 ${serif};margin-top:3px">{{signature}}</div>
          </div>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" bgcolor="#faf8f4" style="background:#faf8f4;border-top:1px solid #eee8df;padding:15px 40px;color:#786f66;font:12px/1.55 ${sans}">
          {{appointment_details}}{{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`

const splitSpotlightHtml = `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:520px){.inset{padding:22px 18px!important}.outside{padding:8px 4px!important}.split-col{display:block!important;width:100%!important;padding:0!important}.split-img{margin-bottom:16px!important;width:100%!important;max-width:100%!important}h1{font-size:25px!important}}
    .message p{margin:0 0 16px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#f3f4f6;color:#1f2937;font:15px/1.68 ${sans}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:26px 10px">
      <table role="presentation" align="center" width="620" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:620px;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden">
        <tr><td class="inset" style="padding:18px 34px;border-bottom:1px solid #f1f5f9">
          {{#if brand_logo_url}}
          <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="34" style="display:block;width:auto;height:34px;max-width:160px;object-fit:contain">
          {{else}}
          <strong style="font:700 18px ${sans};color:{{accent_text}}">{{brand_name}}</strong>
          {{/if}}
        </td></tr>
        <tr><td bgcolor="{{pale}}" class="inset" style="padding:28px 34px;background:{{pale}};border-bottom:1px solid {{edge}}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            {{#if artwork_url}}
            <td width="196" valign="middle" class="split-col" style="padding-right:24px">
              <img src="{{artwork_url}}" alt="" width="196" class="split-img" style="display:block;width:196px;max-width:196px;height:196px;object-fit:cover;border-radius:10px;border:1px solid {{edge}}">
            </td>
            {{/if}}
            <td valign="middle" class="split-col">
              {{#if eyebrow}}<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#ffffff;color:{{accent_text}};font:700 11px/1.3 ${sans};letter-spacing:.8px;text-transform:uppercase;border:1px solid {{edge}}">{{eyebrow}}</span>{{/if}}
              <h1 style="font:700 26px/1.2 ${serif};color:#111827;margin:12px 0 0">{{title}}</h1>
              {{#if subtitle}}<p style="font:400 14px/1.55 ${sans};color:#4b5563;margin:10px 0 0">{{subtitle}}</p>{{/if}}
            </td>
          </tr></table>
        </td></tr>
        <tr><td class="inset message" style="padding:28px 34px;color:#374151;font:15px/1.7 ${sans}">
          {{body}}
          {{#if actions}}<div style="margin:22px 0 12px">
            {{#each actions}}
            ${standardActionMarkup}
            {{/each}}
          </div>{{/if}}
          <div style="padding-top:16px;color:#6b7280;font-size:14px">
            {{closing}}
            <div style="color:{{accent_text}};font:600 16px/1.4 ${sans};margin-top:3px">{{signature}}</div>
          </div>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" bgcolor="#f9fafb" style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:15px 34px;color:#6b7280;font:12px/1.55 ${sans}">
          {{appointment_details}}{{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`

const photoDigestHtml = `<!doctype html>
<html lang="{{locale}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{subject}}</title>
  <style>
    @media(max-width:480px){.inset{padding:22px 18px!important}.outside{padding:8px 4px!important}h1{font-size:25px!important}}
    .message p{margin:0 0 16px}.message a,.foot a{color:{{accent_text}};text-decoration:underline}
  </style>
</head>
<body style="margin:0;background:#f7f3ee;color:#2c2622;font:16px/1.72 ${sans}">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preheader}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:26px 10px">
      <table role="presentation" align="center" width="600" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e9e2d8;border-radius:14px;overflow:hidden">
        <tr><td class="inset" style="padding:22px 36px 14px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td valign="middle">
              {{#if brand_logo_url}}
              <img alt="{{brand_name}}" src="{{brand_logo_url}}" height="34" style="display:block;width:auto;height:34px;max-width:160px;object-fit:contain">
              {{else}}
              <strong style="font:700 18px ${serif};color:{{accent_text}}">{{brand_name}}</strong>
              {{/if}}
            </td>
            {{#if eyebrow}}
            <td align="right" valign="middle" style="font:600 11px/1.3 ${sans};letter-spacing:1.4px;text-transform:uppercase;color:#8a7f74">{{eyebrow}}</td>
            {{/if}}
          </tr></table>
        </td></tr>
        {{#if artwork_url}}
        <tr><td class="inset" style="padding:4px 36px 20px">
          <img src="{{artwork_url}}" alt="" width="528" style="display:block;width:100%;height:auto;max-height:240px;object-fit:cover;border-radius:10px">
        </td></tr>
        {{/if}}
        <tr><td class="inset message" style="padding:4px 36px 32px;color:#352e29;font:16px/1.74 ${sans}">
          <h1 style="font:700 28px/1.22 ${serif};color:#1f1a17;margin:0 0 8px">{{title}}</h1>
          {{#if subtitle}}<p style="font:italic 17px/1.45 ${serif};color:#756a60;margin:0 0 20px">{{subtitle}}</p>{{/if}}
          {{body}}
          {{#if actions}}<div style="margin:22px 0 12px">
            {{#each actions}}
            ${standardActionMarkup}
            {{/each}}
          </div>{{/if}}
          <div style="padding-top:16px;margin-top:20px;border-top:1px solid #efe9e0;color:#6e6359;font-size:15px">
            {{closing}}
            <div style="color:{{accent_text}};font:italic 26px/1.35 ${serif};margin-top:3px">{{signature}}</div>
          </div>
        </td></tr>
        {{#if footer}}
        <tr><td class="inset foot" bgcolor="#faf7f2" style="background:#faf7f2;border-top:1px solid #efe9e0;padding:15px 36px;color:#7a6f65;font:12px/1.55 ${sans}">
          {{appointment_details}}{{footer}}
        </td></tr>
        {{/if}}
      </table>
    </td>
  </tr></table>
</body></html>`

export const visualStyleThemes: VisualStyleTheme[] = [
  {
    id: 'photo-story',
    category: 'newsletter',
    baseLayout: 'newsletter',
    name: { en: 'Photo Journal', nl: 'Foto-nieuwsbrief' },
    description: {
      en: 'Edge-to-edge neutral header photo you can replace anytime, paired with a calm editorial reading layout.',
      nl: 'Breedbeeld neutrale headerfoto die je zelf kunt vervangen, gecombineerd met een rustige redactionele opmaak.'
    },
    fields: {
      en: [
        {
          key: 'artwork_url',
          type: 'image',
          label: 'Header photo',
          defaultValue: '/marketing/themes/workspace-calm.jpg'
        },
        { key: 'eyebrow', type: 'text', label: 'Issue label', defaultValue: 'Weekly notes' },
        { key: 'title', type: 'text', label: 'Email heading', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Subtitle', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Warm regards,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        {
          key: 'artwork_url',
          type: 'image',
          label: 'Headerfoto',
          defaultValue: '/marketing/themes/workspace-calm.jpg'
        },
        { key: 'eyebrow', type: 'text', label: 'Editielabel', defaultValue: 'Wekelijkse notities' },
        { key: 'title', type: 'text', label: 'Titel in de mail', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Ondertitel', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Warme groet,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: photoStoryHtml,
    sample: {
      en: {
        subject: 'Making space for deep work this month',
        eyebrow: 'Weekly notes',
        title: 'Making space for deep work',
        subtitle: 'Small environmental shifts that help you stay calm and focused.',
        bodyHtml:
          '<p>Hi Emma,</p><p>Your workspace sets the tone before you even write the first word. Here are two gentle habits to protect your best focus hours this week.</p>',
        closing: 'Warm regards,',
        signature: 'Your team',
        actionLabel: 'Read this week’s guide'
      },
      nl: {
        subject: 'Ruimte maken voor geconcentreerd werken',
        eyebrow: 'Wekelijkse notities',
        title: 'Ruimte maken voor focus',
        subtitle: 'Kleine aanpassingen in je werkritme voor meer rust en overzicht.',
        bodyHtml:
          '<p>Hoi Emma,</p><p>Je omgeving bepaalt al het tempo nog voordat je aan je dag begint. Hier zijn twee eenvoudige gewoontes om deze week rustig en gefocust te werken.</p>',
        closing: 'Warme groet,',
        signature: 'Jouw team',
        actionLabel: 'Lees de tips van deze week'
      }
    }
  },
  {
    id: 'photo-hero',
    category: 'announcement',
    baseLayout: 'newsletter',
    name: { en: 'Visual Event & Launch', nl: 'Lancering met sfeerfoto' },
    description: {
      en: 'Atmospheric hero background photo with crisp white centered headline and rounded CTA button — replace the photo with your own.',
      nl: 'Sfeervolle achtergrondfoto met heldere witte kop en opvallende knop — eenvoudig te vervangen door je eigen foto.'
    },
    fields: {
      en: [
        {
          key: 'artwork_url',
          type: 'image',
          label: 'Hero background photo',
          defaultValue: '/marketing/themes/botanical-hero.jpg'
        },
        { key: 'eyebrow', type: 'text', label: 'Announcement pill', defaultValue: 'Special invitation' },
        { key: 'title', type: 'text', label: 'Headline', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Subheadline', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Hope to see you there,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        {
          key: 'artwork_url',
          type: 'image',
          label: 'Achtergrondfoto header',
          defaultValue: '/marketing/themes/botanical-hero.jpg'
        },
        { key: 'eyebrow', type: 'text', label: 'Aankondigingslabel', defaultValue: 'Uitnodiging' },
        { key: 'title', type: 'text', label: 'Hoofdtitel', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Ondertitel', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Hopelijk tot dan,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: boldHeroHtml,
    sample: {
      en: {
        subject: 'You’re invited to our autumn workshop',
        eyebrow: 'Special invitation',
        title: 'An evening of calm planning',
        subtitle: 'Join our live small-group workshop and leave with a clear 90-day plan.',
        bodyHtml:
          '<p>Hi Emma,</p><p>We are hosting an intimate workshop next Thursday. Bring a notebook and your top goals — we will walk through the full framework step by step.</p>',
        closing: 'Hope to see you there,',
        signature: 'Your team',
        actionLabel: 'Save your seat'
      },
      nl: {
        subject: 'Uitnodiging voor onze najaarsworkshop',
        eyebrow: 'Uitnodiging',
        title: 'Een avond rustig vooruitplannen',
        subtitle: 'Doe mee aan onze kleine livesessie en ga naar huis met een helder plan.',
        bodyHtml:
          '<p>Hoi Emma,</p><p>Volgende donderdag organiseren we een kleinschalige workshop. Neem je notitieboek en belangrijkste doelen mee — we lopen alles stap voor stap samen door.</p>',
        closing: 'Hopelijk tot dan,',
        signature: 'Jouw team',
        actionLabel: 'Reserveer je plek'
      }
    }
  },
  {
    id: 'split-spotlight',
    category: 'newsletter',
    baseLayout: 'newsletter',
    name: { en: 'Split Feature Spotlight', nl: 'Uitgelicht naast foto' },
    description: {
      en: 'Side-by-side square studio photo and headline block for showcasing a service, story, or monthly highlight.',
      nl: 'Vierkante studiofoto naast de koptekst om een dienst, verhaal of maandelijks hoogtepunt uit te lichten.'
    },
    fields: {
      en: [
        {
          key: 'artwork_url',
          type: 'image',
          label: 'Feature photo',
          defaultValue: '/marketing/themes/studio-split.jpg'
        },
        { key: 'eyebrow', type: 'text', label: 'Spotlight badge', defaultValue: 'Featured' },
        { key: 'title', type: 'text', label: 'Email heading', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Short intro', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Best wishes,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        {
          key: 'artwork_url',
          type: 'image',
          label: 'Uitgelichte foto',
          defaultValue: '/marketing/themes/studio-split.jpg'
        },
        { key: 'eyebrow', type: 'text', label: 'Label', defaultValue: 'Uitgelicht' },
        { key: 'title', type: 'text', label: 'Titel in de mail', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Korte intro', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Vriendelijke groet,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: splitSpotlightHtml,
    sample: {
      en: {
        subject: 'Inside our new 1-on-1 studio sessions',
        eyebrow: 'Featured',
        title: 'Inside our new studio sessions',
        subtitle: 'A calmer space designed for focused conversations and clear next steps.',
        bodyHtml:
          '<p>Hi Emma,</p><p>We refreshed our sessions with a simpler structure and take-home reflection notes after every meeting. Explore how it works and pick a slot that fits your calendar.</p>',
        closing: 'Best wishes,',
        signature: 'Your team',
        actionLabel: 'Explore sessions'
      },
      nl: {
        subject: 'Een kijkje in onze nieuwe 1-op-1 sessies',
        eyebrow: 'Uitgelicht',
        title: 'Nieuwe opzet voor 1-op-1 sessies',
        subtitle: 'Een rustige setting voor goede gesprekken en heldere vervolgstappen.',
        bodyHtml:
          '<p>Hoi Emma,</p><p>We hebben onze sessies vernieuwd met een heldere structuur en korte terugbliknotities na elk gesprek. Bekijk hieronder hoe het werkt en kies een passend moment.</p>',
        closing: 'Vriendelijke groet,',
        signature: 'Jouw team',
        actionLabel: 'Bekijk de mogelijkheden'
      }
    }
  },
  {
    id: 'photo-guide',
    category: 'download',
    baseLayout: 'download',
    name: { en: 'Illustrated Workbook & Guide', nl: 'Werkboek & gids met omslag' },
    description: {
      en: 'Ready-made download layout featuring a neutral linen workbook cover you can swap with your own PDF cover.',
      nl: 'Kant-en-klare downloadmail met een neutrale linnen werkboekomslag die je eenvoudig vervangt door je eigen omslag.'
    },
    fields: {
      en: [
        {
          key: 'artwork_url',
          type: 'image',
          label: 'Cover image',
          defaultValue: '/marketing/themes/notebook-guide.jpg'
        },
        { key: 'eyebrow', type: 'text', label: 'Resource label', defaultValue: 'Free workbook' },
        { key: 'title', type: 'text', label: 'Guide title', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Short summary', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Enjoy reading,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        {
          key: 'artwork_url',
          type: 'image',
          label: 'Omslagafbeelding',
          defaultValue: '/marketing/themes/notebook-guide.jpg'
        },
        { key: 'eyebrow', type: 'text', label: 'Type download', defaultValue: 'Gratis werkboek' },
        { key: 'title', type: 'text', label: 'Titel van de gids', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Korte samenvatting', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Veel leesplezier,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: guideShowcaseHtml,
    sample: {
      en: {
        subject: 'Your printable reflection workbook is here',
        eyebrow: 'Free workbook',
        title: 'The quarterly reflection workbook',
        subtitle: 'Twenty calm prompts to review what worked and plan what comes next.',
        bodyHtml:
          '<p>Hi Emma,</p><p>Thank you for downloading the workbook! Use the button below to save your copy — you can print it out or fill it in on your tablet.</p>',
        closing: 'Enjoy reading,',
        signature: 'Your team',
        actionLabel: 'Download workbook (PDF)'
      },
      nl: {
        subject: 'Je printbare reflectiewerkboek staat klaar',
        eyebrow: 'Gratis werkboek',
        title: 'Het kwartaal-reflectiewerkboek',
        subtitle: 'Twintig rustige vragen om terug te blikken en je volgende stap te kiezen.',
        bodyHtml:
          '<p>Hoi Emma,</p><p>Bedankt voor je aanvraag! Klik op de knop hieronder om je exemplaar op te slaan — je kunt het printen of digitaal invullen.</p>',
        closing: 'Veel leesplezier,',
        signature: 'Jouw team',
        actionLabel: 'Download werkboek (PDF)'
      }
    }
  },
  {
    id: 'photo-digest',
    category: 'personal',
    baseLayout: 'newsletter',
    name: { en: 'Warm Coffee Digest', nl: 'Rustige weekbrief met foto' },
    description: {
      en: 'Cozy lifestyle photo framed inside an ivory card for approachable personal notes and weekly check-ins.',
      nl: 'Warme sfeerfoto ingelijst in een zachte kaart voor toegankelijke persoonlijke brieven en wekelijkse updates.'
    },
    fields: {
      en: [
        {
          key: 'artwork_url',
          type: 'image',
          label: 'Lifestyle photo',
          defaultValue: '/marketing/themes/warm-coffee.jpg'
        },
        { key: 'eyebrow', type: 'text', label: 'Small header note', defaultValue: 'Sunday note' },
        { key: 'title', type: 'text', label: 'Email heading', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Subtitle', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Warmly,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        { key: 'artwork_url', type: 'image', label: 'Sfeerfoto', defaultValue: '/marketing/themes/warm-coffee.jpg' },
        { key: 'eyebrow', type: 'text', label: 'Kort label', defaultValue: 'Zondagsbrief' },
        { key: 'title', type: 'text', label: 'Titel in de mail', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Ondertitel', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Hartelijke groet,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: photoDigestHtml,
    sample: {
      en: {
        subject: 'A quiet Sunday reset before Monday begins',
        eyebrow: 'Sunday note',
        title: 'A quiet Sunday reset',
        subtitle: 'Grab a warm cup and take five minutes for yourself.',
        bodyHtml:
          '<p>Hi Emma,</p><p>Before a busy week starts, I love opening a blank page and writing down just three things that would make Friday feel like a win. What is at the top of your list?</p>',
        closing: 'Warmly,',
        signature: 'Your host'
      },
      nl: {
        subject: 'Een rustige start voordat de week begint',
        eyebrow: 'Zondagsbrief',
        title: 'Een rustige start van je week',
        subtitle: 'Pak een kop koffie en neem vijf minuten voor jezelf.',
        bodyHtml:
          '<p>Hoi Emma,</p><p>Voordat een drukke week begint, open ik graag een lege pagina en schrijf ik drie dingen op die de week geslaagd maken. Wat staat er bovenaan jouw lijstje?</p>',
        closing: 'Hartelijke groet,',
        signature: 'Jouw begeleider'
      }
    }
  },
  {
    id: 'editorial',
    category: 'newsletter',
    baseLayout: 'newsletter',
    name: { en: 'Editorial Magazine', nl: 'Redactioneel magazine' },
    description: {
      en: 'Warm cream canvas, serif masthead, optional header photo, and a highlight quote box for thoughtful newsletters.',
      nl: 'Warme crèmekleurige achtergrond, klassieke kop, optionele headerfoto en een uitgelicht kader voor nieuwsbrieven.'
    },
    fields: {
      en: [
        { key: 'artwork_url', type: 'image', label: 'Header photo', defaultValue: null },
        { key: 'eyebrow', type: 'text', label: 'Edition label', defaultValue: 'Monthly edition' },
        { key: 'title', type: 'text', label: 'Email heading', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Subtitle', defaultValue: '' },
        { key: 'highlight_note', type: 'text', label: 'Highlight quote or tip', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Warm regards,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        { key: 'artwork_url', type: 'image', label: 'Headerfoto', defaultValue: null },
        { key: 'eyebrow', type: 'text', label: 'Editielabel', defaultValue: 'Maandelijkse editie' },
        { key: 'title', type: 'text', label: 'Titel in de mail', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Ondertitel', defaultValue: '' },
        { key: 'highlight_note', type: 'text', label: 'Uitgelicht citaat of tip', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Warme groet,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: editorialHtml,
    sample: {
      en: {
        subject: 'Three calm habits for a focused week',
        eyebrow: 'Monthly edition',
        title: 'Three calm habits for a focused week',
        subtitle: 'Practical ideas you can try in ten minutes',
        bodyHtml:
          '<p>Hi Emma,</p><p>A new month is a great moment to clear the noise and choose what truly deserves your attention. Here is one simple rhythm our clients keep coming back to.</p>',
        closing: 'Warm regards,',
        signature: 'Your team',
        actionLabel: 'Read the full notes',
        extras: {
          highlight_note: '“Start Monday with a single 25-minute block before opening your inbox.”'
        }
      },
      nl: {
        subject: 'Drie rustige gewoontes voor een gefocuste week',
        eyebrow: 'Maandelijkse editie',
        title: 'Drie rustige gewoontes voor een gefocuste week',
        subtitle: 'Praktische ideeën die je in tien minuten kunt toepassen',
        bodyHtml:
          '<p>Hoi Emma,</p><p>Een nieuwe maand is een fijn moment om ruimte te maken voor wat echt belangrijk is. Hieronder vind je één eenvoudig ritme waar klanten steeds naar terugkeren.</p>',
        closing: 'Warme groet,',
        signature: 'Jouw team',
        actionLabel: 'Lees de volledige notities',
        extras: {
          highlight_note: '“Begin de maandag met één rustig blok van 25 minuten voordat je je inbox opent.”'
        }
      }
    }
  },
  {
    id: 'modern-studio',
    category: 'newsletter',
    baseLayout: 'newsletter',
    name: { en: 'Modern Studio', nl: 'Modern & strak' },
    description: {
      en: 'Crisp sans-serif card with a top brand accent bar, category badge, optional feature image, and tinted button block.',
      nl: 'Strakke kaart met gekleurde bovenbalk, categorielabel, optionele afbeelding en overzichtelijk knoppenblok.'
    },
    fields: {
      en: [
        { key: 'badge_text', type: 'text', label: 'Category badge', defaultValue: 'Update' },
        { key: 'title', type: 'text', label: 'Email heading', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Intro line', defaultValue: '' },
        { key: 'artwork_url', type: 'image', label: 'Feature image', defaultValue: null },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Best,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        { key: 'badge_text', type: 'text', label: 'Categorielabel', defaultValue: 'Update' },
        { key: 'title', type: 'text', label: 'Titel in de mail', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Introductieregel', defaultValue: '' },
        { key: 'artwork_url', type: 'image', label: 'Uitgelichte afbeelding', defaultValue: null },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Met vriendelijke groet,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: modernStudioHtml,
    sample: {
      en: {
        subject: 'New workshops & spring availability',
        eyebrow: '',
        title: 'New workshops & spring availability',
        subtitle: 'A quick overview of what is open for booking this month.',
        bodyHtml:
          '<p>Hi Emma,</p><p>We just opened new spots for our spring sessions and added a fresh workbook inside your portal. Reserve a time that fits your schedule below.</p>',
        closing: 'Best,',
        signature: 'Your team',
        actionLabel: 'View open sessions',
        extras: { badge_text: 'Update' }
      },
      nl: {
        subject: 'Nieuwe workshops & beschikbaarheid dit voorjaar',
        eyebrow: '',
        title: 'Nieuwe workshops & beschikbaarheid dit voorjaar',
        subtitle: 'Een kort overzicht van wat er deze maand te boeken is.',
        bodyHtml:
          '<p>Hoi Emma,</p><p>We hebben nieuwe plekken geopend voor onze voorjaarssessies en een nieuw werkboek toegevoegd in je portaal. Kies hieronder een moment dat goed uitkomt.</p>',
        closing: 'Met vriendelijke groet,',
        signature: 'Jouw team',
        actionLabel: 'Bekijk beschikbare sessies',
        extras: { badge_text: 'Update' }
      }
    }
  },
  {
    id: 'personal-letter',
    category: 'personal',
    baseLayout: 'newsletter',
    name: { en: 'Personal Letter', nl: 'Persoonlijke brief' },
    description: {
      en: 'Intimate 1-on-1 letter look on warm ivory paper with an optional circular sender portrait and role in the sign-off.',
      nl: 'Persoonlijke 1-op-1 briefstijl op zacht papier met een optionele profielfoto en functietitel bij de ondertekening.'
    },
    fields: {
      en: [
        { key: 'title', type: 'text', label: 'Opening title', defaultValue: '' },
        { key: 'sender_photo', type: 'image', label: 'Sender portrait', defaultValue: null },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Warmly,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' },
        { key: 'sender_role', type: 'text', label: 'Role or tagline', defaultValue: '' }
      ],
      nl: [
        { key: 'title', type: 'text', label: 'Openingstitel', defaultValue: '' },
        { key: 'sender_photo', type: 'image', label: 'Profielfoto afzender', defaultValue: null },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Hartelijke groet,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' },
        { key: 'sender_role', type: 'text', label: 'Rol of subtitel', defaultValue: '' }
      ]
    },
    html: personalLetterHtml,
    sample: {
      en: {
        subject: 'A quick note before we begin',
        eyebrow: '',
        title: 'A quick note before we begin',
        subtitle: '',
        bodyHtml:
          '<p>Hi Emma,</p><p>Thank you for joining — I am genuinely glad you are here. Whenever you have a question or want to share what you are working on, simply hit reply and write to me directly.</p>',
        closing: 'Warmly,',
        signature: 'Your host',
        extras: { sender_role: 'Coach & Founder' }
      },
      nl: {
        subject: 'Even een persoonlijk berichtje vooraf',
        eyebrow: '',
        title: 'Even een persoonlijk berichtje vooraf',
        subtitle: '',
        bodyHtml:
          '<p>Hoi Emma,</p><p>Wat fijn dat je er bent. Heb je tussendoor een vraag of wil je iets delen waar je aan werkt? Beantwoord deze mail gerust — ik lees elk bericht persoonlijk.</p>',
        closing: 'Hartelijke groet,',
        signature: 'Jouw coach',
        extras: { sender_role: 'Coach & Oprichter' }
      }
    }
  },
  {
    id: 'bold-hero',
    category: 'announcement',
    baseLayout: 'newsletter',
    name: { en: 'Bold Announcement', nl: 'Krachtige aankondiging' },
    description: {
      en: 'High-impact branded hero header with optional background photo, centered headline, and prominent rounded CTA button.',
      nl: 'Opvallende gekleurde header met optionele achtergrondfoto, gecentreerde kop en prominente knop voor lanceringen.'
    },
    fields: {
      en: [
        { key: 'artwork_url', type: 'image', label: 'Hero background photo', defaultValue: null },
        { key: 'eyebrow', type: 'text', label: 'Announcement pill', defaultValue: 'Just launched' },
        { key: 'title', type: 'text', label: 'Headline', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Subheadline', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'See you there,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        { key: 'artwork_url', type: 'image', label: 'Achtergrondfoto header', defaultValue: null },
        { key: 'eyebrow', type: 'text', label: 'Aankondigingslabel', defaultValue: 'Nieuw' },
        { key: 'title', type: 'text', label: 'Hoofdtitel', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Ondertitel', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Tot snel,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: boldHeroHtml,
    sample: {
      en: {
        subject: 'Registration is now open',
        eyebrow: 'Just launched',
        title: 'Registration is now open',
        subtitle: 'Reserve your seat for our live interactive session next month.',
        bodyHtml:
          '<p>Hi Emma,</p><p>We are opening doors for a small group session with practical templates, live Q&amp;A, and personal feedback. Spots are limited so everyone gets dedicated time.</p>',
        closing: 'See you there,',
        signature: 'Your team',
        actionLabel: 'Claim your spot'
      },
      nl: {
        subject: 'De inschrijving is nu geopend',
        eyebrow: 'Nieuw',
        title: 'De inschrijving is nu geopend',
        subtitle: 'Reserveer jouw plek voor onze interactieve livesessie volgende maand.',
        bodyHtml:
          '<p>Hoi Emma,</p><p>We openen de deuren voor een kleine groepssessie met praktische sjablonen, live vragenronde en persoonlijke feedback. Er is beperkt plek zodat iedereen aandacht krijgt.</p>',
        closing: 'Tot snel,',
        signature: 'Jouw team',
        actionLabel: 'Reserveer je plek'
      }
    }
  },
  {
    id: 'guide-showcase',
    category: 'download',
    baseLayout: 'download',
    name: { en: 'Guide & Download', nl: 'Gids & download' },
    description: {
      en: 'Split header with a framed book or guide cover and a highlighted download box for lead magnets and free files.',
      nl: 'Gedeelde header met een ingelijste gids- of omslagafbeelding en een opvallend downloadkader voor gratis bestanden.'
    },
    fields: {
      en: [
        { key: 'artwork_url', type: 'image', label: 'Cover image', defaultValue: null },
        { key: 'eyebrow', type: 'text', label: 'Resource label', defaultValue: 'Free guide' },
        { key: 'title', type: 'text', label: 'Guide title', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Short summary', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Enjoy reading,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        { key: 'artwork_url', type: 'image', label: 'Omslagafbeelding', defaultValue: null },
        { key: 'eyebrow', type: 'text', label: 'Type download', defaultValue: 'Gratis gids' },
        { key: 'title', type: 'text', label: 'Titel van de gids', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Korte samenvatting', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Veel leesplezier,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: guideShowcaseHtml,
    sample: {
      en: {
        subject: 'Your planning guide is ready',
        eyebrow: 'Free guide',
        title: 'Your weekly planning guide',
        subtitle: 'A step-by-step checklist you can print or fill in digitally.',
        bodyHtml:
          '<p>Hi Emma,</p><p>Thanks for requesting the guide! Click the button below to download your copy right away and start with page one today.</p>',
        closing: 'Enjoy reading,',
        signature: 'Your team',
        actionLabel: 'Download the guide (PDF)'
      },
      nl: {
        subject: 'Je planningsgids staat voor je klaar',
        eyebrow: 'Gratis gids',
        title: 'Jouw wekelijkse planningsgids',
        subtitle: 'Een stap-voor-stap checklist om te printen of digitaal in te vullen.',
        bodyHtml:
          '<p>Hoi Emma,</p><p>Bedankt voor je aanvraag! Klik op de knop hieronder om je exemplaar direct te downloaden en vandaag al met pagina één te beginnen.</p>',
        closing: 'Veel leesplezier,',
        signature: 'Jouw team',
        actionLabel: 'Download de gids (PDF)'
      }
    }
  },
  {
    id: 'calm-minimal',
    category: 'appointment',
    baseLayout: 'appointment',
    name: { en: 'Calm Minimal', nl: 'Rustig & minimalistisch' },
    description: {
      en: 'Airy, uncluttered sheet with a subtle accent rule and highlighted details bar — ideal for appointment prep and calm reminders.',
      nl: 'Luchtige, rustige opmaak met subtiele accentlijn en uitgelicht detailkader — ideaal voor afspraakvoorbereiding en herinneringen.'
    },
    fields: {
      en: [
        { key: 'eyebrow', type: 'text', label: 'Small label', defaultValue: 'Upcoming appointment' },
        { key: 'title', type: 'text', label: 'Email heading', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Short summary', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: 'Looking forward to seeing you,' },
        { key: 'signature', type: 'text', label: 'Signature', defaultValue: '' }
      ],
      nl: [
        { key: 'eyebrow', type: 'text', label: 'Kort label', defaultValue: 'Komende afspraak' },
        { key: 'title', type: 'text', label: 'Titel in de mail', defaultValue: '' },
        { key: 'subtitle', type: 'text', label: 'Korte samenvatting', defaultValue: '' },
        { key: 'closing', type: 'text', label: 'Afsluiting', defaultValue: 'Ik kijk ernaar uit je te zien,' },
        { key: 'signature', type: 'text', label: 'Ondertekening', defaultValue: '' }
      ]
    },
    html: calmMinimalHtml,
    sample: {
      en: {
        subject: 'Preparing for your upcoming session',
        eyebrow: 'Upcoming appointment',
        title: 'Getting ready for our session',
        subtitle: 'Everything you need to feel prepared in two minutes.',
        bodyHtml:
          '<p>Hi Emma,</p><p>Our session is just around the corner. Take a quiet moment beforehand to jot down the one topic you would most like clarity on.</p>',
        closing: 'Looking forward to seeing you,',
        signature: 'Your host',
        actionLabel: 'View appointment details',
        appointmentDetails: '<strong>Introductory coaching session</strong><br>Thursday 14 May · 10:00 – 11:00'
      },
      nl: {
        subject: 'Voorbereiding op je komende sessie',
        eyebrow: 'Komende afspraak',
        title: 'Klaar voor onze sessie',
        subtitle: 'Alles wat handig is om in twee minuten door te nemen.',
        bodyHtml:
          '<p>Hoi Emma,</p><p>Onze afspraak komt eraan. Neem vooraf even een rustig moment om één onderwerp te noteren waar je het liefst helderheid over wilt.</p>',
        closing: 'Ik kijk ernaar uit je te zien,',
        signature: 'Jouw begeleider',
        actionLabel: 'Bekijk afspraakgegevens',
        appointmentDetails: '<strong>Kennismakingssessie</strong><br>Donderdag 14 mei · 10:00 – 11:00'
      }
    }
  }
]

export function findVisualStyleTheme(id: string | null | undefined): VisualStyleTheme | undefined {
  return id ? visualStyleThemes.find((theme) => theme.id === id) : undefined
}

export interface ThemePreviewBrand {
  name: string
  tagline?: string
  logoUrl?: string
  primaryColor?: string
}

export function renderVisualStyleThemePreview(
  theme: VisualStyleTheme,
  locale: Locale,
  brand: ThemePreviewBrand
): string {
  const accent = /^#[0-9a-f]{6}$/i.test(brand.primaryColor ?? '') ? brand.primaryColor! : '#5e3c6b'
  const palette = letterPalette(accent)
  const sample = theme.sample[locale]
  const footer =
    locale === 'nl'
      ? `<div style="margin:0 0 6px">${brand.name} · Voorbeeldadres 12</div><div style="margin:0"><a href="#preferences" style="color:${palette.text};text-decoration:underline">E-mailvoorkeuren beheren</a> &middot; <a href="#unsubscribe" style="color:${palette.text};text-decoration:underline">Afmelden</a></div>`
      : `<div style="margin:0 0 6px">${brand.name} · 12 Example Street</div><div style="margin:0"><a href="#preferences" style="color:${palette.text};text-decoration:underline">Manage preferences</a> &middot; <a href="#unsubscribe" style="color:${palette.text};text-decoration:underline">Unsubscribe</a></div>`

  const extraFieldDefaults: Record<string, string> = {}
  for (const field of theme.fields[locale]) {
    extraFieldDefaults[field.key] = field.defaultValue ?? ''
  }
  const hasHeroArt = Boolean(extraFieldDefaults.artwork_url)

  const values: Omit<LayoutValues, 'actions'> & Record<string, string> = {
    locale,
    subject: sample.subject,
    preheader: sample.subtitle || sample.subject,
    brand_name: brand.name,
    brand_tagline: brand.tagline ?? '',
    brand_primary_color: accent,
    brand_logo: brand.logoUrl ? `<img alt="${brand.name}" src="${brand.logoUrl}" height="42">` : brand.name,
    brand_logo_light: brand.logoUrl ?? '',
    brand_logo_dark: brand.logoUrl ?? '',
    brand_icon_light: brand.logoUrl ?? '',
    brand_icon_dark: brand.logoUrl ?? '',
    current_year: String(new Date().getFullYear()),
    brand_logo_url: brand.logoUrl ?? '',
    accent: palette.accent,
    accent_text: palette.text,
    on_accent: palette.onAccent,
    pale: palette.pale,
    edge: palette.edge,
    banner_color: hasHeroArt ? '#2b2430' : palette.accent,
    banner_text: hasHeroArt ? '#ffffff' : palette.onAccent,
    artwork_url: '',
    ...extraFieldDefaults,
    eyebrow: sample.eyebrow,
    title: sample.title,
    subtitle: sample.subtitle,
    body: sample.bodyHtml,
    closing: sample.closing,
    signature: sample.signature || brand.name,
    appointment_details: sample.appointmentDetails ?? '',
    footer,
    ...(sample.extras ?? {})
  }

  const actions: LayoutAction[] = sample.actionLabel
    ? [{ action_url: '#preview', action_label: sample.actionLabel }]
    : []

  return renderLayout(
    theme.html,
    values,
    actions,
    theme.fields[locale].map((field) => field.key)
  )
}
