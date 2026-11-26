// Plain constants only, so UI code can import them without pulling in the mock API.

/** Seeded account that always exists in the mock database. */
export const DEMO_CREDENTIALS = {
  name: 'Ada Demo',
  email: 'demo@orora.test',
  password: 'orora-demo-1',
} as const
