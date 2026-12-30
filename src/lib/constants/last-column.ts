/**
 * What the user reads when the last column of a board is to be deleted.
 *
 * The board page offers no Delete Column for it. The refusal is for two tabs
 * that each delete one of two columns: the database function
 * `delete_status_list` lets one of them through. Thrown by
 * {@link deleteStatusList}, whose file may export Server Actions only.
 */
export const LAST_COLUMN_REFUSED = 'A board keeps its last column.'
