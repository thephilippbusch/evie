import { type Accessor, createSignal } from "solid-js";

type PendingSubmit = {
  /** True while `onSubmit` runs; forms disable their fields and button with it. */
  readonly pending: Accessor<boolean>;
  readonly submit: (event: SubmitEvent & { currentTarget: HTMLFormElement }) => Promise<void>;
};

/**
 * A form's submit handler that reads the form with `read`, runs `onSubmit` and tracks it as
 * pending. It reads the form before the fields are disabled, since disabled fields aren't sent.
 */
export const createPendingSubmit = <A>(
  read: (form: FormData) => A,
  onSubmit: (input: A) => Promise<void>,
): PendingSubmit => {
  const [pending, setPending] = createSignal(false);
  const submit = async (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    event.preventDefault();
    const input = read(new FormData(event.currentTarget));
    setPending(true);
    try {
      await onSubmit(input);
    } finally {
      setPending(false);
    }
  };
  return { pending, submit };
};
