import { TextField as MTextField, type TextFieldProps } from '@mui/material';

type Bag = Record<string, unknown>;
export type TFProps = TextFieldProps & { inputProps?: Bag; InputProps?: Bag; InputLabelProps?: Bag };
/** Accepts the classic inputProps/InputProps/InputLabelProps and maps them to MUI v9 slotProps. */
export function TextField({ inputProps, InputProps, InputLabelProps, slotProps, ...rest }: TFProps) {
  const s = (slotProps ?? {}) as Record<string, Bag | undefined>;
  const merged = { ...s, htmlInput: { ...inputProps, ...s.htmlInput }, input: { ...InputProps, ...s.input }, inputLabel: { ...InputLabelProps, ...s.inputLabel } };
  return <MTextField {...(rest as TextFieldProps)} slotProps={merged as TextFieldProps['slotProps']} />;
}
