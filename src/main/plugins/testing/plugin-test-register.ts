/** `node --import ceruden-test-register.mjs`: installs the plugin test hooks shipped beside it. */
import { register } from 'node:module'

register('./ceruden-test-hooks.mjs', import.meta.url)
