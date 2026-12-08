import {SceneWindow} from "../scene-window.js";
import {gm} from "./documents.js";
/** A native form window for effect and trigger drafts. Closing never applies a draft. */
export class HazardPopup<T> extends SceneWindow {
  private busy = false;
  private result: T | null = null;
  constructor(title: string, private readonly body: () => object, private readonly read: (form: HTMLFormElement) => T, private readonly change: ((form: HTMLFormElement, action: string) => Promise<void>) | undefined, private readonly finish: (result: T | null) => void) {
    super({window:{title}});
  }
  static override DEFAULT_OPTIONS: typeof foundry.applications.api.ApplicationV2.DEFAULT_OPTIONS = {window: {title: undefined, resizable: true}, position: {width: 480, height: "auto"}};
  static override PARTS = {body: {template: "modules/pneuma-scenetools/templates/hazard-popup.hbs"}};
  override getData() {return this.body();}
  protected override bindContent(html: JQuery): void {
    html.find("[data-action]").on("click", event => {
      event.preventDefault();
      void this.run((event.currentTarget as HTMLElement).dataset.action!);
    });
    html.find("[name=kind]").on("change", () => void this.run("kind"));
  }
  protected override async saveForm(): Promise<void> {await this.run("popupSave");}
  private async run(action: string): Promise<void> {
    if (this.busy || !(this.editorForm instanceof HTMLFormElement))
      return;
    this.busy = true;
    try {
      gm();
      if (action === "popupCancel") {
        await this.close();
        return;
      }
      if (action === "popupSave") {
        this.result = this.read(this.editorForm);
        await this.close();
        return;
      }
      await this.change?.(this.editorForm, action);
      if (this.rendered)
        this.render(false);
    }
    catch (error) {
      const alert = this.editorForm?.querySelector("[role=alert]");
      if (alert)
        alert.textContent = error instanceof Error ? error.message : String(error);
    }
    finally {
      this.busy = false;
    }
  }
  override async close(options?: {animate?: boolean}): Promise<this> {
    await super.close(options);
    this.finish(this.result);
    return this;
  }
}
