import { Stack as MStack, type StackProps } from '@mui/material';

type Legacy = { alignItems?: string; justifyContent?: string; flexWrap?: string; gap?: number | string; useFlexGap?: boolean };
/** MUI v9 dropped Stack's layout shorthand props; this keeps call sites readable. */
export function Stack({ alignItems, justifyContent, flexWrap, gap, useFlexGap: _u, sx, ...rest }: StackProps & Legacy) {
  void _u;
  const extra = { alignItems, justifyContent, flexWrap, gap } as Record<string, unknown>;
  return <MStack {...(rest as StackProps)} sx={[extra, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])] as StackProps['sx']} />;
}
