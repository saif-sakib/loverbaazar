(() => {
  if (typeof HTMLSelectElement.prototype.showPicker !== "function") return;

  const canCheckOpen = CSS.supports("selector(select:open)");
  let pressedSelect = null;
  document.addEventListener("pointerdown", (event) => {
    pressedSelect = null;
    const select = event.target;
    if (!event.isTrusted || event.pointerType !== "mouse" || event.button !== 0 ||
        !(select instanceof HTMLSelectElement) || select.multiple || select.size > 1 ||
        select.matches(":disabled") || (canCheckOpen && select.matches(":open"))) return;

    // Some desktop browsers open on press and dismiss on release. Open on the completed click.
    event.preventDefault();
    pressedSelect = select;
  }, true);

  document.addEventListener("click", (event) => {
    const select = pressedSelect;
    pressedSelect = null;
    if (!select || !event.isTrusted || event.detail === 0 || event.target !== select || select.matches(":disabled")) return;

    select.focus({ preventScroll: true });
    try {
      select.showPicker();
      event.preventDefault();
    } catch {
      // The browser can handle the click if the field became unavailable.
    }
  }, true);
})();
