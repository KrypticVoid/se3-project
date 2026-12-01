export const AUTH_MODES = ['signin', 'signup', 'recover'] as const
export type AuthMode = (typeof AUTH_MODES)[number]
