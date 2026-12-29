import { Eye, EyeOff } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import type { Control, FieldPath, FieldValues } from 'react-hook-form';
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';

/** A password input bound to a react-hook-form field, with a show/hide toggle. */
export function PasswordField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  ...input
}: {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  description?: string;
} & Omit<ComponentProps<'input'>, 'name' | 'type'>) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <div className="relative">
            <FormControl>
              <Input {...input} {...field} type={visible ? 'text' : 'password'} className="pr-10" />
            </FormControl>
            <button
              type="button"
              onClick={() => setVisible((current) => !current)}
              aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
              aria-pressed={visible}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Icon className="size-4" aria-hidden="true" />
            </button>
          </div>
          {description && <FormDescription>{description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
