const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;

/** Shared submit handling for windows whose template contains its own form. */
export class SceneWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static override DEFAULT_OPTIONS: typeof ApplicationV2.DEFAULT_OPTIONS = {classes: ["pneuma-scene-window"]};
  protected get editorForm(): HTMLFormElement | null {
    return this.element?.querySelector<HTMLFormElement>("form:not(#pneuma-scene-folder-picker)") ?? null;
  }
  getData(): object { return {}; }
  protected override async _prepareContext(options: Parameters<InstanceType<typeof ApplicationV2>["render"]>[1] & {isFirstRender: boolean}) {
    return {...await super._prepareContext(options), ...this.getData()};
  }
  protected bindContent(_html: JQuery): void {}
  protected async saveForm(_event: Event, _data: Record<string, unknown>): Promise<void> {}
  protected closeAfterSave = false;
  protected settingsForm = false;
  private saving = false;
  protected override _onRender(context: object, options: object) {
    super._onRender(context, options);
    const part = this.element.querySelector<HTMLElement>('[data-application-part="body"]')!;
    const form = part.matches("form") ? part as HTMLFormElement : part.querySelector<HTMLFormElement>("form:not(#pneuma-scene-folder-picker)");
    this.bindContent($(part));
    if (!form) return;
    const save = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const submit = async (event: Event) => {
      if (event.type === "submit" && event.target !== form) return;
      event.preventDefault();
      if (this.saving) return;
      if (this.settingsForm && !form.reportValidity()) return;
      this.saving = true;
      if (this.settingsForm && save) save.disabled = true;
      try {
        // The settings editors keep their own drafts or use plain named selects.
        const data = this.settingsForm ? Object.fromEntries(new FormData(form)) :
          new ((foundry.applications as unknown as {ux:{FormDataExtended: typeof FormDataExtended}}).ux.FormDataExtended)(form).object;
        await this.saveForm(event, data as Record<string, unknown>);
        if (this.closeAfterSave) await this.close();
      } catch (error) {
        ui.notifications?.error(error instanceof Error ? error.message : String(error));
      } finally {
        this.saving = false;
        if (this.settingsForm && save) save.disabled = false;
      }
    };
    if (this.settingsForm) save?.addEventListener("click", submit);
    form.addEventListener("submit", submit);
  }
}

interface WindowOptions {
  id?: string;
  width?: number;
  height?: number | "auto";
  top?: number;
  left?: number;
  classes?: string[];
  resizable?: boolean;
}
interface ContentOptions {
  title: string;
  content: string;
  render?: (html: JQuery) => void;
  close?: () => void;
}

function windowOptions(title: string, {id, classes = [], resizable = false, ...position}: WindowOptions) {
  return {...(id ? {id} : {}), classes, window: {title, resizable}, position};
}

/** Editors with their own form, actions and footer use a plain ApplicationV2 window. */
export class ScenePanel extends ApplicationV2 {
  constructor(private readonly panel: ContentOptions, options: WindowOptions = {}) {
    super(windowOptions(panel.title, options));
  }
  protected override async _renderHTML() { return this.panel.content; }
  protected override _replaceHTML(result: string, content: HTMLElement) {
    const body = document.createElement("div");
    body.className = "dialog-content pneuma-scene-panel-body";
    body.innerHTML = result;
    content.replaceChildren(body);
  }
  protected override _onRender(context: object, options: object) {
    super._onRender(context, options);
    this.panel.render?.($(this.element));
  }
  protected override _onClose(options: object) {
    super._onClose(options);
    this.panel.close?.();
  }
}

interface ChoiceOptions extends ContentOptions {
  buttons: Record<string, {label: string; icon?: string; callback?: (html: JQuery) => unknown}>;
  default?: string;
}

export function choiceDialog(config: ChoiceOptions, options: WindowOptions = {}) {
  const dialog: InstanceType<typeof foundry.applications.api.DialogV2> = new foundry.applications.api.DialogV2({
    ...windowOptions(config.title, options), content: config.content,
    buttons: Object.entries(config.buttons).map(([action, button]) => ({
      action, label: button.label, default: config.default === action,
      icon: button.icon?.match(/class=["']([^"']+)/)?.[1] ?? button.icon,
      callback: (): unknown => button.callback?.($(dialog.element)),
    })),
  });
  if (config.render) dialog.addEventListener("render", () => config.render?.($(dialog.element)));
  if (config.close) dialog.addEventListener("close", config.close);
  return dialog;
}
