type PickerOptions = Partial<FilePicker.Options> & {id?: string; window?: {frame: boolean; positioned: boolean}; form?: {handler: (event: SubmitEvent) => void}};
declare class Picker extends foundry.applications.api.ApplicationV2 {
  constructor(options?: PickerOptions);
  static implementation?: typeof Picker;
  static upload: typeof FilePicker.upload;
  static browse: typeof FilePicker.browse;
  activeSource: FilePicker.SourceType;
  sources: FilePicker["sources"];
  target: string;
  browse(target?: string, options?: FilePicker.BrowseOptions): Promise<this>;
}
// The project declaration package predates the v13 FilePicker namespace.
// Resolve after hosting modules have had a chance to register their picker.
export function filePicker() {
  const base = (foundry.applications as unknown as {apps: {FilePicker: typeof Picker}}).apps.FilePicker;
  return base.implementation ?? base;
}

export const forgeSource = "forgevtt" as FilePicker.SourceType;
function forge() {
  return (globalThis as {ForgeVTT?: {usingTheForge?:boolean; ASSETS_LIBRARY_URL_PREFIX?:string}}).ForgeVTT;
}
export function onForge() { return !!forge()?.usingTheForge; }

// Forge may return an absolute CDN URL for a folder or file. Its browse API
// takes a path relative to the library, without the account ID.
export function forgePath(path:string) {
  const prefix = forge()?.ASSETS_LIBRARY_URL_PREFIX;
  if (!onForge() || !prefix || !path.startsWith(prefix)) return path;
  const relative = path.slice(prefix.length).replace(/^\/+/, "");
  const slash = relative.indexOf("/");
  return slash < 0 ? path : relative.slice(slash+1).split(/[?#]/)[0]!;
}
