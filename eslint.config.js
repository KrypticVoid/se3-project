import js from '@eslint/js'
import paraglide from '@inlang/paraglide-js/eslint'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Text in JSX, in the attributes that carry words, and in literals rendered as children.
const COPY_MESSAGE = 'Words go in messages/en.json; render them with messages.key() (CONTRIBUTING.md, "Writing copy").'
const COPY_ATTRIBUTE = 'JSXAttribute[name.name=/^(aria-label|aria-description|aria-valuetext|aria-roledescription|alt|title|placeholder|label|hint|description|intro|heading|cancelLabel|confirmLabel)$/]'
const INLINE_COPY = [
  'JSXText[value=/[A-Za-z]/]',
  `${COPY_ATTRIBUTE} > Literal[value=/[A-Za-z]/]`,
  ...[`${COPY_ATTRIBUTE} > JSXExpressionContainer`, ':matches(JSXElement, JSXFragment) > JSXExpressionContainer'].flatMap((at) => [
    `${at} > Literal[value=/[A-Za-z]/]`,
    `${at} > ConditionalExpression > Literal.consequent[value=/[A-Za-z]/]`,
    `${at} > ConditionalExpression > Literal.alternate[value=/[A-Za-z]/]`,
    `${at} > LogicalExpression > Literal.right[value=/[A-Za-z]/]`,
    `${at} > TemplateLiteral > TemplateElement[value.raw=/[A-Za-z]/]`,
  ]),
].map((selector) => ({ selector, message: COPY_MESSAGE }))

export default tseslint.config(
  // floorplan/ is a separate tool; .claude/ holds Claude Code's files; src/paraglide is compiled from messages/.
  { ignores: ['.output/**', '.nitro/**', '.tanstack/**', '.claude/**', 'floorplan/**', 'node_modules/**', 'public/**', 'src/routeTree.gen.ts', 'src/paraglide/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks, paraglide },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      // messages[key] keeps every message in the bundle; pick from an explicit map of messages instead.
      'paraglide/no-dynamic-message-access': 'error',
      // Say what happens when a value is missing (a guard, ?. or ??) instead of asserting it's there.
      '@typescript-eslint/no-non-null-assertion': 'error',
      // A leading underscore marks an argument or binding that's unused on purpose.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      // Money is written with non-breaking spaces (R 1 234,56) on purpose.
      'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true, skipRegExps: true, skipComments: true, skipJSXText: true }],
      // Focus moves on purpose (into a dialog, to the next step's field), never on page load.
      'jsx-a11y/no-autofocus': 'off',
      // Containers handle arrow keys (lists, tabs, charts); what takes focus inside are real controls.
      'jsx-a11y/no-noninteractive-element-interactions': 'off',
      // A chart is one focusable group that reads out each value with the arrow keys.
      'jsx-a11y/no-noninteractive-tabindex': ['error', { roles: ['group', 'tabpanel'], tags: [] }],
      // Rows with a Switch are labels around it, so the whole row toggles it.
      'jsx-a11y/label-has-associated-control': ['error', { controlComponents: ['Switch'], depth: 3 }],
    },
  },
  {
    // Words a person sees live in messages/en.json (CONTRIBUTING.md, "Writing copy"), not inline in JSX.
    files: ['src/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...INLINE_COPY] },
  },
  {
    // Bodies go through readBody or readBodyBytes (body.server.ts), which stop at a size limit; these don't.
    files: ['src/server/**/*.ts', 'src/routes/api/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.object.name=/^(request|req)$/][callee.property.name=/^(arrayBuffer|blob|formData|json|text|bytes)$/]",
          message: 'Read request bodies with readBody or readBodyBytes from body.server.ts, which stop at a size limit.',
        },
      ],
    },
  },
  {
    // Tests read loosely shaped responses and assert values exist before using them.
    files: ['**/*.test.ts', '**/*.test.tsx', 'src/server/*.testing.ts', 'e2e/**'],
    rules: { '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-non-null-assertion': 'off' },
  },
)
