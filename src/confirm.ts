import { writable } from "svelte/store";

export type AskOptions = {
  title: string;
  message: string;
  confirm?: string;
  cancel?: string;
  danger?: boolean;
};
export type Pending = AskOptions & { done: (ok: boolean) => void };

export const pending = writable<Pending | undefined>();

export function ask(options: AskOptions) {
  return new Promise<boolean>((resolve) => {
    pending.update((old) => {
      old?.done(false);
      return { ...options, done: resolve };
    });
  });
}
