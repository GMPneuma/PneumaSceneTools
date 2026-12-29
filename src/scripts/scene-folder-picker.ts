import {filePicker} from "./file-picker.js";

export function SceneFolderPickerClass() {
  return class SceneFolderPicker extends filePicker() {
    private host?: HTMLElement;
    private retainedFile = "";
    constructor(private changed: (loading: boolean, error?: unknown) => void, next: () => void) {
      super({id:"pneuma-scene-folder-picker", type:"imagevideo", displayMode:"thumbs", allowUpload:false,
        window:{frame:false, positioned:false}, form:{handler: () => next()}});
    }
    mount(host: HTMLElement) {
      if (this.host && this.host !== host) this.retainedFile = this.selectedFile;
      this.host = host;
      if (this.rendered) host.replaceChildren(this.element);
      void this.render({force:true});
    }
    get selectedFile(): string { return this.host?.querySelector<HTMLInputElement>('input[name="file"]')?.value.trim() ?? ""; }
    detach() { if (this.host) this.retainedFile = this.selectedFile; this.host = undefined; }
    protected override _insertElement(element: HTMLElement) {
      this.host?.replaceChildren(element);
      return element;
    }
    override async browse(target?: string, options?: FilePicker.BrowseOptions): Promise<this> {
      this.changed(true);
      try { const result = await super.browse(target,options); this.changed(false); return result; }
      catch (error) { this.changed(false,error); throw error; }
    }
    protected override async _onRender(context: object, options: object) {
      await super._onRender(context, options);
      const field = this.element.querySelector<HTMLInputElement>('input[name="file"]');
      if (field && this.retainedFile) field.value = this.retainedFile;
      this.retainedFile = "";
      for (const button of this.element.querySelectorAll<HTMLButtonElement>('button[type="submit"]')) button.hidden = true;
    }
  };
}
