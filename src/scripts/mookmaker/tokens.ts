import { CREATED_BY_MOOK_MAKER_FLAG, MODULE_ID } from "./constants.js";
import {registerTemplateSpawning} from "../template-spawning.js";
import { showMookMakerMenu } from "./mook-form.js";
import {confirmPurgeGear, hasSavedMook} from "./purge.js";
import {hudButton, hudControls, styleVehicleHud} from "../vehicle-hud-style.js";

function isMookMakerToken(token: Token): boolean {
  return foundry.utils.getProperty(
    token.document,
    `flags.${MODULE_ID}.${CREATED_BY_MOOK_MAKER_FLAG}`,
  ) === true;
}

export function registerTemplateTokenTagging(): void {
  registerTemplateSpawning();
}

export function registerTokenHudAction(): void {
  Hooks.on("renderTokenHUD", (hud: TokenHUD, root: HTMLElement) => {
    const token = hud.object;
    if (!token || !isMookMakerToken(token) || !game.user?.isGM || token.document.actorLink || root.querySelector('.pneuma-mook-maker-control')) return;
    const title = game.i18n!.localize("PNEUMA_MOOK_MAKER.Menu.Open");
    const button = hudButton(title, '<i class="fas fa-user-gear"></i>');
    button.classList.add("pneuma-mook-maker-control");
    button.dataset.action = "pneuma-mook-maker";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void showMookMakerMenu(token).catch(error=>ui.notifications?.error(String(error)));
    });
    const controls = hudControls(root);
    controls.append(button);
    const purge = hudButton("Purge unequipped items", '<i class="fas fa-trash"></i>');
    purge.classList.add("pneuma-mook-purge-hud");
    purge.disabled = !hasSavedMook(token);
    if (purge.disabled) purge.dataset.tooltip = game.i18n!.localize("PNEUMA_MOOK_MAKER.Form.SaveBeforePurge");
    purge.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();
      if(!hasSavedMook(token)||!game.user?.isGM)return;
      purge.disabled = true;
      void confirmPurgeGear(token).catch(error=>ui.notifications?.error(String(error))).finally(()=>{purge.disabled = !hasSavedMook(token);});
    });
    controls.append(purge);
    requestAnimationFrame(()=>styleVehicleHud(root));
  });
}
