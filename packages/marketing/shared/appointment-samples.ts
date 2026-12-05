import { templateCopies, type TemplateContent } from './letter-design'

export const appointmentSamples = {
  nl: [
    {
      subject: 'Wat wil je uit ons gesprek halen?',
      body: '{{#if first_name}}Hoi {{first_name}},{{else}}Hoi,{{/if}}\n\nBinnenkort spreken we elkaar. Welke vraag wil je zeker bespreken? Schrijf hem alvast op en neem hem mee naar onze afspraak.'
    },
    {
      subject: 'Neem één moment uit je week mee',
      body: 'Denk eens terug aan een moment uit de afgelopen week dat je is bijgebleven. Wat gebeurde er en wat had je nodig? We kunnen ons gesprek daarmee beginnen.'
    },
    {
      subject: 'Morgen spreken we elkaar',
      body: 'Je afspraak staat gepland voor {{appointment_date}}. Pak je aantekeningen erbij en kies een rustige plek. [Bekijk je afspraak]({{appointment_url}}). Tot dan!'
    }
  ],
  en: [
    {
      subject: 'What would you like to get out of our conversation?',
      body: '{{#if first_name}}Hi {{first_name}},{{else}}Hi,{{/if}}\n\nWe will meet soon. What is the one question you would like us to discuss? Jot it down and bring it to our appointment.'
    },
    {
      subject: 'Bring one moment from your week',
      body: 'Think back to one moment from the past week that stayed with you. What happened, and what did you need? We can start our conversation there.'
    },
    {
      subject: 'See you tomorrow',
      body: 'Your appointment is on {{appointment_date}}. Have your notes to hand and find a quiet spot. [View your appointment]({{appointment_url}}). See you then!'
    }
  ]
} as const

// Stable identifiers let drafts refer to starter copy before an administrator customises it.
const starterIds = [
  'f4c101bd-0b90-456b-9dc8-d4af5306cf9a',
  '12abccae-9b04-4969-ade6-8c92268bf566',
  'a3a24d02-caaa-4ca2-9da2-a1a527407b7e'
]
export const appointmentStarters = starterIds.map((id, index) => ({
  id,
  kind: 'appointment' as const,
  revision: 1,
  copy: { en: appointmentSamples.en[index]!, nl: appointmentSamples.nl[index]!, format: 'markdown' as const }
}))

export const portalAppointmentStarterId = '5d047520-9ca4-4237-b3d4-0bdfa72ab8b3'
export function portalAppointmentStarter(content: TemplateContent) {
  return {
    id: portalAppointmentStarterId,
    kind: 'appointment' as const,
    revision: 1,
    copy: { ...templateCopies('appointment', content), format: 'markdown' as const }
  }
}
