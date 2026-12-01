/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set to "false" to leave the mock bank out (once a real bank API exists). */
  readonly VITE_MOCK_BANK?: string
  /** The same switch's old name, from when MSW served the mock bank. */
  readonly VITE_ENABLE_MSW?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
