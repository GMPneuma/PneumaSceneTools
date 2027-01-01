import {renderSceneTemplate} from "../scene-templates.js";
import {filePicker, forgePath} from "../file-picker.js";
import {ScenePanel} from "../scene-window.js";
import type {ArtworkCategory} from "../token-artwork.js";
import {artworkTree, categoryName} from "../artwork-tree.js";
import {listCategoryArtwork, artworkPreview} from "../artwork-media.js";
import {MODULE_ID} from "./constants.js";
import {applyMookChanges} from "./apply-mook.js";
import {confirmPurgeGear, hasSavedMook} from "./purge.js";
import {confirmPromotion} from "./promotion.js";
import {defaultNameRecipe,generateName,manualName} from './names.js';
import {getAvailableSystemRoles, type AvailableRole} from "./roles.js";
import {mookFormData} from "./form-data.js";
import {readMookForm} from "./form-input.js";
export async function showMookMakerMenu(token: Token): Promise<void> {
  const categories = ((game.settings!.get(MODULE_ID, "tokenArtworkCategories") ?? []) as ArtworkCategory[]).filter(row => row.kind === "mook")
    .sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:"base"}));
  const actorName = token.actor?.name ?? token.document.name;
  const initialName = token.document.name ?? token.actor?.name ?? "";
  let availableRoles: AvailableRole[];
  try {
    availableRoles = await getAvailableSystemRoles();
  } catch (error) {
    console.error("pneuma-scenetools | MookMaker | Failed to discover Cyberpunk RED roles", error);
    ui.notifications?.error("MookMaker could not load roles from the Cyberpunk RED system.");
    return;
  }

  const dialog = new ScenePanel(
    {
      title: game.i18n!.format("PNEUMA_MOOK_MAKER.Menu.Title", { name: actorName }),
      content: await renderSceneTemplate(`modules/${MODULE_ID}/templates/mook-maker.hbs`, {...mookFormData(token, availableRoles), artworkCategories: categories.map((row, index) => ({name: row.name, category:categoryName(row.category), index}))}),

      render: (html) => {
      const root = html[0]!;
      const artworkChoice = root.querySelector<HTMLInputElement>('[name="artworkCategory"]')!;
      const manual = root.querySelector<HTMLInputElement>('[data-manual-artwork]')!;
      const list = root.querySelector<HTMLElement>('.pneuma-art-tree')!;
      const lastCategory = game.settings!.get(MODULE_ID,"mookArtworkExpanded");
      artworkTree(list, lastCategory, name => {
        void game.settings!.set(MODULE_ID,"mookArtworkExpanded",name).catch(error=>ui.notifications?.warn(String(error)));
      });
      if (lastCategory) requestAnimationFrame(() => {
        const open = list.querySelector<HTMLElement>('[aria-expanded="true"]');
        if (open && open.getBoundingClientRect().bottom + 25 > list.getBoundingClientRect().bottom) {
          list.scrollTop += open.getBoundingClientRect().top - list.getBoundingClientRect().top;
        }
      });
      const choices = list.querySelectorAll<HTMLButtonElement>('[data-art-choice]');
      const markSelection = () => choices.forEach(button =>
        button.setAttribute('aria-pressed',String(button.dataset.artChoice === artworkChoice.value)));
      choices.forEach(button => button.addEventListener('click', () => {
        if (manual.checked) return;
        artworkChoice.value = artworkChoice.value === button.dataset.artChoice ? '' : button.dataset.artChoice!;
        markSelection();
        artworkChoice.dispatchEvent(new Event('change'));
      }));
      let previewRequest = 0;
      const nameRecipe = () => {
        if (manual.checked) return defaultNameRecipe();
        const current = token.document.texture.src ?? '';
        const set = artworkChoice.value !== '' ? categories[Number(artworkChoice.value)]
          : [...categories].sort((a,b)=>b.folder.length-a.folder.length).find(row=>forgePath(current).startsWith(`${forgePath(row.folder)}/`));
        return set?.nameRecipe ?? defaultNameRecipe();
      };
      let naming=false;
      const buttons=root.querySelectorAll<HTMLButtonElement>('[data-action="generate-name"],[data-action="manual-name"]');
      for(const button of buttons)button.addEventListener('click',async()=>{
        if(naming)return;
        naming=true;
        buttons.forEach(button=>button.disabled=true);
        try {
          const request=previewRequest;
          const recipe=nameRecipe();
          const input=root.querySelector<HTMLInputElement>('[name="name"]')!;
          const gender=button.dataset.gender;
          const value=gender==='M'||gender==='F'?await generateName(recipe,gender):await manualName(recipe,input.value);
          if(value!==null&&root.isConnected&&request===previewRequest){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}
        }catch(error){ui.notifications?.error(String(error));}
        finally {naming=false;buttons.forEach(button=>button.disabled=false);}
      });
      const preview = root.querySelector<HTMLElement>('[data-artwork-preview]')!;
      const status = root.querySelector<HTMLElement>('[data-artwork-status]')!;
      let artwork: string | undefined, manualImage: string | undefined;
      let images: string[] = [];
      const choose = root.querySelector<HTMLButtonElement>('[data-action="choose-artwork"]')!;
      const showArtwork = (path: string | undefined) => {
        preview.replaceChildren();if (!path) return;
        const media = artworkPreview(path, 'Mook artwork');
        preview.append(media);
      };
      let previousChoice = '';
      const syncTree = () => {
        list.inert = manual.checked;
        list.setAttribute('aria-disabled', String(manual.checked));
        list.querySelectorAll('button').forEach(button => button.disabled = manual.checked);
        artworkChoice.disabled = manual.checked;
        markSelection();
      };
      const switchArtworkMode = () => {
        ++previewRequest;
        if (manual.checked) {
          previousChoice = artworkChoice.value;
          artworkChoice.value = '';
        } else {
          artworkChoice.value = previousChoice;
          previousChoice = '';
        }
        syncTree();
        status.textContent = '';
        if (!manual.checked && artworkChoice.value && !artwork) {
          artworkChoice.dispatchEvent(new Event('change'));
          return;
        }
        choose.disabled = !manual.checked && !artwork;
        showArtwork((manual.checked ? manualImage : artwork) ?? token.document.texture.src ?? undefined);
      };
      const onManualToggle = () => {
        if (artworkChoice.disabled !== manual.checked) switchArtworkMode();
      };
      manual.addEventListener('input', onManualToggle);
      manual.addEventListener('change', onManualToggle);
      switchArtworkMode();
      artworkChoice.addEventListener('change', () => {
        if (manual.checked) return;
        const request = ++previewRequest;artwork = manualImage = undefined;images = [];choose.disabled = true;
        if (artworkChoice.value === '') {showArtwork(token.document.texture.src ?? undefined);status.textContent = '';return;}
        const category = categories[Number(artworkChoice.value)];if (!category) return;
        preview.replaceChildren();status.textContent = 'Loading artwork…';
        void listCategoryArtwork(category).then(files => {
          if (request !== previewRequest) return;
          images = files;
          if (!images.length) throw new Error('No artwork in this set.');
          artwork = images[Math.floor(Math.random() * images.length)]!;showArtwork(artwork);status.textContent = '';choose.disabled = false;
        }).catch(error => {if (request === previewRequest) status.textContent = String(error);});
      });
      choose.addEventListener('click', () => {
        const request = previewRequest;
        if (manual.checked) {
          new (filePicker())({type: 'imagevideo', current: manualImage ?? token.document.texture.src ?? '', displayMode: 'thumbs', callback: path => {
            if (request !== previewRequest) return;
            manualImage = path;showArtwork(path);status.textContent = '';
          }}).render(true);
          return;
        }
        if (!images.length) return;
        const picker = new ScenePanel({title: 'Choose artwork', content: '<div class="pneuma-mook-image-choices"></div>',  render: html => {
          const grid = (html as JQuery)[0]!.querySelector('.pneuma-mook-image-choices')!;
          for (const path of images) {
            const button = document.createElement('button');button.type = 'button';
            const media = artworkPreview(path, path.split('/').pop() ?? path, true);
            const name = document.createElement('span');name.textContent = path.split('/').pop() ?? path;button.title = name.textContent;
            button.append(media,name);grid.append(button);
            button.addEventListener('click', () => {
              if (request === previewRequest) {artwork = path;showArtwork(path);status.textContent = '';}
              void picker.close();
            });
          }
        }}, {width: 540});picker.render(true);
      });
      for (const row of [1, 2]) {
        const initialWeaponId = String(
          html.find<HTMLInputElement>(`input[name="initialWeapon${row}"]`).val() ?? "",
        );
        html.find<HTMLSelectElement>(`select[name="weapon${row}"]`)
          .val(initialWeaponId);
      }
      const customNumber = html.find<HTMLInputElement>(
        ".pneuma-mook-maker-custom-number",
      );
      html.find<HTMLInputElement>('input[name="combatNumber"]').on("change", (event) => {
        const isCustom = (event.currentTarget as HTMLInputElement).value === "custom";
        customNumber.prop("disabled", !isCustom);
        if (isCustom) customNumber.trigger("focus");
      });
      customNumber.on("input", (event) => {
        const input = event.currentTarget as HTMLInputElement;
        input.value = input.value.replace(/\D/g, "").slice(0, 2);
        if (Number(input.value) > 20) input.value = "20";
      });
      html.find<HTMLInputElement>('#pneuma-mook-maker-level').on("input", (event) => {
        const input = event.currentTarget as HTMLInputElement;
        input.value = input.value.replace(/\D/g, "").slice(0, 1);
      });
      html
        .find<HTMLInputElement>('input[name="secondarySkillsTarget"], input[name="tertiarySkillsTarget"]')
        .on("focus", (event) => {
          const input = event.currentTarget as HTMLInputElement;
          const adjustmentName = input.name.replace(/Target$/, "");
          html
            .find<HTMLInputElement>(`input[name="${adjustmentName}"][value="set-custom"]`)
            .prop("checked", true)
            .trigger("change");
        })
        .on("input", (event) => {
          const input = event.currentTarget as HTMLInputElement;
          input.value = input.value.replace(/\D/g, "").slice(0, 2);
          if (Number(input.value) > 18) input.value = "18";
          const adjustmentName = input.name.replace(/Target$/, "");
          html
            .find<HTMLInputElement>(`input[name="${adjustmentName}"][value="set-custom"]`)
            .prop("checked", true);
        });

      html.find('[data-action="apply"]').on("click", async () => {
        const applyButton = html.find<HTMLButtonElement>('[data-action="apply"]');
        if (applyButton.prop("disabled")) return;
        let changes;
        try {
          changes = readMookForm(html, token, availableRoles, initialName);
          if (manual.checked) {
            if (!manualImage) throw new Error('Choose an image or turn off Manual.');
            changes.artwork = manualImage;
          } else if (artworkChoice.value) {
            if (!artwork) throw new Error('Wait for artwork to load or click the selected set to clear it.');
            changes.artwork = artwork;
            changes.border = categories[Number(artworkChoice.value)]?.border;
          }
        }
        catch (error) { ui.notifications?.warn(error instanceof Error ? error.message : String(error)); return; }
        html.find("button").prop("disabled", true);
        manual.disabled = true;
        try {
          const nameChanged = await applyMookChanges(changes);
          if (nameChanged) {
            ui.notifications?.info(
              game.i18n!.format("PNEUMA_MOOK_MAKER.Form.Renamed", {
                name: changes.newName,
              }),
            );
          }
        } catch (error) {
          ui.notifications?.error(
            error instanceof Error ? error.message : game.i18n!.localize("PNEUMA_MOOK_MAKER.Form.ApplyFailed"),
          );
          html.find("button").prop("disabled", false);
          manual.disabled = false;
          syncTree();
          choose.disabled = !manual.checked && !artwork;
          html.find('[data-action="purge-gear"]').prop("disabled", !hasSavedMook(token));
          return;
        }

        dialog.close();
      });
      html.find('[data-action="cancel"]').on("click", () => dialog.close());
      html.find('[data-action="purge-gear"]').on("click", async () => {
        try { if (await confirmPurgeGear(token)) {
          dialog.close();
          await showMookMakerMenu(token);
        } } catch (error) { ui.notifications?.error(String(error)); }
      });
      html.find('[data-action="promote"]').on("click", () => {
        confirmPromotion(token, dialog);
      });
      },
    },
    { width: 780, height: "auto", classes: ["dialog", "pneuma-mook-maker-dialog"] },
  );
  dialog.render(true);
}

