/**
 * Validation Schemas - Barrel Export
 *
 * The two checks that code outside of this folder shares. Everything else is
 * imported from its own file, for example `@/lib/validations/board`.
 *
 * @example
 * import { isValidUrl, uuidSchema } from '@/lib/validations'
 */

export { uuidSchema } from './common'
export { isValidUrl } from './url'
