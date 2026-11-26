// Light / dark theme. The preference ('light', 'dark' or 'system') is kept in
// localStorage; the resolved theme is stamped on <html data-theme> by an inline
// script before first paint, so there's no flash of the wrong theme.

export type Theme = 'light' | 'dark'
export type ThemePreference = Theme | 'system'

export const THEME_KEY = 'orora.theme'

const THEME_COLORS: Record<Theme, string> = { light: '#ffffff', dark: '#131a30' }

/** Runs in <head> before the body paints. Keep it tiny and dependency-free. */
export const themeInitScript = `(function(){try{var p=localStorage.getItem('${THEME_KEY}');var d=p==='dark'||(p!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var t=d?'dark':'light';document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name=theme-color]');if(!m){m=document.createElement('meta');m.name='theme-color';document.head.appendChild(m)}m.setAttribute('content',t==='dark'?'${THEME_COLORS.dark}':'${THEME_COLORS.light}')}catch(e){document.documentElement.dataset.theme='light'}})()`

const listeners = new Set<() => void>()

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    return stored === 'light' || stored === 'dark' ? stored : 'system'
  } catch {
    return 'system'
  }
}

const systemTheme = (): Theme => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme])
  listeners.forEach((listener) => listener())
}

export const themeStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    // Follow the OS while the customer hasn't picked a theme themselves.
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onSystemChange = () => {
      if (readPreference() === 'system') apply(systemTheme())
    }
    media.addEventListener('change', onSystemChange)
    return () => {
      listeners.delete(listener)
      media.removeEventListener('change', onSystemChange)
    }
  },
  getSnapshot: (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'),
  /** The server can't know the theme; render nothing theme-specific until hydrated. */
  getServerSnapshot: (): Theme | null => null,
}

export function getThemePreference(): ThemePreference {
  return readPreference()
}

/** Pick light, dark, or follow the OS. */
export function setThemePreference(preference: ThemePreference) {
  try {
    if (preference === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, preference)
  } catch {
    // Storage blocked: the choice lasts until reload.
  }
  apply(preference === 'system' ? systemTheme() : preference)
}

export function setTheme(theme: Theme) {
  try {
    // Picking the theme the OS already uses goes back to following the OS.
    if (theme === systemTheme()) localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Storage blocked: the choice lasts until reload.
  }
  apply(theme)
}
