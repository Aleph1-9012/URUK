import type { installSource } from './source';

export interface ConeEntry {
  show(): void;
  hide(): void;
  reset(): void;
  install(source: ReturnType<typeof installSource>, prefetch: (url: string) => void): void;
  arrivalScripts(): string[];
}

declare global {
  interface Window {
    urukConePixels?: { width: number; pixels: number };
    urukConeEntry?: ConeEntry;
    urukConeName?: string;
    urukConeParts?: string[];
    urukConeIntent?: string;
  }
}
