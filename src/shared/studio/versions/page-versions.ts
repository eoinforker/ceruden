import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

/** Which place on the page an element is a version of. */
const PLACE_ATTRIBUTE = 'data-ceru-versions'
/** What that version is called. */
const NAME_ATTRIBUTE = 'data-ceru-version'
const MESSAGE_PREFIX = '__CERUDEN_VERSIONS__:'
const PAGE_KEY = '__cerudenVersions'
const MAX_PLACES = 3
const MAX_VERSIONS = 12
const MAX_NAME_CHARS = 60

export type PageVersions = { place: string; names: string[]; shown: string }

const Message = lazyZodSchema(() =>
  z.array(z.object({ place: z.string(), names: z.array(z.string()), shown: z.string() }))
)

export function readPageVersionsMessage(message: string): PageVersions[] | null {
  if (!message.startsWith(MESSAGE_PREFIX)) {
    return null
  }
  try {
    const parsed = Message.safeParse(JSON.parse(message.slice(MESSAGE_PREFIX.length)))
    return parsed.success ? parsed.data.slice(0, MAX_PLACES) : null
  } catch {
    return null
  }
}

/** Reports the versions in a page, shows one per place, and keeps that true as the page reloads itself. */
export function buildWatchPageVersionsScript(shown: Readonly<Record<string, string>>): string {
  return `(() => {
    const PLACE = '${PLACE_ATTRIBUTE}', NAME = '${NAME_ATTRIBUTE}';
    window.${PAGE_KEY}?.stop();
    const shown = ${JSON.stringify(shown)};
    const own = (key) => Object.prototype.hasOwnProperty.call(shown, key);
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim().slice(0, ${MAX_NAME_CHARS});
    const style = document.createElement('style');
    style.textContent = '[' + PLACE + '][hidden]{display:none!important}';
    let last = '';
    let queued = 0;
    const apply = () => {
      queued = 0;
      const places = new Map();
      for (const element of document.querySelectorAll('[' + PLACE + '][' + NAME + ']')) {
        const place = clean(element.getAttribute(PLACE));
        const name = clean(element.getAttribute(NAME));
        if (!place || !name) continue;
        if (!places.has(place)) places.set(place, []);
        places.get(place).push({ element, name });
      }
      const report = [];
      for (const [place, entries] of places) {
        const names = [...new Set(entries.map(({ name }) => name))].slice(0, ${MAX_VERSIONS});
        if (names.length < 2) continue;
        const first = entries.find(({ element }) => !element.hidden) || entries[0];
        const current = own(place) && names.includes(shown[place]) ? shown[place] : first.name;
        for (const { element, name } of entries) {
          if (element.hidden !== (name !== current)) element.hidden = name !== current;
        }
        report.push({ place, names, shown: current });
      }
      if (report.length && !style.isConnected) (document.head || document.documentElement).append(style);
      const text = JSON.stringify(report.slice(0, ${MAX_PLACES}));
      if (text !== last) {
        last = text;
        console.debug('${MESSAGE_PREFIX}' + text);
      }
    };
    const observer = new MutationObserver(() => {
      queued ||= setTimeout(apply, 60);
    });
    observer.observe(document, {
      subtree: true, childList: true, attributes: true, attributeFilter: [PLACE, NAME, 'hidden']
    });
    window.${PAGE_KEY} = {
      show(place, name) {
        shown[place] = name;
        apply();
        const element = [...document.querySelectorAll('[' + PLACE + ']')].find((item) => !item.hidden && clean(item.getAttribute(PLACE)) === place);
        const rect = element && element.getBoundingClientRect();
        if (rect && (rect.bottom < 0 || rect.top > innerHeight)) element.scrollIntoView({ block: 'center' });
      },
      stop() { clearTimeout(queued); observer.disconnect(); style.remove(); }
    };
    apply();
  })()`
}

export function buildShowPageVersionScript(place: string, name: string): string {
  return `window.${PAGE_KEY}?.show(${JSON.stringify(place)}, ${JSON.stringify(name)})`
}

export function buildStopPageVersionsScript(): string {
  return `(() => { window.${PAGE_KEY}?.stop(); delete window.${PAGE_KEY}; })()`
}

/** Asks an agent to write several takes on one element as real code, side by side. */
export function formatMakeVersionsBrief(request: {
  pageUrl: string
  selector: string
  label: string
  text: string
  count: number
  idea: string
}): string {
  const text = request.text.replaceAll(/\s+/g, ' ').trim().slice(0, 160)
  return [
    `Make ${request.count} new versions of one part of this page, as real code in the project, so I can flip between them in the preview.`,
    '',
    `- Page: ${request.pageUrl}`,
    `- Part: ${request.label} (\`${request.selector}\`)`,
    ...(text ? [`- It says: "${text}"`] : []),
    ...(request.idea.trim() ? [`- What I want: ${request.idea.trim()}`] : []),
    '',
    'How to write them:',
    '1. Keep the current one first and unchanged. Put each new version right after it, as a sibling.',
    `2. Give every one, the current one included, \`${PLACE_ATTRIBUTE}="<short name for this part>"\` (the same on all) and \`${NAME_ATTRIBUTE}="<name>"\`. Call the current one "Original" and the others one or two plain words that say what is different.`,
    '3. Put the `hidden` attribute on all but the current one, and check it really hides them: a `display` rule or class beats it. Ceruden shows one at a time.',
    '4. Make them really different in layout, emphasis or tone, not only colour. Use the components, tokens and copy the project already has, and keep every link and handler working.',
    '',
    'When they are in, list their names and stop. I will pick one.'
  ].join('\n')
}

/** Asks an agent to keep the version on screen and clear the rest away. */
export function formatKeepVersionBrief(versions: PageVersions, pageUrl: string): string {
  const others = versions.names.filter((name) => name !== versions.shown)
  return [
    `Keep the "${versions.shown}" version of "${versions.place}" on ${pageUrl}.`,
    '',
    `- Find the elements with \`${PLACE_ATTRIBUTE}="${versions.place}"\` in the project.`,
    `- Keep the one named "${versions.shown}" in place, and make sure it is not \`hidden\`.`,
    `- Delete the others (${others.map((name) => `"${name}"`).join(', ')}) and anything only they used.`,
    `- Remove \`${PLACE_ATTRIBUTE}\` and \`${NAME_ATTRIBUTE}\` from the one you keep.`
  ].join('\n')
}
