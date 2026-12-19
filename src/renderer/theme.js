// The one colour scheme of the app (D-045, docs/design/colors.md): indigo for every primary
// action and selection, slate/gray neutrals, and red / yellow / green only where they mean
// something. Root.jsx passes it to MantineProvider; the browser preview uses the same Root.
import { createTheme } from '@mantine/core';
import { themeQuartz } from 'ag-grid-community';

export const theme = createTheme({
  primaryColor: 'indigo',
  primaryShade: 7,
  defaultRadius: 'md',
  // Primary buttons use variant="gradient": indigo-7 -> indigo-5, nothing else.
  defaultGradient: { from: 'indigo.7', to: 'indigo.5', deg: 135 },
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif',
  headings: { fontWeight: '700' },
});

// Fixed hex values of the same Mantine shades (AG Grid does not read Mantine CSS variables).
export const COLORS = {
  indigo0: '#edf2ff', indigo1: '#dbe4ff', indigo6: '#4c6ef5', indigo7: '#4263eb',
  gray0: '#f8f9fa', gray1: '#f1f3f5', gray3: '#dee2e6', gray7: '#495057', gray9: '#212529',
};

// AG Grid theme to match: indigo accent, light indigo header, slate borders. Fonts come from the
// page (no Google font is loaded; the app works offline).
export const gridTheme = themeQuartz.withParams({
  fontFamily: 'inherit',
  fontSize: 14,
  headerFontWeight: 700,
  accentColor: COLORS.indigo7,
  foregroundColor: COLORS.gray9,
  headerTextColor: COLORS.gray7,
  headerBackgroundColor: COLORS.indigo0,
  borderColor: COLORS.gray3,
  rowHoverColor: COLORS.indigo0,
  selectedRowBackgroundColor: COLORS.indigo1,
  oddRowBackgroundColor: COLORS.gray0,
  wrapperBorderRadius: 8,
});
