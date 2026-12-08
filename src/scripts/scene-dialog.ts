interface ConfirmOptions {window: {title: string}; content: string; rejectClose: boolean; yes: {default: boolean}; no: {default: boolean}}
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  // V13 merges these partial button and window configurations with native defaults.
  return foundry.applications.api.DialogV2.confirm(options as Parameters<typeof foundry.applications.api.DialogV2.confirm>[0]) as Promise<boolean>;
}
