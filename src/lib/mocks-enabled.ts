/** On in production too, as the mock bank is the bank for now; VITE_MOCK_BANK=false drops it. */
export const MOCKS_ENABLED = (import.meta.env.VITE_MOCK_BANK ?? import.meta.env.VITE_ENABLE_MSW) !== 'false'
