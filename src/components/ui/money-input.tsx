import * as React from 'react';
import { cn } from '../../lib/utils';
import { formatInr, parseMoney } from '../../lib/money';

export interface MoneyInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  error?: boolean;
}

export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(
  ({ className, value, onChange, error, placeholder = '0.00', ...props }, ref) => {
    const [rawInput, setRawInput] = React.useState(value);
    const [isFocused, setIsFocused] = React.useState(false);

    React.useEffect(() => {
      if (!isFocused) {
        setRawInput(value);
      }
    }, [value, isFocused]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target.value;
      // Allow user to type decimal numbers up to 2 decimal places
      if (input === '' || /^(0|[1-9]\d*)?(\.\d{0,2})?$/.test(input)) {
        setRawInput(input);
        const parsed = parseMoney(input);
        if (parsed !== null) {
          onChange(parsed);
        } else if (input === '') {
          onChange('');
        }
      }
    };

    const handleBlur = () => {
      setIsFocused(false);
      const parsed = parseMoney(rawInput);
      if (parsed !== null) {
        onChange(parsed);
        setRawInput(parsed);
      } else if (rawInput === '') {
        onChange('');
        setRawInput('');
      } else {
        // Revert to valid value if current rawInput is invalid
        setRawInput(value);
      }
    };

    return (
      <div className="relative flex items-center">
        <span className="absolute left-3 text-muted-foreground text-sm font-semibold select-none pointer-events-none">
          ₹
        </span>
        <input
          type="text"
          inputMode="decimal"
          ref={ref}
          value={isFocused ? rawInput : (value ? formatInr(value).replace('₹', '').trim() : '')}
          onChange={handleChange}
          onFocus={() => setIsFocused(true)}
          onBlur={handleBlur}
          placeholder={placeholder}
          className={cn(
            'flex h-9 w-full rounded-md border border-input bg-transparent pl-8 pr-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 text-right font-mono',
            error && 'border-destructive focus-visible:ring-destructive',
            className
          )}
          {...props}
        />
      </div>
    );
  }
);
MoneyInput.displayName = 'MoneyInput';
