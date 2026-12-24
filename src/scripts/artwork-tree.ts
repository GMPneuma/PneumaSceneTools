const uncategorized = "Uncategorized";
const key = (name: string) => name.trim().toLocaleLowerCase();

/** Treat a blank category like older artwork sets, without rewriting world data. */
export function categoryName(value?: string): string {
  const name = value?.trim();
  return name && key(name) !== key(uncategorized) ? name : uncategorized;
}

/** A caller-supplied set keeps branches independent across editor redraws. Pickers open one at a time. */
export function artworkTree(list: HTMLElement, initial?: string, remember?: (name: string) => void, collapsed?: Set<string>) {
  const groups = new Map<string, {name: string; rows: HTMLElement[]}>();
  for (const row of list.querySelectorAll<HTMLElement>("[data-art-set]")) {
    const name = categoryName(row.dataset.artSet);
    const id = key(name);
    if (!groups.has(id)) groups.set(id, {name, rows: []});
    groups.get(id)!.rows.push(row);
  }
  const branches = [...groups.values()].sort((a,b) =>
    Number(a.name === uncategorized) - Number(b.name === uncategorized)
      || a.name.localeCompare(b.name, undefined, {numeric:true, sensitivity:"base"})
  ).map(({name,rows}) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pneuma-art-branch";
    button.textContent = name;
    button.title = name;
    let header: HTMLElement = button;
    if (list.tagName === "TBODY") {
      const tr = document.createElement("tr");
      const cell = tr.insertCell();
      cell.colSpan = 3;
      cell.append(button);
      header = tr;
    }
    list.append(header, ...rows);
    button.addEventListener("click", () => {
      const opening = button.getAttribute("aria-expanded") !== "true";
      if (collapsed) {
        if (opening) collapsed.delete(key(name));
        else collapsed.add(key(name));
      } else expanded = opening ? name : "";
      draw();
      if (opening) remember?.(name);
      button.scrollIntoView({block:"nearest"});
    });
    return {name, rows, header, button};
  });
  let expanded = branches.find(branch => key(branch.name) === key(initial ?? ""))?.name ?? branches[0]?.name;
  let query = "";
  let beforeSearch = expanded;
  function draw() {
    for (const branch of branches) {
      const open = collapsed ? !collapsed.has(key(branch.name)) : branch.name === expanded;
      branch.button.setAttribute("aria-expanded", String(open));
      for (const row of branch.rows) row.hidden = !open || !matches(row);
    }
  }
  function matches(row: HTMLElement) {
    return !query || key([row.dataset.artSet, row.textContent, row.title].join(" ")).includes(query);
  }
  function filter(value: string) {
    if (!query) beforeSearch = expanded;
    query = key(value);
    let count = 0;
    for (const branch of branches) {
      const n = query ? branch.rows.filter(matches).length : branch.rows.length;
      count += n;
      branch.header.hidden = !n;
    }
    if (!query) expanded = beforeSearch;
    else if (!branches.some(b => !b.header.hidden && b.name === expanded)) expanded = branches.find(b => !b.header.hidden)?.name;
    draw();
    return count;
  }
  draw();
  return {filter};
}
