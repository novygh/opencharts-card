// Derived from ApexCharts Card v2.2.4 (83c226f56e5e284d92bab918cbab7879dc7f9809).
// Copyright (c) 2020 Jérôme Wiedemann. MIT — see docs/UPSTREAM-LICENSE.txt.
// OpenCharts modifications are documented in docs/GRAPHENTRY-PORT.md.
import { compress as lzStringCompress, decompress as lzStringDecompress } from 'lz-string';
export function compress(data: unknown): string {
  return lzStringCompress(JSON.stringify(data));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function decompress(data: unknown | undefined): any | undefined {
  if (data !== undefined && typeof data === 'string') {
    const dec = lzStringDecompress(data);
    return dec && JSON.parse(dec);
  }
  return data;
}

export function getMilli(hours: number): number {
  return hours * 60 ** 2 * 10 ** 3;
}

export function log(message: unknown): void {
  // eslint-disable-next-line no-console
  console.warn('opencharts-card: ', message);
}

