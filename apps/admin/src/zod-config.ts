// The admin panel's Content-Security-Policy forbids eval. Tell Zod not to probe for it
// (the probe is harmless but shows up as a CSP error in the console). This module is
// imported first in main.tsx, before any schema is defined.
import { z } from 'zod'

z.config({ jitless: true })
