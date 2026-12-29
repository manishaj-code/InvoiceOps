import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel } from '@/components/ui/form';
import { NativeSelect } from '@/components/ui/native-select';
import { ROLE_VALUES } from '@/types/enums';
import type { Member } from '@/types/settings';
import { roleLabel } from '@/utils/role-label';
import { useCreateUser, useUpdateUser } from './api';
import {
  MIN_PASSWORD_LENGTH,
  createUserSchema,
  updateUserSchema,
  type CreateUserValues,
  type UpdateUserValues,
} from './schemas';
import { TextField } from '@/components/TextField';

function RoleField<T extends FieldValues>({
  control,
  disabled,
}: {
  control: Control<T>;
  disabled?: boolean;
}) {
  return (
    <FormField
      control={control}
      name={'role' as FieldPath<T>}
      render={({ field }) => (
        <FormItem>
          <FormLabel>Role</FormLabel>
          <FormControl>
            <NativeSelect {...field} disabled={disabled}>
              {ROLE_VALUES.map((role) => (
                <option key={role} value={role}>
                  {roleLabel(role)}
                </option>
              ))}
            </NativeSelect>
          </FormControl>
        </FormItem>
      )}
    />
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const create = useCreateUser();
  const form = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { email: '', name: '', role: 'ACCOUNTANT', password: '' },
  });
  const submit = form.handleSubmit((values) =>
    create.mutate(values, {
      onSuccess: () => {
        toast.success('User added');
        onDone();
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  return (
    <Form {...form}>
      <form className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
        <TextField control={form.control} name="name" label="Full name" />
        <TextField control={form.control} name="email" label="Email" type="email" />
        <RoleField control={form.control} />
        <TextField
          control={form.control}
          name="password"
          label="Initial password"
          type="password"
          autoComplete="new-password"
          description={`At least ${MIN_PASSWORD_LENGTH} characters. The user can change it from Profile.`}
        />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={create.isPending}>
            Create user
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

function EditForm({
  member,
  isSelf,
  onDone,
}: {
  member: Member;
  isSelf: boolean;
  onDone: () => void;
}) {
  const update = useUpdateUser(member.id);
  const form = useForm<UpdateUserValues>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: { name: member.name, role: member.role, isActive: member.isActive },
  });
  const submit = form.handleSubmit((values) =>
    // The API refuses a change to your own role or active state.
    update.mutate(isSelf ? { name: values.name } : values, {
      onSuccess: () => {
        toast.success('User updated');
        onDone();
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  return (
    <Form {...form}>
      <form className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
        <TextField control={form.control} name="name" label="Full name" />
        <RoleField control={form.control} disabled={isSelf} />
        <FormField
          control={form.control}
          name="isActive"
          render={({ field }) => (
            <FormItem className="flex items-center gap-2">
              <FormControl>
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={field.value}
                  disabled={isSelf}
                  onChange={(event) => field.onChange(event.target.checked)}
                />
              </FormControl>
              <FormLabel>Active (can sign in)</FormLabel>
            </FormItem>
          )}
        />
        <p className="text-xs text-muted-foreground">
          {isSelf
            ? 'You cannot change your own role or deactivate yourself.'
            : 'Inactive users cannot sign in.'}
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={update.isPending}>
            Save changes
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

export type UserDialogState = { mode: 'create' } | { mode: 'edit'; member: Member } | null;

export function UserDialog({
  state,
  currentUserId,
  onClose,
}: {
  state: UserDialogState;
  currentUserId: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      {state && (
        <DialogContent>
          <DialogTitle>{state.mode === 'create' ? 'Add user' : 'Edit user'}</DialogTitle>
          <DialogDescription>
            {state.mode === 'create' ? 'The user joins this organization.' : state.member.email}
          </DialogDescription>
          {state.mode === 'create' ? (
            <CreateForm onDone={onClose} />
          ) : (
            <EditForm
              member={state.member}
              isSelf={state.member.id === currentUserId}
              onDone={onClose}
            />
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}
