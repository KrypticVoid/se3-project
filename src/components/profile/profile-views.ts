/** The Profile sections a phone opens one at a time (?view=), in the order the Profile home lists them. */
export const PROFILE_VIEWS = ['details', 'ai', 'appearance', 'security', 'data'] as const
export type ProfileViewName = (typeof PROFILE_VIEWS)[number]
