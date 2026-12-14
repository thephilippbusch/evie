import { cva } from "class-variance-authority";

// min-h-11 keeps the input a 44 px touch target; text-base keeps iOS Safari from zooming in on focus.
// Kobalte sets data-invalid on the input when the field's validationState is "invalid".
export const textFieldInputVariants = cva(
  "flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-base text-foreground outline-hidden transition-colors placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 data-invalid:border-destructive sm:text-sm",
);
