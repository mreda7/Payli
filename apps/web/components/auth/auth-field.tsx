import { useId } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface AuthFieldProps {
  name: string;
  label: string;
  type: 'text' | 'email' | 'password';
  autoComplete: string;
  placeholder?: string;
  help?: string;
  error?: string | undefined;
  value: string;
  onChange: (value: string) => void;
}

/** Label, input and help line; the error replaces the help and is announced with the input. */
export function AuthField({
  name,
  label,
  type,
  autoComplete,
  placeholder,
  help,
  error,
  value,
  onChange,
}: AuthFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? help;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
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
