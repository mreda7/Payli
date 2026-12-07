/** Strength of a password typed at sign-up: 0 when empty, then 1 (weak) to 4 (strong). */
export type PasswordStrength = 0 | 1 | 2 | 3 | 4;

/**
 * Hint only: the sign-up schema alone decides what is accepted. One point for each of 8+
 * characters, 12+ characters, mixed case, and a digit with a symbol; never below 1 once typed.
 */
export function passwordStrength(password: string): PasswordStrength {
  if (password === '') return 0;
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;
  return Math.max(1, score) as PasswordStrength;
}
