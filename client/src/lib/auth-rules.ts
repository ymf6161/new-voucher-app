/**
 * Minimum password length (UK NCSC guidance favours long passwords over
 * complexity rules). Set the same minimum in Supabase: Authentication ->
 * Providers -> Email -> Minimum password length, which is what really
 * enforces it.
 */
export const MIN_PASSWORD_LENGTH = 10;
