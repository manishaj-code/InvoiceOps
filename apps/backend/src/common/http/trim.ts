/** class-transformer callback: surrounding space never counts as content. */
export const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
