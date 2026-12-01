// Plain values for the Profile components, kept out of the .tsx files so
// editing those hot-reloads them in place.

/** The Profile sections a phone opens one at a time (?view=), in the order the Profile home lists them. */
export const PROFILE_VIEWS = ['details', 'ai', 'appearance', 'security', 'data'] as const
export type ProfileViewName = (typeof PROFILE_VIEWS)[number]

export const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.')

/** What the signed-in device count says, in a few words. */
export const devicesText = (devices: number | null) =>
  devices === null ? 'Checking…' : devices === 1 ? 'Only this device' : `${devices} devices, including this one`
