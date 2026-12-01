/** On in production too, as the mock API is the backend for now; VITE_ENABLE_MSW=false drops it. */
export const MOCKS_ENABLED = import.meta.env.VITE_ENABLE_MSW !== 'false'
