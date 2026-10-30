Server-only boundary. Put `createServerFn` definitions here (e.g. `branches.functions.ts`) and
DB/secret access in `*.server.ts` files — Start strips server fn bodies from the client bundle,
and `@tanstack/react-start/server-only` makes accidental client imports fail at build time.
