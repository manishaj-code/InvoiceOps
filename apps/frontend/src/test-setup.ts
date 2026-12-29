import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// A first render can exceed the 1s default when test files run in parallel,
// more so now that each screen is loaded on demand.
configure({ asyncUtilTimeout: 12_000 });

afterEach(cleanup);
