import type { ElementType } from 'react';
import { Typography as MTypography, type TypographyProps } from '@mui/material';

type Legacy = { fontWeight?: number | string; textAlign?: 'left' | 'center' | 'right'; component?: ElementType };
export function Typography({ fontWeight, textAlign, sx, ...rest }: TypographyProps & Legacy) {
  return <MTypography {...(rest as TypographyProps)} sx={[{ fontWeight, textAlign }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])] as TypographyProps['sx']} />;
}
