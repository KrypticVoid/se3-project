export type AiSorting =
  | { status: 'idle' }
  | { status: 'running'; asked: number }
  | { status: 'done'; sorted: number; unsure: number }
  | { status: 'failed'; message: string }
