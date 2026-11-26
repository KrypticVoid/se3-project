/**
 * True when the MSW mock API runs in the browser. The backend is mocked, so it
 * runs in development and in production builds alike. Once a real API exists,
 * build with VITE_ENABLE_MSW=false to leave the mock out entirely.
 */
export const mocksEnabled = import.meta.env.VITE_ENABLE_MSW !== 'false'
