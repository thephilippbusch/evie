/** A text field's value from submitted form data; empty when the field is missing or a file. */
export const readField = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};
