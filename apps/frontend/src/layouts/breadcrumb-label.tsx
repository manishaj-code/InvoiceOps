/** Lets a detail page tell the top bar what it is called (invoice number, vendor name…). */
import { createContext, useContext, useEffect, type ReactNode } from 'react';

type Setter = (label: string | null) => void;

const LabelContext = createContext<Setter>(() => undefined);

export function BreadcrumbLabelProvider({
  onChange,
  children,
}: {
  onChange: Setter;
  children: ReactNode;
}) {
  return <LabelContext.Provider value={onChange}>{children}</LabelContext.Provider>;
}

/** Call with the entity name once it is known; the label clears when the page unmounts. */
export function useBreadcrumbLabel(label: string | null | undefined) {
  const set = useContext(LabelContext);
  useEffect(() => {
    set(label ?? null);
    return () => set(null);
  }, [label, set]);
}
