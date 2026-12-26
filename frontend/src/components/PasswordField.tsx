import { useId, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> {
  label: string;
  error?: string;
  hint?: ReactNode;
}

/** Password input with a Show/Hide toggle and a Caps Lock warning. */
export function PasswordField({ label, error, hint, id, ...input }: Props) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  const checkCaps = (event: KeyboardEvent<HTMLInputElement>) =>
    setCapsLock(event.getModifierState('CapsLock'));

  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <span className="input-wrap">
        <Icon name="lock" />
        <input
          {...input}
          id={inputId}
          className="input has-icon has-action"
          type={visible ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={[error ? errorId : '', hint ? hintId : ''].filter(Boolean).join(' ') || undefined}
          onKeyDown={checkCaps}
          onKeyUp={checkCaps}
          onBlur={(event) => {
            setCapsLock(false);
            input.onBlur?.(event);
          }}
          spellCheck={false}
          autoCapitalize="none"
        />
        <button
          type="button"
          className="input-action"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-label={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </span>
      <span className="caps-warning" role="status" aria-live="polite">
        {capsLock ? 'Caps Lock is on' : null}
      </span>
      {hint ? <span id={hintId}>{hint}</span> : null}
      {error ? (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
