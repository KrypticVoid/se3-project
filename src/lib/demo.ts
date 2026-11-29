// The public demo account. Plain constants, so UI code and the server can both use them.

/**
 * Created on the server at start-up unless ORORA_DEMO_ACCOUNT=false. Anyone can
 * sign in to it, so its key is effectively public: each device's demo data is
 * still kept apart (it never leaves the device), but don't put anything real in it.
 * It can't be renamed, re-passworded or closed.
 */
export const DEMO_CREDENTIALS = {
  name: 'Ada Demo',
  email: 'demo@orora.test',
  password: 'orora-demo-1',
} as const
