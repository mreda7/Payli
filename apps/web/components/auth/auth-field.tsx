import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface AuthFieldProps {
  name: string;
  label: string;
  type: 'text' | 'email' | 'password';
  autoComplete: string;
  placeholder?: string;
  /** Announced to assistive technologies; the form itself validates with Zod (`noValidate`). */
  required?: boolean;
  help?: string;
  error?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  /** Shown at the right of the label, such as a "Forgot password?" link. */
  labelAction?: ReactNode;
  /** Shown between the input and its help line, such as a strength meter. */
  children?: ReactNode;
}

/**
 * Label, input and help line; the error replaces the help and is announced with the input.
 * A password field gets a button to show or hide what was typed.
 */
export function AuthField({
  name,
  label,
  type,
  autoComplete,
  placeholder,
  required,
  help,
  error,
  value,
  onChange,
  labelAction,
  children,
}: AuthFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? help;
  const t = useTranslations('auth.field');
  const isPassword = type === 'password';
  const [visible, setVisible] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {labelAction}
      </div>
      <div className="relative">
        <Input
          id={id}
          name={name}
          type={isPassword && visible ? 'text' : type}
          className={cn('h-10 bg-card px-3', isPassword && 'pr-11')}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          aria-required={required ? true : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
        {isPassword ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute inset-y-0 right-1.5 my-auto text-muted-foreground"
            aria-label={t('showPassword')}
            aria-pressed={visible}
            onClick={() => {
              setVisible((current) => !current);
            }}
          >
            {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
        ) : null}
      </div>
      {children}
      {message ? (
        <p
          id={messageId}
          className={error ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
