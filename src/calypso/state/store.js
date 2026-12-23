import { signal } from '@preact/signals-core';

// Shared state. Every view reads the selection from here.

// The selected float, or null. The map and the float's pop-up both use it.
export const selectedFloatId = signal(null);
