"use strict";

function setupSettings(openProfile) {
  const button = $("account"),
    menu = $("driverMenu"),
    dialog = $("settings");
  const sources = setupTileSources(),
    transfer = setupTrailTransfer();
  let actor,
    editingField = "",
    saving = false;
  function toggle(show) {
    menu.hidden = !show;
    button.setAttribute("aria-expanded", String(show));
    if (show) {
      const box = button.getBoundingClientRect();
      menu.style.top = box.bottom + 8 + "px";
      menu.style.right = Math.max(10, innerWidth - box.right) + "px";
    }
  }
  button.onclick = () => {
    if (shared) return location.assign("/drive.html");
    if (!state.actor) return $("login").showModal();
    toggle(menu.hidden);
  };
  function dismiss() {
    toggle(false);
    button.focus({ preventScroll: true });
  }
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (
        !menu.hidden &&
        !menu.contains(e.target) &&
        !button.contains(e.target)
      )
        toggle(false);
    },
    true,
  );
  document.addEventListener("focusin", (e) => {
    if (!menu.hidden && !menu.contains(e.target) && e.target !== button)
      toggle(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.hidden) {
      e.preventDefault();
      dismiss();
      return;
    }
    if (e.target !== button && !menu.contains(e.target)) return;
    if (!state.actor || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    toggle(true);
    const items = [...menu.querySelectorAll("button")],
      index = items.indexOf(e.target);
    items[
      index < 0
        ? e.key === "ArrowUp"
          ? items.length - 1
          : 0
        : (index + (e.key === "ArrowUp" ? -1 : 1) + items.length) % items.length
    ].focus();
  });
  window.addEventListener("resize", () => toggle(false));
  $("viewProfile").onclick = () => {
    dismiss();
    openProfile();
  };
  $("menuLogout").onclick = () => {
    dismiss();
    $("logout").click();
  };
  const tabs = [...dialog.querySelectorAll("[data-panel]")];
  function panel(id) {
    for (const tab of tabs) {
      const active = tab.dataset.panel === id;
      tab.setAttribute("aria-pressed", String(active));
      $(tab.dataset.panel).hidden = !active;
    }
    $("settingsBody").scrollTop = 0;
    if (id === "transferPanel") transfer.summary();
    if (id === "routingPanel") routing.refresh();
  }
  for (const tab of tabs) tab.onclick = () => panel(tab.dataset.panel);
  $("openSettings").onclick = () => {
    dismiss();
    showAccount();
    transfer.summary();
    $("unitStatus").textContent = $("providerStatus").textContent = "";
    sources.list();
    panel("identityPanel");
    dialog.showModal();
  };
  $("closeSettings").onclick = () => dialog.close();
  dialog.onclose = () => {
    $("accountEdit").reset();
    $("editProvider").reset();
    if (!saving) accountForm("");
    sources.cancel();
    transfer.close();
    button.focus({ preventScroll: true });
  };
  function message(id, value, failed = false) {
    $(id).classList.toggle("problem", failed);
    $(id).textContent = value;
  }
  function showAccount() {
    $("userHeading").textContent = $("usernameValue").textContent =
      state.username;
    $("userBadge").textContent =
      Array.from(state.username || "")[0]?.toUpperCase() || "";
    const t = trails().length,
      d = journal().length;
    $("accountSummary").textContent =
      t +
      (t === 1 ? " saved trail · " : " saved trails · ") +
      d +
      (d === 1 ? " GPS drive" : " GPS drives");
    $("emailValue").textContent = state.email || "No email";
  }
  function accountForm(field) {
    if (saving) return;
    editingField = field;
    const form = $("accountEdit");
    form.reset();
    form.hidden = !field;
    $("identityList").hidden = !!field;
    message("accountStatus", "");
    if (!field) return;
    $("changeHeading").textContent = "Change " + field;
    const fields = {
      username: ["changeUsername"],
      email: ["changeEmail", "currentPassword"],
      password: ["currentPassword", "newPassword", "confirmPassword"],
    }[field];
    for (const input of form.querySelectorAll("input"))
      input.disabled = input.closest("label").hidden = !fields.includes(
        input.id,
      );
    if (field === "username") $("changeUsername").value = state.username;
    if (field === "email") $("changeEmail").value = state.email;
    $(fields[0]).focus();
  }
  for (const item of dialog.querySelectorAll("[data-account]"))
    item.onclick = () => accountForm(item.dataset.account);
  $("accountCancel").onclick = () => accountForm("");
  $("accountEdit").onsubmit = async (event) => {
    event.preventDefault();
    const field = editingField,
      owner = state.actor;
    if (!owner || saving || !field) return;
    let path = "user/" + state.accountId,
      body;
    const error = (s) => message("accountStatus", s, true);
    if (field === "username") {
      const username = val("changeUsername");
      if (!/^\w[\w.]{2,}$/.test(username))
        return error(
          "Use at least three letters, numbers, underscores or dots. Start with a letter, number or underscore.",
        );
      if (username === state.username)
        return error("Enter a different username.");
      body = { username };
    } else if (field === "email") {
      const email = val("changeEmail");
      if (email.toLowerCase() === state.email?.toLowerCase())
        return error("Enter a different email address.");
      path += "/email";
      body = { email, currentPassword: $("currentPassword").value };
    } else {
      const password = $("newPassword").value,
        passwordConfirm = $("confirmPassword").value;
      const issue = passwordIssue(password, passwordConfirm);
      if (issue) return error(issue);
      if (password === $("currentPassword").value)
        return error("Choose a different password.");
      body = {
        password,
        passwordConfirm,
        oldPassword: $("currentPassword").value,
      };
    }
    const form = $("accountEdit");
    saving = form.inert = true;
    message("accountStatus", "Saving…");
    let success = false;
    try {
      const saved = await request(path, "POST", body);
      if (state.actor !== owner) return;
      if (saved?.id !== state.accountId) throw Error();
      if (field !== "password") state[field] = saved[field] || body[field];
      button.title = button.textContent = state.username;
      button.dataset.initial = Array.from(state.username)[0].toUpperCase();
      button.setAttribute("aria-label", "Account menu, " + state.username);
      showAccount();
      success = true;
    } catch {
      if (owner === state.actor)
        error(
          !navigator.onLine
            ? "Connect to Umbrel to update your account."
            : field === "username"
              ? "Couldn’t save this username. Check availability and try again."
              : field === "email"
                ? "Check the new address and your current password."
                : "Check your current password and choose a less predictable new passphrase.",
        );
    } finally {
      saving = form.inert = false;
      if (success || !dialog.open || owner !== state.actor) accountForm("");
      if (success)
        message(
          "accountStatus",
          field === "email"
            ? "Email updated. Check your inbox if verification is enabled."
            : field === "username"
              ? "Username updated."
              : "Password updated.",
        );
    }
  };

  const units = $("units");
  function localUnit(owner) {
    return "fb-units-" + owner;
  }
  async function syncUnits() {
    if (!actor || !state.settingsId || units.disabled) return;
    const owner = actor,
      pending = preference(localUnit(owner));
    if (!pending) return;
    units.disabled = true;
    try {
      const saved = await request("settings/" + state.settingsId, "POST", {
        unit: pending,
      });
      if (owner !== state.actor) return;
      if (saved?.unit !== pending) throw Error();
      state.unit = pending;
      localStorage.removeItem(localUnit(owner));
      message("unitStatus", "Units saved.");
    } catch {
      if (owner === state.actor)
        message(
          "unitStatus",
          "Applied on this device. Reconnect to sync units.",
          true,
        );
    } finally {
      units.disabled = false;
    }
  }
  units.onchange = () => {
    applyUnits();
    if (!actor) return;
    try {
      localStorage.setItem(
        localUnit(actor),
        units.value === "mi" ? "imperial" : "metric",
      );
    } catch {
      message(
        "unitStatus",
        "Units changed for this tab. Allow site storage to save them.",
        true,
      );
      return;
    }
    syncUnits();
  };
  window.addEventListener("online", syncUnits);
  function load() {
    if (actor !== state.actor) {
      toggle(false);
      if (dialog.open) dialog.close();
      actor = state.actor;
      sources.load(actor);
      transfer.reset();
      if (actor) {
        try {
          if (!localStorage.getItem("fb-units-initialized-" + actor)) {
            if (
              localStorage.getItem("fieldbook-distance") === "mi" &&
              state.unit !== "imperial"
            )
              localStorage.setItem(localUnit(actor), "imperial");
            localStorage.setItem("fb-units-initialized-" + actor, "yes");
          }
        } catch {
          // Storage may be full or disabled. Use the saved server preference.
        }
        if (preference(localUnit(actor))) syncUnits();
      }
    }
    if (actor) {
      const system = preference(localUnit(actor)) || state.unit;
      const value = system === "imperial" ? "mi" : "km";
      if (units.value !== value) {
        units.value = value;
        applyUnits();
      }
      if (dialog.open) {
        showAccount();
        transfer.summary();
      }
    }
  }
  return { load, sources };
}

// MapTiler renders a hosted style at the matching 256 px XYZ endpoint.
// Only accept that provider's exact origin. Never fetch arbitrary style JSON.
function mapTilerStyle(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  const match = /^\/maps\/([a-zA-Z0-9_-]+)\/style\.json$/.exec(parsed.pathname);
  if (!match || parsed.origin !== "https://api.maptiler.com") return null;
  const params = parsed.searchParams;
  if (
    parsed.username ||
    parsed.password ||
    parsed.hash ||
    /[\\\s]/.test(raw) ||
    params.getAll("key").length > 1 ||
    [...params.keys()].some((name) => name !== "key")
  )
    throw Error(
      "Use a MapTiler style.json URL with only the optional key parameter.",
    );
  const id = match[1];
  const key = params.get("key");
  if (key && key !== "{key}" && !/^[a-zA-Z0-9._~-]{1,2048}$/.test(key))
    throw Error("Check the MapTiler browser key.");
  return {
    url:
      "https://api.maptiler.com/maps/" + id + "/256/{z}/{x}/{y}.png?key={key}",
    key: key && key !== "{key}" ? key : "",
    name: (
      "MapTiler " +
      id.replace(/-/g, " ").replace(/\b\w/, (c) => c.toUpperCase())
    ).slice(0, 54),
  };
}

// Raster requests go directly from Leaflet to the chosen provider. Keep
// browser keys in memory only after loading the authenticated account.
function setupTileSources() {
  let storageId,
    providers = [],
    selectedShade = "",
    editing,
    generation = 0, loading = false, busy = false, loadError = false,
    type;
  const form = $("editProvider"),
    opacity = $("providerOpacity");
  function template(url) {
    const tokens = url.match(/\{[^}]*\}/g) || [];
    const missing = ["{z}", "{x}", "{y}"].some((t) => !tokens.includes(t));
    if (
      missing ||
      /[{}]/.test(url.replace(/\{(x|y|z|s|key|r)\}/g, "")) ||
      !/^https:\/\/[^/?#]+\//i.test(url)
    )
      throw Error("Enter an HTTPS tile URL containing {z}, {x} and {y}.");
    const domain = url.split("/")[2];
    if (/[{}]/.test(domain.replace("{s}", "")) || /[\s\\#]/.test(url))
      throw Error(
        "Keep the key in the path or query, after the provider’s host name.",
      );
    let parsed;
    try {
      parsed = new URL(url.replace(/\{s\}/g, "a"));
    } catch {
      throw Error("Check the provider URL.");
    }
    if (parsed.username || parsed.password || !parsed.hostname)
      throw Error("Remove account details from the tile URL.");
    for (const [name, value] of parsed.searchParams) {
      if (
        /^(api[-_]?key|key|token|access_token|auth|signature)$/i.test(name) &&
        !value.includes("{key}")
      )
        throw Error(
          "Replace the key in your URL with {key} and enter it in the API key field.",
        );
    }
    return domain;
  }
  function find(id) {
    return providers.find((p) => p.id === id);
  }
  function ready(item) {
    return item && (!item.url.includes("{key}") || !!item.key);
  }
  function overlay() {
    const p = find(selectedShade);
    return ready(p) && p.type === "shade" ? p : null;
  }
  // Only the device's opt-in and revision IDs belong in browser storage.
  function persist(base = pref) {
    if (!storageId) return;
    localStorage.setItem(storageId + "-selection", JSON.stringify({
      base, shade: selectedShade,
      baseRevision: find(base)?.revision,
      shadeRevision: find(selectedShade)?.revision,
    }));
  }
  function forgetLegacy(id) {
    try {
      const data = JSON.parse(localStorage.getItem(storageId) || "{}");
      const remaining = (data.providers || []).filter(p => p.id !== id);
      if (remaining.length) localStorage.setItem(storageId, JSON.stringify({providers:remaining}));
      else localStorage.removeItem(storageId);
      const keys = JSON.parse(sessionStorage.getItem(storageId) || "[]").filter(([k]) => k !== id);
      if (keys.length) sessionStorage.setItem(storageId, JSON.stringify(keys));
      else sessionStorage.removeItem(storageId);
      return true;
    } catch { return false; }
  }
  function select(mode) {
    if (mode === "grid") selectedShade = "";
    try {
      if (!find(mode)) localStorage.setItem("fb-layer", mode);
      if (storageId) persist(mode);
    } catch {
      // Keep the layer active for this visit even if preferences are blocked.
    }
  }
  function render(mode) {
    pref = mode;
    mapTools.syncLayer(pref);
    sync();
    list();
    if (world || detail) {
      setTiles(world, pref);
      setTiles(detail, pref);
      trailView.layer();
    }
  }
  async function load(owner) {
    const ticket = ++generation;
    providers = [];
    selectedShade = "";
    busy = loadError = false;
    storageId = owner && !shared ? "fb-layers-" + owner : "";
    loading = !!storageId;
    cancel();
    render(storageId ? "grid" : standardMap());
    if (!storageId) return;
    try {
      const data = await request("garage/layers", "POST", {action:"list", actor:owner});
      if (ticket !== generation) return;
      for (const p of data.providers) template(p.url);
      providers = data.providers;
    } catch {
      if (ticket !== generation) return;
      loadError = true;
    }
    loading = false;
    let mode = standardMap();
    try {
      const legacy = JSON.parse(localStorage.getItem(storageId) || "{}");
      const selection = JSON.parse(localStorage.getItem(storageId + "-selection") || "null") || legacy;
      const transient = new Map(JSON.parse(sessionStorage.getItem(storageId) || "[]"));
      // Older browser-only credentials stay local until the owner saves that layer.
      for (const p of legacy.providers || []) {
        if (!/^custom-[a-f0-9]{16}$/.test(p.id) || !["base","shade"].includes(p.type) || find(p.id)) continue;
        template(p.url);
        providers.push({...p, revision:undefined, key:p.remember ? p.key : transient.get(p.id) || ""});
      }
      const base = find(selection.base), shade = find(selection.shade);
      if (selection.base?.startsWith("custom-"))
        mode = base?.type === "base" && ready(base) && selection.baseRevision === base.revision ? base.id : "grid";
      if (mode !== "grid" && shade?.type === "shade" && ready(shade) && selection.shadeRevision === shade.revision)
        selectedShade = shade.id;
    } catch { mode = "grid"; }
    render(mode);
  }
  function layer(item) {
    const credit = document.createElement("span");
    const host = template(item.url);
    const mapTiler = host.toLowerCase() === "api.maptiler.com";
    credit.textContent = item.credit || (mapTiler ? "" : host);
    const links = mapTiler
      ? '<a target="_blank" rel="noreferrer" href="https://www.maptiler.com/"><img src="https://api.maptiler.com/resources/logo.svg" alt="MapTiler logo" referrerpolicy="no-referrer" height="18" style="vertical-align:middle"></a> ' +
        '<a target="_blank" rel="noreferrer" href="https://www.maptiler.com/copyright/">© MapTiler</a> · ' +
        '<a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'
      : "";
    const shade = item.type === "shade";
    return L.tileLayer(
      item.url.replaceAll("{key}", encodeURIComponent(item.key || "")),
      {
        attribution: [links, credit.innerHTML].filter(Boolean).join(" · "),
        referrerPolicy: mapTiler ? "origin" : "no-referrer",
        maxNativeZoom: 19,
        maxZoom: 21,
        opacity: shade ? item.opacity / 100 : 1,
        zIndex: shade ? 2 : 1,
      },
    );
  }
  function activate(id) {
    const item = find(id);
    if (!item) return;
    if (item.type === "shade" && selectedShade === id) {
      selectedShade = "";
      changeLayer(pref);
      return;
    }
    if (!ready(item))
      return alert(
        "Add the API key in Settings → Maps & units before using this layer.",
      );
    if (item.type === "shade" && pref === "grid")
      return alert("Select an online base map before enabling hillshade.");
    if (
      !confirm(
        "Use " +
          item.name +
          "? " +
          template(item.url) +
          " will receive the map area you view" +
          (item.key ? " and its API key" : "") +
          ". This layer stays on until you switch it off.",
      )
    )
      return;
    if (item.type === "shade") selectedShade = id;
    changeLayer(item.type === "shade" ? pref : item.id);
  }
  function sync() {
    $("extraSources").hidden = !providers.length;
    const geo = $("geoMode");
    for (const node of geo.querySelectorAll("[data-provider]")) node.remove();
    for (const [kind, box] of [
      ["base", $("extraBases")],
      ["shade", $("extraShades")],
    ]) {
      box.replaceChildren();
      const items = providers.filter((p) => p.type === kind);
      box.hidden = !items.length;
      if (kind === "shade" && items.length) {
        const h = document.createElement("small");
        h.textContent = "Hillshade";
        box.append(h);
      }
      for (const item of items) {
        const active =
          kind === "base" ? pref === item.id : selectedShade === item.id;
        const option = document
          .querySelector('[data-layer="topo"]')
          .cloneNode(true);
        option.removeAttribute("data-layer");
        option.dataset.provider = item.id;
        option.setAttribute("aria-pressed", String(active));
        option.querySelector("i").className =
          "swatch " + (kind === "base" ? "street" : "topo");
        option.querySelector("span").firstChild.textContent = item.name;
        option.querySelector("small").textContent = !ready(item)
          ? "Key needed"
          : kind === "shade"
            ? active
              ? "On · tap to turn off"
              : "Overlay · " + item.opacity + "%"
            : template(item.url);
        if (kind === "base") {
          const opt = new Option(item.name, item.id);
          opt.dataset.provider = item.id;
          geo.add(opt);
          if (active) $("layer").title = "Map layers · " + item.name;
        }
        option.onclick = () => {
          $("layerClose").click();
          activate(item.id);
        };
        box.append(option);
      }
    }
    geo.value = pref;
  }
  function list() {
    $("addBase").disabled = $("addShade").disabled = loading || busy;
    $("saveProvider").disabled = $("removeProvider").disabled = busy;
    if (loading || loadError) $("providerStatus").textContent = loading
      ? "Loading account layers…" : "Couldn’t load account layers. Reconnect and reload.";
    else if ($("providerStatus").textContent === "Loading account layers…") $("providerStatus").textContent = "";
    for (const [kind, box] of [
      ["base", $("baseProviders")],
      ["shade", $("shadeProviders")],
    ]) {
      box.replaceChildren();
      for (const item of providers.filter((p) => p.type === kind)) {
        const button = document.createElement("button"),
          label = document.createElement("span"),
          note = document.createElement("small"),
          edit = document.createElement("b");
        label.textContent = item.name;
        note.textContent =
          template(item.url) +
          (item.key ? " · Key set" : ready(item) ? "" : " · Key needed") +
          (pref === item.id || selectedShade === item.id ? " · Active" : "");
        if (!item.revision) note.textContent += " · Device only — save to sync";
        label.append(note);
        edit.textContent = "Edit";
        button.append(label, edit);
        button.onclick = () => editor(kind, item);
        box.append(button);
      }
      if (!box.childElementCount) {
        const empty = document.createElement("p");
        empty.textContent =
          kind === "base"
            ? "Protomaps, Street and Topo are built in."
            : "Add a transparent terrain shading layer.";
        box.append(empty);
      }
    }
  }
  const urlField = $("providerUrl"),
    keyField = $("providerKey");
  let importedUrl = "";
  function importStyle() {
    const raw = val("providerUrl");
    if (importedUrl && raw !== importedUrl) {
      // Do not carry a pasted credential to a replacement provider.
      importedUrl = "";
      keyField.value = "";
    }
    const style = mapTilerStyle(raw);
    if (!style) return;
    urlField.value = style.url;
    if (style.key) {
      importedUrl = style.url;
      keyField.value = style.key;
    }
    if (!val("providerName")) $("providerName").value = style.name;
    $("providerError").textContent = "";
  }
  function checkStyle() {
    try {
      importStyle();
    } catch (error) {
      $("providerError").textContent = error.message;
    }
  }
  urlField.oninput = (event) => {
    if (
      importedUrl ||
      event.inputType !== "insertText" ||
      event.data?.length > 1
    )
      checkStyle();
  };
  urlField.onchange = checkStyle;
  function cancel() {
    importedUrl = "";
    editing = null;
    form.reset();
    form.hidden = true;
    $("mapPreferences").hidden = false;
    $("providerKey").value = "";
    $("settingsBody").scrollTop = 0;
  }
  function editor(kind, item) {
    importedUrl = "";
    type = kind;
    editing = item;
    $("mapPreferences").hidden = true;
    form.hidden = false;
    $("providerTitle").textContent =
      (item ? "Edit " : "Add ") +
      (type === "base" ? "map tiles" : "hillshade shader");
    $("providerName").value = item?.name || "";
    $("providerUrl").value = item?.url || "";
    // Do not populate the password field with a stored provider credential.
    $("providerKey").value = "";
    $("providerKey").placeholder = item?.key
      ? "Leave blank to keep the saved key"
      : "Browser key for this provider";
    $("providerCredit").value = item?.credit || "";
    opacity.closest("label").hidden = kind !== "shade";
    opacity.value = item?.opacity || 40;
    opacity.oninput();
    $("removeProvider").hidden = !item;
    $("providerError").textContent = $("providerStatus").textContent = "";
    $("settingsBody").scrollTop = 0;
    $("providerName").focus();
  }
  opacity.oninput = () => ($("opacityValue").textContent = opacity.value + "%");
  $("addBase").onclick = () => editor("base");
  $("addShade").onclick = () => editor("shade");
  $("providerCancel").onclick = cancel;
  async function save(item) {
    if (loading || busy || !storageId) return;
    const ticket = generation, old = editing, id = item?.id || old.id;
    busy = true;
    list();
    let result;
    try {
      result = await request("garage/layers", "POST", {
        actor: state.actor, action: item ? "save" : "remove", id,
        revision: old?.revision ?? null, item,
      });
      if (ticket !== generation) return;
      if (item ? result.saved?.id !== id : result.saved !== null) throw Error();
    } catch (err) {
      if (ticket !== generation) return;
      busy = false;
      list();
      $(form.hidden ? "providerStatus" : "providerError").textContent = err.status === 409
        ? "Layer changed on another device. Reload before editing."
        : "Couldn’t save to your account. Check your connection and try again.";
      return;
    }
    busy = false;
    providers = providers.filter(p => p.id !== id);
    if (item) providers.push(result.saved);
    if (pref === id || selectedShade === id) {
      selectedShade = "";
      changeLayer(pref === id ? "grid" : pref);
    } else sync();
    const cleaned = forgetLegacy(id);
    cancel();
    list();
    $("providerStatus").textContent = !cleaned ? "Account updated. Clear old browser data manually."
      : item ? "Saved to your account. Choose this layer on each device." : "Layer removed.";
  }
  $("removeProvider").onclick = () => {
    if (editing && confirm("Remove " + editing.name + " and its key " +
        (editing.revision ? "from your account?" : "from this browser?"))) return save(null);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      importStyle();
      const url = val("providerUrl"),
        name = val("providerName"),
        host = template(url);
      if (!name) throw Error("Give this layer a name.");
      let key = val("providerKey");
      if (url.includes("{key}")) {
        if (!key && editing?.key && url === editing.url) key = editing.key;
        if (!key)
          throw Error(
            "Enter the key for " + host + ". Re-enter it when changing a URL.",
          );
      } else if (key)
        throw Error("Add {key} to the URL where your provider expects it.");
      const id =
        editing?.id ||
        "custom-" +
          Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) =>
            v.toString(16).padStart(2, "0"),
          ).join("");
      const next = {
        id,
        type,
        name,
        url,
        key,
        credit: val("providerCredit"),
        opacity: Number(opacity.value),
      };
      return save(next);
    } catch (error) {
      $("providerError").textContent = error.message;
    }
  };
  return { select, load, overlay, find, layer, list, activate, sync, cancel };
}