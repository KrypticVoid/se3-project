import type { ThemePreference } from '~/lib/theme'
import { m } from '~/paraglide/messages.js'

export const THEME_LABELS: Record<ThemePreference, () => string> = { light: m.profile_theme_light, dark: m.profile_theme_dark, system: m.profile_theme_system }
