import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useProfile } from '@/features/auth/auth-context';
import { goShortcuts } from './shortcuts';

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex items-center gap-1">
      {keys.map((key, index) => (
        <span key={`${key}-${index}`} className="flex items-center gap-1">
          {index > 0 ? <span className="text-xs text-muted-foreground">then</span> : null}
          <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">{key}</kbd>
        </span>
      ))}
    </span>
  );
}

/** The "?" list: every keyboard shortcut this user can use. */
export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { capabilities } = useProfile();
  const rows = [
    { label: 'Open the command palette', keys: ['Ctrl K'] },
    { label: 'Show this list', keys: ['?'] },
    ...goShortcuts(capabilities).map((shortcut) => ({
      label: `Go to ${shortcut.label}`,
      keys: ['g', shortcut.key],
    })),
    ...(capabilities.includes('recon.manage')
      ? [
          { label: 'Next bank row on a statement', keys: ['j'] },
          { label: 'Previous bank row on a statement', keys: ['k'] },
        ]
      : []),
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>
          Shortcuts are off while you type in a field. On a Mac, use ⌘ instead of Ctrl.
        </DialogDescription>
        <ul className="divide-y text-sm">
          {rows.map((row) => (
            <li key={row.label} className="flex items-center justify-between gap-3 py-2">
              <span>{row.label}</span>
              <Keys keys={row.keys} />
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
