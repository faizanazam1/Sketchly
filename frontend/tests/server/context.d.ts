import 'vitest'

declare module 'vitest' {
  export interface ProvidedContext {
    /** Path of the JSON file describing the running test server (see support.ts). */
    stateFile: string
  }
}
