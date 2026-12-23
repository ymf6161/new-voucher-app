import * as React from "react";
import { Input } from "@/components/ui/input";

type MoneyInputProps = Omit<React.ComponentProps<typeof Input>, "type" | "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Adjustments can be below zero; vouchers and deposits cannot. */
  allowNegative?: boolean;
};

/**
 * An amount in pounds, held as text. Unlike a number box it has no up/down
 * arrows, so the arrow keys and mouse wheel can never nudge an amount.
 */
export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(
  ({ value, onValueChange, onBlur, allowNegative = false, ...props }, ref) => (
    <Input
      {...props}
      ref={ref}
      type="text"
      inputMode={allowNegative ? "text" : "decimal"}
      autoComplete="off"
      value={value}
      onChange={(e) => {
        // Accept pasted amounts such as "£1,250.00".
        const next = e.target.value.replace(/[£\s]/g, "").replace(/,(?=\d{3}(\D|$))/g, "");
        if (/^-?\d*\.?\d{0,2}$/.test(next) && (allowNegative || !next.startsWith("-"))) onValueChange(next);
      }}
      onBlur={(e) => {
        // A lone "." or "-" is not an amount.
        if (value && isNaN(parseFloat(value))) onValueChange("");
        onBlur?.(e);
      }}
    />
  ),
);
MoneyInput.displayName = "MoneyInput";
