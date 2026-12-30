/**
 * Keeps password managers and the browser's memory out of a text input that
 * holds no name and no secret. Spread on the inputs of {@link V1PlanDialog}
 * and {@link SetWebsiteDialog}.
 *
 * @example
 * <Input type="url" {...NO_AUTOFILL_PROPS} />
 */
export const NO_AUTOFILL_PROPS = {
  autoComplete: 'off',
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-form-type': 'other',
} as const
