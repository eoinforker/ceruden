// The pages people see in a browser. They carry no scripts, and none of them is ever cached.
import { PLANS, type PlanId } from './plans'

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'content-security-policy':
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
}

const STYLE = `*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4efe4;color:#14181c;font:17px/1.5 system-ui,sans-serif}main{width:min(720px,100%);padding:32px 20px}h1{font-size:clamp(28px,5vw,38px);line-height:1.12;letter-spacing:-.02em;margin:0 0 10px;text-wrap:balance}p{margin:0;color:#50565c;max-width:46ch}.button{display:inline-block;margin-top:24px;padding:12px 22px;border-radius:12px;background:#0b6699;color:#fff;font-weight:600;text-decoration:none}.button:focus-visible{outline:3px solid #14181c;outline-offset:3px}.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin:28px 0 20px}.plan{background:#fff;border-radius:20px;padding:26px;display:flex;flex-direction:column}h2{font-size:18px;margin:0}.price{font-size:40px;font-weight:650;letter-spacing:-.03em;color:#14181c;margin:6px 0 14px}.price span{font-size:16px;font-weight:400;letter-spacing:0;color:#50565c}ul{list-style:none;margin:0;padding:0;color:#50565c;flex:1}li{padding:7px 0;border-top:1px solid #ece6d9}.plan .button{text-align:center}.small{font-size:14px;max-width:none}`

function page(title: string, content: string, head = ''): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title} | Ceruden</title>${head}<style>${STYLE}</style></head><body><main><h1>${title}</h1>${content}</main></body></html>`,
    { headers: PAGE_HEADERS }
  )
}

export function renderSignedInPage(deepLink: string): Response {
  const href = deepLink.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  return page(
    'You’re all set',
    `<p>Ceruden should open by itself. If it doesn’t, use the button.</p><a class="button" href="${href}">Open Ceruden</a>`,
    `<meta http-equiv="refresh" content="0;url=${href}">`
  )
}

export function renderPlansPage(link: string, handle: string, hasTeam: boolean): Response {
  const card = (id: PlanId, name: string): string => {
    const { dollars, includedSeconds, maxOn } = PLANS[id]
    const hours = includedSeconds / 3600
    return `<section class="plan"><h2>${name}</h2><p class="price">$${dollars}<span>${id === 'team' ? ' a person, a month' : ' a month'}</span></p><ul><li>${hours} working hours${id === 'team' ? ' a person' : ''} on 4 cores and 8 GB, or ${(hours * 2).toLocaleString('en-US')} on 2 cores and 4 GB</li><li>${id === 'team' ? 'Everyone’s hours go in one pool' : 'Sleeps half an hour after your agents finish'}</li><li>${maxOn} computers working at once${id === 'team' ? ' each' : ''}</li><li>Use it for work</li></ul><a class="button" href="/plans/${link}/${id}">Choose ${name}</a></section>`
  }
  return page(
    'Pick a plan to start your computer',
    `<p>Signed in as @${escapeText(handle)}. Bring your own Claude or ChatGPT plan. Never an extra charge: if your hours run out, your computers sleep until the next month or until you add more.</p><div class="plans">${card('cloud', 'Cloud')}${card('pro', 'Pro')}${hasTeam ? card('team', 'Team') : ''}</div><p class="small">Paid by card through Stripe. It renews each month until you cancel.</p>`
  )
}

export function renderStillPayingPage(): Response {
  return page(
    'Confirming your payment',
    '<p>This usually takes a few seconds. This page checks again by itself.</p>',
    '<meta http-equiv="refresh" content="4">'
  )
}

export function renderNotOpenPage(handle: string): Response {
  return page(
    'Not open to you yet',
    `<p>Ceruden Cloud is letting people in a few at a time, and @${escapeText(handle)} isn’t on the list yet. Nothing was charged.</p><a class="button" href="https://ceruden.com/pricing#founding">Join the list</a>`
  )
}

export function renderExpiredPage(): Response {
  return page(
    'This link has expired',
    '<p>Go back to Ceruden and choose Cloud computer again. If you already paid, you won’t be asked to pay twice.</p>'
  )
}

export function renderBillingClosedPage(): Response {
  return page('You can close this page', '<p>Any changes to your plan show up in Ceruden.</p>')
}

function escapeText(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
}
