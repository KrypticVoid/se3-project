/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set to "false" to leave the MSW mock API out (once a real backend exists). */
  readonly VITE_ENABLE_MSW?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
