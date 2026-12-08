import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';

export type SsoProvider = 'google' | 'microsoft';

export interface SsoButtonsProps {
  /** Absent while single sign-on is not available: the buttons show, disabled. */
  onSelect?: ((provider: SsoProvider) => void) | undefined;
}

/** Google and Microsoft buttons, then the "or with your email" divider above the form. */
export function SsoButtons({ onSelect }: SsoButtonsProps) {
  const t = useTranslations('auth.sso');
  const disabled = !onSelect;
  const providers = [
    { key: 'google', label: t('google'), icon: <GoogleLogo /> },
    { key: 'microsoft', label: t('microsoft'), icon: <MicrosoftLogo /> },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-2 sm:grid-cols-2">
        {providers.map((provider) => (
          // The tooltip sits on the wrapper: a disabled button ignores the pointer.
          <span
            key={provider.key}
            className={disabled ? 'flex cursor-not-allowed' : 'flex'}
            title={disabled ? t('comingSoon') : undefined}
          >
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-10 w-full bg-card"
              disabled={disabled}
              onClick={() => onSelect?.(provider.key)}
            >
              {provider.icon}
              {provider.label}
            </Button>
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        {t('divider')}
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>
    </div>
  );
}

// Brand logos keep their own colours: the only raw colours allowed, by the brands' guidelines.
function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h5.9a5.05 5.05 0 0 1-2.2 3.3v2.75h3.55c2.08-1.92 3.25-4.74 3.25-8.08Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.75c-.98.66-2.24 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.12a6.6 6.6 0 0 1 0-4.24V7.04H2.18a11 11 0 0 0 0 9.92l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.96 10.96 0 0 0 12 1 11 11 0 0 0 2.18 7.04l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

function MicrosoftLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#F25022" d="M2 2h9.5v9.5H2z" />
      <path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z" />
      <path fill="#00A4EF" d="M2 12.5h9.5V22H2z" />
      <path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z" />
    </svg>
  );
}
