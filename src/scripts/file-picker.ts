type PickerOptions = Partial<FilePicker.Options> & {id?: string; window?: {frame: boolean; positioned: boolean}; form?: {handler: (event: SubmitEvent) => void}};
declare class Picker extends foundry.applications.api.ApplicationV2 {
  constructor(options?: PickerOptions);
  static upload: typeof FilePicker.upload;
  static browse: typeof FilePicker.browse;
  activeSource: FilePicker.SourceType;
  sources: FilePicker["sources"];
  target: string;
  browse(target?: string, options?: FilePicker.BrowseOptions): Promise<this>;
}
// The project declaration package predates the v13 FilePicker namespace.
export const NativeFilePicker = (foundry.applications as unknown as {apps: {FilePicker: typeof Picker}}).apps.FilePicker;
