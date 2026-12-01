// Seeded at start-up unless ORORA_DEMO_ACCOUNT=false. Anyone can sign in, so its key is public:
// never put anything real in it. It can't be renamed, re-passworded or closed.
export const DEMO_CREDENTIALS = {
  name: 'Ada Demo',
  email: 'demo@orora.test',
  password: 'orora-demo-1',
} as const
