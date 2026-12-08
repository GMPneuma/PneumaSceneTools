export const escapeHTML = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (character: string) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character as "&" | "<" | ">" | '"' | "'"]);

