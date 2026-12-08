import { useTranslations } from 'next-intl';

import { passwordStrength } from '@/lib/password-strength';
import { cn } from '@/lib/utils';

const BAR_COLOUR = ['', 'bg-destructive', 'bg-warning', 'bg-primary', 'bg-success'] as const;
const LABEL = ['empty', 'weak', 'fair', 'good', 'strong'] as const;

/**
 * Four bars and a word under the sign-up password. The bars are decorative; the word is announced
 * politely as it changes, and the field's help or error stays its accessible description.
 */
export function PasswordStrengthMeter({ password }: { password: string }) {
  const t = useTranslations('auth.strength');
  const score = passwordStrength(password);
  return (
    <div className="flex items-center gap-3">
      <div className="grid flex-1 grid-cols-4 gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            className={cn(
              'h-0.5 rounded-full transition-colors',
              bar <= score ? BAR_COLOUR[score] : 'bg-input',
            )}
          />
        ))}
      </div>
      <span aria-live="polite" className="min-w-16 text-right text-xs text-muted-foreground">
        {t(LABEL[score])}
      </span>
    </div>
  );
}
