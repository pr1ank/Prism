import type { ThemeName } from '../../types.js';
export interface Theme {
  name: string;
  background: string;
  foreground: string;
  muted: string;
  accent: string;
  secondary: string;
  surface: string;
  line: string;
  font: string;
}
export const themeRegistry: Record<ThemeName, Theme> = {
  dark: {
    name: 'Dark Technology',
    background: '10111A',
    foreground: 'F4F3FF',
    muted: 'B5B4CA',
    accent: 'A78BFA',
    secondary: '60A5FA',
    surface: '1C1D2C',
    line: '38384D',
    font: 'Arial',
  },
  minimal: {
    name: 'Modern Minimal',
    background: 'FAFAFC',
    foreground: '171824',
    muted: '575969',
    accent: '6D28D9',
    secondary: '2563EB',
    surface: 'F0EEF7',
    line: 'DCDCE8',
    font: 'Arial',
  },
  startup: {
    name: 'Startup Investor',
    background: 'FCFAF7',
    foreground: '222137',
    muted: '666174',
    accent: '7346C8',
    secondary: '246D8F',
    surface: 'F0EBF8',
    line: 'DDD5E8',
    font: 'Arial',
  },
  corporate: {
    name: 'Corporate Professional',
    background: 'FFFFFF',
    foreground: '142B49',
    muted: '52637A',
    accent: '244E91',
    secondary: '087F8C',
    surface: 'EDF2F8',
    line: 'CED9E6',
    font: 'Arial',
  },
  academic: {
    name: 'Academic Clean',
    background: 'FFFFFF',
    foreground: '252C38',
    muted: '596371',
    accent: '4B45A1',
    secondary: '277D79',
    surface: 'F2F3F7',
    line: 'DADDE5',
    font: 'Arial',
  },
};
