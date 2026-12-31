import type { CompileSettings } from '../shared/types.ts'
import { COMPILE_DEFAULTS } from '../shared/types.ts'
import { api } from './api.ts'

let std = COMPILE_DEFAULTS.std
/** The C++ standard from the settings, for what the STL sheet offers. */
export const cppStd = () => std
export const readStd = () => api<CompileSettings>('GET', 'compile').then(c => { std = c.std }, () => { /* the usual one stays */ })
