import { createTheme } from '@mui/material/styles';

const font = '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: 'class' },
  defaultColorScheme: 'light',
  colorSchemes: {
    light: {
      palette: {
        primary: { main: '#4F46E5' }, secondary: { main: '#6366F1' }, info: { main: '#06B6D4' },
        success: { main: '#16A34A' }, warning: { main: '#F59E0B' }, error: { main: '#DC2626' },
        background: { default: '#F7F8FC', paper: '#FFFFFF' },
        text: { primary: '#111827', secondary: '#4B5563' }, divider: '#E5E7EB',
      },
    },
    dark: {
      palette: {
        primary: { main: '#818CF8' }, secondary: { main: '#6366F1' }, info: { main: '#22D3EE' },
        success: { main: '#22C55E' }, warning: { main: '#FBBF24' }, error: { main: '#F87171' },
        background: { default: '#111827', paper: '#1F2937' },
        text: { primary: '#F3F4F6', secondary: '#9CA3AF' }, divider: '#374151',
      },
    },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: font,
    h1: { fontWeight: 700, letterSpacing: '-0.02em' }, h2: { fontWeight: 700, letterSpacing: '-0.02em' },
    h3: { fontWeight: 700, letterSpacing: '-0.02em' }, h4: { fontWeight: 700, letterSpacing: '-0.02em', fontSize: '1.75rem' },
    h5: { fontWeight: 650, letterSpacing: '-0.01em', fontSize: '1.375rem' }, h6: { fontWeight: 650, fontSize: '1.0625rem' },
    subtitle1: { fontWeight: 600 }, subtitle2: { fontWeight: 600 }, button: { fontWeight: 600, textTransform: 'none' },
    overline: { fontWeight: 600, letterSpacing: '0.06em' },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { fontFeatureSettings: '"cv11","ss01"', overflowX: 'hidden', WebkitTapHighlightColor: 'transparent' },
        '.tabular': { fontVariantNumeric: 'tabular-nums' },
      },
    },
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { borderRadius: 10, minHeight: 40 }, sizeLarge: { minHeight: 48, fontSize: '1rem' } } },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 10 } } },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { root: ({ theme: t }) => ({ backgroundImage: 'none', border: `1px solid ${t.palette.divider}`, boxShadow: '0 1px 2px rgba(16,24,40,0.04)' }) },
    },
    MuiCard: { defaultProps: { elevation: 0 }, styleOverrides: { root: { borderRadius: 16 } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 16 } } },
    MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 10 }, input: { fontSize: 16 } } }, // 16px prevents iOS focus zoom
    MuiSelect: { defaultProps: { size: 'small' } },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
    MuiTooltip: { defaultProps: { arrow: true } },
  },
});
