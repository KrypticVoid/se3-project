import type { ThemePreference } from '~/lib/theme'
import * as messages from '~/paraglide/messages.js'

export const THEME_LABELS: Record<ThemePreference, () => string> = { light: messages.profile_theme_light, dark: messages.profile_theme_dark, system: messages.profile_theme_system }
