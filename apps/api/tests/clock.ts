import { vi } from 'vitest';

// Every test file starts at the same moment, so none can pass or fail because of the day it runs on or a midnight it runs through.
// Only Date is replaced and it keeps moving; the database keeps its own clock. TEST_NOW tries another moment.
vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(process.env.TEST_NOW ?? '2027-01-15T17:00:00Z'), shouldAdvanceTime: true });
