// Admin panel. Everything customers typed goes through esc() before it reaches the page.
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const money = (n) => "৳" + Number(n || 0).toLocaleString("en-IN");
  const when = (s) =>
    new Date(s).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const slugify = (s) =>
    String(s)
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-") // Bangla vowel signs are marks, not letters
      .replace(/^-+|-+$/g, "");
  const asciiId = (s) => slugify(s).replace(/[^a-z0-9-]/g, "") || "opt-" + Date.now().toString(36);
  const view = () => $("#view");

  const STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled", "returned"];
  const statusLabel = (status) => status[0].toUpperCase() + status.slice(1);
  const statusOptions = (current, options = STATUSES) =>
    options.map((v) => `<option value="${v}" ${v === current ? "selected" : ""}>${statusLabel(v)}</option>`).join("");

  // Direct 1-click grouped navigation; related sections also share top subtabs.
  const NAV_GROUPS = [
    ["Manage shop", [["dashboard", "Overview"], ["analytics", "Analytics"], ["orders", "Orders"], ["products", "Products"], ["customers", "Customers"], ["coupons", "Discounts"]]],
    ["Customer care", [["messages", "Messages"], ["reviews", "Reviews"], ["operations", "Operations"]]],
    ["Store setup", [["home", "Website"], ["delivery", "Settings"]]],
  ];

  const SUBGROUPS = [
    { messages: "Messages", reviews: "Reviews" },
    { products: "All products", categories: "Categories", tags: "Search tags" },
    { offers: "Offers", coupons: "Coupons" },
    { home: "Home page", menu: "Navigation menu", pages: "Pages", blog: "Blog" },
    { delivery: "Delivery and payment", shop: "Shop details" },
  ];

  const LIVE_BADGE = `<span class="effect live">Live updates</span>`;
  const PUB_BADGE = `<span class="effect pub">Publish required</span>`;
  const effectBadges = (mode) =>
    mode === "live"
      ? LIVE_BADGE
      : mode === "pub"
        ? PUB_BADGE
        : mode === "both"
          ? `${LIVE_BADGE} ${PUB_BADGE}`
          : "";

  const HEADS = {
    operations: ["Operations", "Check API readiness and recover order notifications.", ""],
    dashboard: ["Shop overview", "Your shop today, and quick links to the tasks you do most.", ""],
    analytics: ["Visitor & sales insights", "See how many shoppers visit your store, where they come from, what products they look at, and how visits turn into sales.", ""],
    orders: ["Orders", "Find orders, manage fulfillment, and download invoices.", ""],
    messages: ["Messages", "Read and manage customer questions.", ""],
    reviews: ["Reviews", "Customer product reviews waiting for moderation. Approved reviews appear on product pages after you click Publish.", "pub"],
    products: ["Products", "Edit prices, old prices, stock, and visibility inline — they save automatically and go live in ~2 minutes. Click Edit for names, photos, categories, and descriptions.", "both"],
    categories: ["Categories", "Organize products into categories customers can browse.", "pub"],
    coupons: ["Coupons", "Discount codes customers apply on the Checkout page. Active coupons start working immediately.", "live"],
    offers: ["Offers", "Control whether Offers appears in your menu and home page, and manage discounted products. Offers hide automatically when no products are discounted.", "both"],
    customers: ["Customers", "Everyone who has ordered. Click an order count to view their orders, or reset a forgotten customer account password.", ""],
    tags: ["Tags", "Optional keywords for organizing and finding products.", "pub"],
    home: ["Home page", "Update your welcome text, hero featured product, banners, and product sections.", "pub"],
    menu: ["Navigation menu", "Choose the categories customers see in your website menu.", "pub"],
    pages: ["Pages", "Edit About Us, How To Buy, Terms, Privacy Policy, and other pages. Any extra published pages are added to the Company footer column.", "pub"],
    blog: ["Blog", "Write and update articles for your customers.", "pub"],
    delivery: ["Delivery and payment", "Manage delivery charges, payment methods, stock alerts, and online ordering.", "live"],
    shop: ["Shop details", "Keep your business identity and contact information up to date.", "pub"],
  };

  // The search box and the home screen. The last word list is what people might type.
  const JOBS = [
    ["Change a price or stock", "#products", "price stock quantity sold out discount offer"],
    ["Add a new product", "#new-product", "create product photo image"],
    ["Manage Offers section & discounts", "#offers", "offers sale discount deal home page navigation"],
    ["Choose hero featured product", "#home", "hero featured product home page banner"],
    ["Change delivery charges", "#delivery", "delivery charge free shipping fee courier area jashore dhaka"],
    ["Change payment numbers", "#delivery", "bkash nagad rocket payment cash number"],
    ["Edit the home page", "#home", "hero heading banner picture sections"],
    ["Change phone or address", "#shop", "phone whatsapp address email facebook youtube hours contact returns"],
    ["Change the navigation menu", "#menu", "menu categories dropdown navigation"],
    ["Make a discount coupon", "#coupons", "coupon code discount offer sale"],
    ["Edit About, Terms or Privacy", "#pages", "about terms privacy how to buy policy page"],
    ["Write a blog post", "#new-post", "blog article post"],
    ["Close or reopen online orders", "#delivery", "closed holiday eid stop open"],
    ["Show an announcement bar", "#delivery", "notice announcement sale eid message"],
    ["Change the shop logo", "#shop", "logo image brand"],
    ["Publish the website now", "#publish", "publish rebuild update"],
    ["View visitor analytics", "#analytics", "visitors traffic views analytics monthly weekly daily conversion"],
  ];

  const remembered = () => {
    try {
      return localStorage.getItem("keep") || "";
    } catch {
      return "";
    }
  };
  const session = (key, value) => {
    try {
      if (value === undefined) return sessionStorage.getItem(key) || "";
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, value);
    } catch {}
    return "";
  };
  let token = session("t") || remembered();
  let unsaved = false;
  let savingChanges = false;
  const LEAVE = "You have changes you haven't saved. Leave without saving?";
  const pendingUploads = new Set();
  const productPhotoPreviews = new Map();
  function clearProductPhotoPreviews() {
    for (const source of productPhotoPreviews.keys()) URL.revokeObjectURL(source);
    productPhotoPreviews.clear();
  }
  function previewProductPhoto(file) {
    if (!file.size || file.size > 5 * 1024 ** 2 || (file.type && !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type))) {
      throw new Error("Choose a JPG, PNG, WebP or GIF photo under 5 MB.");
    }
    const url = URL.createObjectURL(file);
    productPhotoPreviews.set(url, file);
    return url;
  }
  async function cleanupUploads(urls = [...pendingUploads]) {
    const list = [...new Set(urls)].filter((u) => typeof u === "string" && u.trim());
    if (!list.length) return;
    list.forEach((u) => pendingUploads.delete(u));
    if (!token) return;
    await fetch("/api/admin/image/cleanup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Token": token },
      body: JSON.stringify({ urls: list }),
      keepalive: true,
    }).catch(() => {});
  }
  const back = (to) => () => {
    if (unsaved && !confirm(LEAVE)) return;
    unsaved = false;
    clearProductPhotoPreviews();
    cleanupUploads();
    to();
  };
  let site = null; // shop details, for invoices
  let categories = [];
  let allProducts = [];
  let allTags = [];
  let productsLoaded = false;
  let catalogPromise = null;
  let catsPromise = null;
  let lowStock = 5;

  let navigationGeneration = 0;
  let overviewVisitorTimer;
  const pendingReads = new Map();
  function api(path, opts = {}) {
    if (opts.body || opts.raw || (opts.method && opts.method !== "GET")) return apiRequest(path, opts);
    const key = token + ":" + path;
    if (!pendingReads.has(key)) {
      pendingReads.set(key, apiRequest(path, opts).finally(() => pendingReads.delete(key)));
    }
    const generation = navigationGeneration;
    return pendingReads.get(key).then(result => {
      if (generation !== navigationGeneration) throw Object.assign(new Error("Section changed"), { stale: true });
      return result;
    });
  }

  async function apiRequest(path, opts = {}) {
    const headers = { "X-Admin-Token": token, ...(opts.headers || {}) };
    let body = opts.body;
    if (body && !(body instanceof Blob) && !(body instanceof FormData)) {
      body = JSON.stringify(body);
      headers["Content-Type"] = "application/json";
    }
    const r = await fetch("/api/admin" + path, { method: opts.method || (body ? "POST" : "GET"), headers, body });
    if (opts.raw && r.ok) return r;
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw Object.assign(new Error("That password is not right. Please try again."), { auth: true });
    if (!r.ok) throw new Error(j.error || "Request failed");
    return j;
  }

  let noticeTimer;
  const say = (m, dismissAfter = 0) => {
    clearTimeout(noticeTimer);
    $("#ok").textContent = m;
    $("#ok").hidden = !m;
    if (dismissAfter) noticeTimer = setTimeout(() => say(""), dismissAfter);
  };
  const logout = (msg) => {
    clearTimeout(overviewVisitorTimer);
    $("#order-invoice")?.close();
    publicationGeneration++;
    clearTimeout(publicationTimer);
    watchedPublicationId = "";
    publishInFlight = false;
    publication = { dirty: false, latest: null, history: [] };
    renderPublication();
    say("");
    clearProductPhotoPreviews();
    cleanupUploads();
    session("t", null);
    try {
      localStorage.removeItem("keep");
    } catch {}
    token = "";
    categories = [];
    allProducts = [];
    allTags = [];
    productsLoaded = false;
    catalogPromise = null;
    catsPromise = null;
    $("#loginErr").textContent = msg || "";
    $("#login").hidden = false;
    $("#app").hidden = true;
  };
  // Runs an action and shows any failure at the top of the page.
  const pendingActions = new WeakSet();
  const run =
    (f) =>
    async (...a) => {
      const event = a[0] instanceof Event ? a[0] : null;
      const target = event?.currentTarget;
      event?.preventDefault();
      if (target && pendingActions.has(target)) return;
      const button = target?.matches("form") ? $("button[type=submit], button:not([type])", target) : target?.matches("button, select") ? target : null;
      const wasDisabled = button?.disabled;
      if (target) pendingActions.add(target);
      if (button) button.disabled = true;
      $("#err").textContent = "";
      try {
        return await f(...a);
      } catch (e) {
        if (e.stale) return;
        if (e.auth) logout(e.message);
        else {
          say("");
          $("#err").textContent = e.message;
          unsaved = !!$("#view form");
          $("#err").focus();
          scrollTo(0, 0);
        }
      } finally {
        if (target) pendingActions.delete(target);
        if (button?.isConnected) button.disabled = wasDisabled;
      }
    };
  // Saved, but customers only see it after Publish. The server decides what really changed.
  let publicationGeneration = 0;
  let publicationTimer;
  let watchedPublicationId = "";
  let publishInFlight = false;
  let publication = { dirty: false, latest: null, history: [] };
  const DISMISSED_FAIL_KEY = "dismissed_failed_release";
  const dismissedFailedId = () => {
    try { return localStorage.getItem(DISMISSED_FAIL_KEY) || ""; } catch { return ""; }
  };
  const dismissFailedId = (id) => {
    try {
      if (id) localStorage.setItem(DISMISSED_FAIL_KEY, id);
      else localStorage.removeItem(DISMISSED_FAIL_KEY);
    } catch {}
  };
  const safeRunUrl = (u) => (/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+(\/attempts\/\d+)?$/.test(u || "") ? u : "");
  const publishing = () => ["queued", "running"].includes(publication.latest?.state);
  const PUB_LABELS = {
    queued: ["Queued", "busy"],
    running: ["Publishing", "busy"],
    published: ["Published", "published"],
    failed: ["Failed", "failed"],
    superseded: ["Replaced", "superseded"],
  };

  function renderPublishPanel() {
    const panel = $("#pub-panel");
    if (!panel) return;
    const { dirty, latest, history = [] } = publication;
    const busy = publishing();
    const failed = !busy && latest?.state === "failed";
    const summary = busy
      ? (latest.state === "running" ? "Publishing your website now…" : "Publish queued and waiting to run…")
      : failed
        ? (dirty ? "Last publish failed. Your saved edits are not live yet." : "Last publish failed. The live website was not changed.")
        : dirty
          ? "You have saved website changes waiting to be published."
          : "Website is up to date. No unpublished edits.";
    const runUrl = safeRunUrl(latest?.run);
    const rows = history.map((h) => {
      const [label, cls] = PUB_LABELS[h.state] || [h.state || "Unknown", "superseded"];
      const href = safeRunUrl(h.run);
      const detail = h.error || (h.commit ? (h.commit === "local" ? "Local build" : `Code ${h.commit.slice(0, 7)}`) : "");
      return `<tr>
        <td>${h.created ? esc(when(h.created)) : "—"}</td>
        <td><span class="pub-state ${cls}">${esc(label)}</span></td>
        <td>${detail ? esc(detail) : "—"}</td>
        <td>${href ? `<a class="link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">View log ↗</a>` : "—"}</td>
      </tr>`;
    }).join("");
    panel.innerHTML = `<div class="panel-head-row">
      <h3>Website publishing</h3>
      <div class="dirtyactions">
        ${runUrl ? `<a class="btn ghost small" href="${esc(runUrl)}" target="_blank" rel="noopener noreferrer">View build log ↗</a>` : ""}
        <button type="button" class="btn small" id="pub-panel-btn"${publishInFlight || busy ? " disabled" : ""}>${publishInFlight ? "Checking…" : busy ? "Publishing…" : failed ? "Retry publish" : dirty ? "Publish changes" : "Check for changes"}</button>
      </div>
    </div>
    <p>${esc(summary)}${failed && latest?.error ? `<br><small>${esc(latest.error)}</small>` : ""}</p>
    <table class="tbl"><thead><tr><th scope="col">Started</th><th scope="col">Status</th><th scope="col">Details</th><th scope="col">Log</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="4">No publish runs recorded yet.</td></tr>'}</tbody></table>`;
    $("#pub-panel-btn").onclick = (e) => { e.preventDefault(); publish(); };
  }

  function renderPublication() {
    const { dirty, latest } = publication;
    const busy = publishing();
    const failed = !busy && latest?.state === "failed";
    const showFailed = failed && (dirty || !latest?.id || dismissedFailedId() !== latest.id);
    const bar = $("#dirtybar");
    bar.hidden = !(dirty || busy || showFailed);
    bar.classList.toggle("busy", busy);
    bar.classList.toggle("failed", showFailed);
    const [title, body] = busy
      ? [latest.state === "running" ? "Publishing your website…" : "Publish queued…", "Customers see your saved edits when the build finishes, usually in 2–5 minutes. You can keep working."]
      : showFailed && dirty
        ? ["Publish failed", `${latest.error || "The website build did not finish."} Your saved edits are safe but not live yet.`]
        : showFailed
          ? ["Last publish failed", `${latest.error || "The last website build did not finish."} No saved edits are pending; the live website was not changed.`]
          : ["Website changes ready", "Publish your saved edits to make them visible to customers."];
    const msg = $("#dirtymsg");
    const html = `<b>${esc(title)}</b><br>${esc(body)}`;
    if (msg.dataset.html !== html) {
      msg.dataset.html = html;
      msg.innerHTML = html;
      msg.setAttribute("role", showFailed ? "alert" : "status");
    }
    const runUrl = safeRunUrl(latest?.run);
    const log = $("#publog");
    log.hidden = !runUrl || !(busy || showFailed);
    if (runUrl) log.href = runUrl;
    const pubBtn = $("#pub");
    pubBtn.hidden = showFailed && !dirty;
    pubBtn.textContent = publishInFlight ? "Checking…" : busy ? "Publishing…" : showFailed ? "Retry publish" : "Publish changes";
    pubBtn.disabled = publishInFlight || busy;
    $("#pubdismiss").hidden = !(showFailed && !dirty);
    const sideBtn = $("#pub2");
    sideBtn.textContent = publishInFlight ? "Checking…" : busy ? "Publishing…" : showFailed && dirty ? "Retry publish" : "Publish now";
    sideBtn.disabled = publishInFlight || busy;
    renderPublishPanel();
  }

  const needsPublish = (m) => {
    publicationGeneration++;
    say(m);
    // Show the bar at once, then let the server confirm whether anything customer-visible changed.
    publication.dirty = true;
    renderPublication();
    try {
      localStorage.setItem("dirty", "1");
    } catch {}
    clearTimeout(publicationTimer);
    publicationStatus();
  };

  async function publicationStatus() {
    const generation = publicationGeneration;
    clearTimeout(publicationTimer);
    try {
      const { dirty, latest, history } = await apiRequest("/publish");
      if (generation !== publicationGeneration) return;
      publication = { dirty: !!dirty, latest: latest || null, history: Array.isArray(history) ? history : [] };
      try {
        if (dirty) localStorage.setItem("dirty", "1");
        else localStorage.removeItem("dirty");
      } catch {}
      renderPublication();
      if (publishing()) {
        watchedPublicationId = latest.id;
        publicationTimer = setTimeout(publicationStatus, 5000);
        return;
      }
      const wasWatching = !!watchedPublicationId;
      watchedPublicationId = "";
      if (!wasWatching) return;
      if (latest?.state === "failed") say("");
      else if (latest?.state === "published") say(dirty ? "Published. Newer edits still need Publish." : "Published. Customers now see your changes.", 8000);
      else say(dirty ? "Publication ended. Click Publish to retry." : "Previous publication ended. No pending edits remain.", 8000);
    } catch {
      // Keep the current banner on network failure, and keep watching an active build.
      if (generation === publicationGeneration && watchedPublicationId) publicationTimer = setTimeout(publicationStatus, 15000);
    }
  }
  const publish = run(async () => {
    if (savingChanges) return say("Please wait for your changes to finish saving.");
    if (publishInFlight) return;
    if (publishing()) return say("A publish is already running. Your edits will be checked again when it finishes.", 6000);
    publishInFlight = true;
    publicationGeneration++;
    clearTimeout(publicationTimer);
    renderPublication();
    say("Checking for changes…");
    try {
      const r = await api("/publish", { method: "POST" });
      if (r.id) watchedPublicationId = r.id;
      say(r.message, 8000);
    } finally {
      publishInFlight = false;
      await publicationStatus();
      renderPublication();
    }
  });

  // Binds Save and an optional Save & Publish now button so a failed save never publishes.
  const bindSavePublish = (f, saveFn) => {
    let publishAfter = false;
    let saving = false;
    const status = document.createElement("span");
    status.className = "save-status";
    status.setAttribute("role", "status");
    status.textContent = "No unsaved changes";
    $(".stick", f)?.prepend(status);
    const changed = (e) => {
      if (e?.target?.matches?.("[data-pick-filter], [data-ignore-dirty]")) return;
      status.textContent = "Unsaved changes";
      unsaved = true;
    };
    f.addEventListener("input", changed);
    f.addEventListener("change", changed);
    f.addEventListener("click", (e) => {
      if (e.target.closest("[data-add-row], [data-remove], [data-up-row], [data-down], [data-cmd], [data-block], [data-x], [data-l], [data-r]")) changed();
    });
    f.onsubmit = run(async (e) => {
      e.preventDefault();
      if (saving) return;
      const invalid = $(":invalid", f);
      if (invalid) {
        publishAfter = false;
        invalid.closest("details")?.setAttribute("open", "");
        invalid.reportValidity();
        invalid.focus();
        return;
      }
      saving = true;
      savingChanges = true;
      const andPub = publishAfter;
      publishAfter = false;
      const buttons = $$(".stick button", f);
      buttons.forEach(b => b.disabled = true);
      status.textContent = "Saving…";
      f.inert = true;
      try {
        await saveFn(e);
        unsaved = false;
        status.textContent = "All changes saved";
        await cleanupUploads();
        savingChanges = false;
        if (andPub) await publish();
      } catch (error) {
        unsaved = true;
        status.textContent = "Could not save. Your changes are still here.";
        throw error;
      } finally {
        saving = false;
        savingChanges = false;
        buttons.forEach(b => b.disabled = false);
        f.inert = false;
      }
    });
    const publishButton = $("#savepub", f);
    if (publishButton) {
      publishButton.onclick = () => {
        if (!f.noValidate && f.reportValidity && !f.reportValidity()) return;
        publishAfter = true;
        if (f.requestSubmit) f.requestSubmit();
        else f.onsubmit({ preventDefault: () => {} });
      };
    }
  };

  async function loadCategories(force = false) {
    if (categories.length && !force) return categories;
    if (catsPromise && !force) return catsPromise;
    const request = api("/content/cat")
      .then((c) => {
        categories = c;
        return categories;
      })
      .finally(() => {
        if (catsPromise === request) catsPromise = null;
      });
    catsPromise = request;
    return request;
  }

  async function ensureCatalog(force = false) {
    if (productsLoaded && !force) return;
    if (catalogPromise && !force) return catalogPromise;
    const request = Promise.all([api("/products"), api("/content/tag"), loadCategories(force)])
      .then(([p, t]) => {
        allProducts = p;
        allTags = t;
        productsLoaded = true;
      })
      .finally(() => {
        if (catalogPromise === request) catalogPromise = null;
      });
    catalogPromise = request;
    return request;
  }

  // ---- Reusable form parts ----

  const pickSummary = (chosen) => {
    if (!chosen.length) return "0 chosen — click to select";
    const names = chosen.map((s) => categories.find((c) => c.slug === s)?.name || s);
    const shown = names.slice(0, 3).join(", ");
    return `${shown}${names.length > 3 ? ` +${names.length - 3} more` : ""} (${chosen.length} chosen)`;
  };

  const checkList = (name, chosen, openDefault = false) =>
    `<details class="picker"${openDefault ? " open" : ""}><summary>${esc(pickSummary(chosen))}</summary><input type="search" placeholder="Filter categories…" data-pick-filter aria-label="Filter categories"><div>
    ${categories.map((c) => `<label class="check" data-pick="${esc(c.name.toLowerCase())}"><input type="checkbox" name="${esc(name)}" value="${esc(c.slug)}" ${chosen.includes(c.slug) ? "checked" : ""}> ${esc(c.name)}</label>`).join("")}
  </div></details>`;

  document.addEventListener("input", (e) => {
    if (e.target.matches("[data-pick-filter]")) {
      const q = e.target.value.toLowerCase();
      $$("[data-pick]", e.target.parentElement).forEach((l) => {
        l.hidden = !l.dataset.pick.includes(q);
      });
    }
  });
  document.addEventListener("change", (e) => {
    const box = e.target.closest(".picker");
    if (box && e.target.type === "checkbox") {
      $("summary", box).textContent = pickSummary($$("input:checked", box).map((x) => x.value));
    }
  });

  // Images get readable names. Without a name, the file's own name is used.
  const asciiName = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const upload = async (file, folder = "pages", name = "") => {
    const base = name || asciiName(file.name.replace(/\.\w+$/, ""));
    const url = (await api(`/image?folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(base)}`, { body: file })).url;
    if (url) pendingUploads.add(url);
    return url;
  };

  const field = (label, name, value, extra = "", type = "text", help = "") =>
    `<label class="field"><span class="flabel">${esc(label)}</span>${help ? `<small class="fhelp">${esc(help)}</small>` : ""}<input name="${name}" type="${type}" value="${esc(value ?? "")}" ${extra}></label>`;
  const area = (label, name, value, n = 3, help = "") =>
    `<label class="field"><span class="flabel">${esc(label)}</span>${help ? `<small class="fhelp">${esc(help)}</small>` : ""}<textarea name="${name}" rows="${n}">${esc(value ?? "")}</textarea></label>`;
  const toggle = (label, name, on, help = "") =>
    `<label class="check field"><input type="checkbox" name="${name}" ${on ? "checked" : ""}><span><span class="flabel">${esc(label)}</span>${help ? `<small class="fhelp">${esc(help)}</small>` : ""}</span></label>`;
  const secHead = (title, desc) =>
    `<div class="sec-head"><div><h2>${esc(title)}</h2>${desc ? `<p class="sec-desc">${esc(desc)}</p>` : ""}</div></div>`;

  const seoFields = (value) => {
    const seo = value ?? {};
    return `<details class="advanced"><summary>Search and social settings</summary>
    ${field("Search title", "seo_title", seo.title, "maxlength=200", "text", "Leave blank for the page title.")}
    ${field("Search description", "seo_description", seo.description, "maxlength=300", "text", "Leave blank to use a summary of this page.")}
    ${field("Canonical URL", "seo_canonical", seo.canonical_url, "maxlength=500", "text", "Leave blank to use this page’s address. Use an existing shop URL for a duplicate page.")}
    ${field("Social title", "seo_social_title", seo.facebook_title, "maxlength=200")}
    ${field("Social description", "seo_social_description", seo.facebook_description, "maxlength=300")}
    ${field("Social image URL", "seo_social_image", seo.facebook_image, "maxlength=500", "text", "Use a public HTTPS image.")}
    ${toggle("Exclude from search indexing", "seo_noindex", [seo.robots].flat().some(value => typeof value === "string" && /\bnoindex\b/i.test(value)))}
  </details>`;
  };
  const readSEO = (form, previous = {}) => {
    const fields = new FormData(form);
    return { ...previous, title: fields.get("seo_title").trim(), description: fields.get("seo_description").trim(),
      canonical_url: fields.get("seo_canonical").trim(), facebook_title: fields.get("seo_social_title").trim(),
      facebook_description: fields.get("seo_social_description").trim(), facebook_image: fields.get("seo_social_image").trim(), robots: fields.has("seo_noindex") ? ["noindex"] : [] };
  };

  // Editable rows: delivery areas, payment methods, homepage sections and so on.
  function rows(host, items, fields, blank, opts = {}) {
    const normVal = (f, raw) => {
      if (f.type === "number") {
        const n = Number(raw);
        const fallback = blank?.[f.k] ?? f.min ?? 0;
        if (raw === "" || raw === null || raw === undefined || !Number.isFinite(n)) return fallback;
        return f.min !== undefined && n < f.min ? fallback : n;
      }
      return raw ?? blank?.[f.k] ?? "";
    };
    let list = items.map((x) => {
      const copy = { ...x };
      fields.forEach((f) => {
        if (f.type === "number") copy[f.k] = normVal(f, copy[f.k]);
      });
      return copy;
    });
    const cell = (f, it) => {
      const v = f.type === "number" ? normVal(f, it[f.k]) : (it[f.k] ?? "");
      const label = `<span class="flabel">${esc(f.label)}</span>${f.help ? `<small class="fhelp">${esc(f.help)}</small>` : ""}`;
      if (f.type === "bool")
        return `<label class="check"><input type="checkbox" data-k="${f.k}" ${v ? "checked" : ""}> <span>${esc(f.label)}</span></label>`;
      if (f.type === "select") {
        const optsList = f.options();
        const hasCurrent = !v || optsList.some(([val]) => val === v);
        return `<label>${label}<select data-k="${f.k}">${!hasCurrent ? `<option value="${esc(v)}" selected>Missing category (${esc(v)})</option>` : ""}${optsList
          .map(([val, text]) => `<option value="${esc(val)}" ${val === v ? "selected" : ""}>${esc(text)}</option>`)
          .join("")}</select></label>`;
      }
      if (f.type === "cats") return `<label class="wide">${label}<div data-k="${f.k}" data-cats>${checkList("c", v || [])}</div></label>`;
      if (f.type === "image")
        return `<div class="wide"><span class="flabel">${esc(f.label)}</span>${f.help ? `<small class="fhelp">${esc(f.help)}</small>` : ""}<div class="img-row"><img class="img-prev" src="${esc(v || "/placeholder.svg")}" alt=""><div class="inline"><input data-k="${f.k}" value="${esc(v)}" placeholder="${esc(f.placeholder || "Upload or paste image URL")}"><label class="btn ghost small upl-inline">Upload<input type="file" accept="image/*" data-up hidden></label></div></div></div>`;
      if (f.type === "area")
        return `<label class="wide">${label}<textarea data-k="${f.k}" rows="4" placeholder="${esc(f.placeholder || "")}">${esc(v)}</textarea></label>`;
      return `<label>${label}<input data-k="${f.k}" type="${f.type || "text"}" value="${esc(v)}" ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.max !== undefined ? `max="${f.max}"` : ""} placeholder="${esc(f.placeholder || "")}" ${f.list ? 'list="sitelinks"' : ""}></label>`;
    };
    const read = () => {
      list = $$(".rep", host).map((row, i) => {
        const it = { ...list[i] };
        fields.forEach((f) => {
          const e = $(`[data-k="${f.k}"]`, row);
          if (f.type === "bool") it[f.k] = e.checked;
          else if (f.type === "cats") it[f.k] = $$("input[name=c]:checked", e).map((x) => x.value);
          else if (f.type === "number") it[f.k] = normVal(f, e.value.trim());
          else it[f.k] = e.value;
        });
        return it;
      });
      return list;
    };
    const draw = () => {
      const body = list.length
        ? list
            .map(
              (it) => `<div class="rep">${fields.map((f) => cell(f, it)).join("")}
        <span class="repbtn"><button type="button" data-up-row aria-label="Move up" title="Move up">▲</button><button type="button" data-down aria-label="Move down" title="Move down">▼</button><button type="button" data-remove aria-label="Remove" title="Remove">✕</button></span></div>`,
            )
            .join("")
        : opts.empty
          ? `<p class="rep-empty">${esc(opts.empty)}</p>`
          : "";
      host.innerHTML = body + `<button type="button" class="btn ghost small add" data-add-row>${esc(opts.addLabel || "Add")}</button>`;
      $$("[data-up]", host).forEach((inp) => {
        inp.onchange = run(async () => {
          if (!inp.files[0]) return;
          const row = inp.closest(".img-row");
          const txt = $("input[data-k]", row);
          const prevUrl = txt?.value?.trim();
          say("Uploading…");
          const url = await upload(inp.files[0], "site");
          say("");
          if (prevUrl && prevUrl !== url && pendingUploads.has(prevUrl)) cleanupUploads([prevUrl]);
          txt.value = url;
          const prev = $(".img-prev", row);
          if (prev) {
            prev.src = url;
            prev.hidden = false;
          }
          inp.value = "";
          unsaved = true;
        });
      });
      $$(".img-row input[data-k]", host).forEach((textInp) => {
        textInp.addEventListener("input", () => {
          const prev = $(".img-prev", textInp.closest(".img-row"));
          if (!prev) return;
          const val = textInp.value.trim();
          prev.src = val || "/placeholder.svg";
          prev.hidden = false;
        });
      });
      $$(".rep", host).forEach((row, i) => {
        const swap = (j) => {
          read();
          if (list[j]) {
            [list[i], list[j]] = [list[j], list[i]];
            draw();
            unsaved = true;
          }
        };
        $("[data-up-row]", row).onclick = () => swap(i - 1);
        $("[data-down]", row).onclick = () => swap(i + 1);
        $("[data-remove]", row).onclick = () => {
          read();
          const [removed] = list.splice(i, 1);
          const stale = Object.values(removed || {}).filter((val) => typeof val === "string" && pendingUploads.has(val));
          if (stale.length) cleanupUploads(stale);
          draw();
          unsaved = true;
        };
      });
      $("[data-add-row]", host).onclick = () => {
        read();
        list.push({ ...blank });
        draw();
        unsaved = true;
      };
    };
    draw();
    return read;
  }

  // A small word-processor box, with a switch to plain HTML.
  function rich(host, html, selectImage = upload) {
    host.innerHTML = `<div class="rich"><div class="richbar">
      <button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button>
      <button type="button" data-block="h2">Heading</button><button type="button" data-block="p">Text</button>
      <button type="button" data-cmd="insertUnorderedList">List</button><button type="button" data-link>Link</button>
      <label class="richup">Image<input type="file" accept="image/*" hidden></label>
      <details class="rich-advanced"><summary>Advanced</summary><button type="button" data-html>Edit HTML</button></details></div>
      <div class="richbox" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Text"></div>
      <textarea class="richsrc" rows="12" hidden aria-label="HTML"></textarea></div>`;
    const box = $(".richbox", host),
      src = $(".richsrc", host);
    box.innerHTML = html || "";
    const cmd = (c, v) => {
      box.focus();
      document.execCommand(c, false, v);
    };
    $$("[data-cmd]", host).forEach((b) => {
      b.onclick = () => cmd(b.dataset.cmd);
    });
    $$("[data-block]", host).forEach((b) => {
      b.onclick = () => cmd("formatBlock", b.dataset.block);
    });
    $("[data-link]", host).onclick = () => {
      const u = prompt("Paste the link, such as /shop/ or https://...");
      if (u) cmd("createLink", u);
    };
    $("input[type=file]", host).onchange = run(async (e) => {
      if (!e.target.files[0]) return;
      if (selectImage === upload) say("Uploading…");
      const file = e.target.files[0];
      e.target.value = "";
      const url = await selectImage(file);
      say("");
      if (src.hidden) cmd("insertImage", url);
      else src.value += `<img src="${esc(url)}" alt="">`;
      unsaved = true;
      e.target.value = "";
    });
    $("[data-html]", host).onclick = () => {
      if (src.hidden) src.value = box.innerHTML;
      else box.innerHTML = src.value;
      src.hidden = !src.hidden;
      box.hidden = !box.hidden;
    };
    return () => (src.hidden ? box.innerHTML : src.value);
  }

  // ---- Dashboard ----

  const visitorValue = (count, sampled) => count == null ? "—" : `${sampled ? "≈ " : ""}${fmtNum(count)}`;
  const visitorUpdatedText = (updatedAt, stale = false) => {
    if (!updatedAt) return stale ? "Visitor refresh unavailable" : "Waiting for visitor count";
    const updated = `Updated ${when(updatedAt)} Dhaka time`;
    return stale ? `${updated} · refresh unavailable` : updated;
  };

  async function refreshOverviewVisitors(tile) {
    const isOpen = () => tile?.isConnected && token && !$("#app").hidden && !document.hidden;
    if (!isOpen() || tile.hasAttribute("aria-busy")) return;
    clearTimeout(overviewVisitorTimer);
    tile.setAttribute("aria-busy", "true");
    const status = $("[data-overview-visitor-status]", tile);
    try {
      const data = await api("/analytics/today");
      if (isOpen()) {
        $("[data-overview-visitor-value]", tile).textContent = visitorValue(data.visitors, data.sampled);
        status.dataset.updatedAt = data.updatedAt || "";
        status.textContent = visitorUpdatedText(data.updatedAt, data.stale);
      }
    } catch (error) {
      if (isOpen() && !error.stale) {
        if (error.auth) logout(error.message);
        else status.textContent = visitorUpdatedText(status.dataset.updatedAt, true);
      }
    } finally {
      tile.removeAttribute("aria-busy");
      if (isOpen()) overviewVisitorTimer = setTimeout(() => refreshOverviewVisitors(tile), 5 * 60 * 1000);
    }
  }

  document.addEventListener("visibilitychange", () => {
    clearTimeout(overviewVisitorTimer);
    if (!document.hidden) void refreshOverviewVisitors($("[data-overview-visitor-refresh]"));
  });

  const dashboard = run(async () => {
    const d = await api("/dashboard");
    const hasSeries = d.series.some((x) => x.sales > 0);
    const tile = (label, value, link, tone = "") =>
      `<a class="tile${tone ? " " + tone : ""}" href="${link || "#orders"}"><b>${esc(value)}</b><span>${esc(label)}</span></a>`;
    const visitorTile = `<a class="tile" href="#analytics"${d.visitorTrackingConfigured ? " data-overview-visitor-refresh" : ""}>
      <b data-overview-visitor-value>${visitorValue(d.todayVisitors, d.todayVisitorsSampled)}</b><span>Visitors today</span>
      <small class="tile-sub" data-overview-visitor-status data-updated-at="${esc(d.todayVisitorsUpdatedAt)}" aria-live="polite">${esc(d.todayVisitorsUpdatedAt || d.visitorTrackingConfigured ? visitorUpdatedText(d.todayVisitorsUpdatedAt) : "Visitor tracking setup")}</small>
    </a>`;
    view().innerHTML = `<div class="tiles">
      ${tile("Delivered sales today", money(d.todaySales), "#orders/delivered", "primary")}${tile("Orders placed today", d.todayOrders || 0, "#orders/all")}${visitorTile}${tile("Waiting for confirmation", d.pending, "#orders/pending", d.pending > 0 ? "warn" : "")}${tile("Ready to ship", d.toShip, "#orders/confirmed", d.toShip > 0 ? "warn" : "")}${tile("New messages", d.unread, "#messages", d.unread > 0 ? "warn" : "")}${tile("Pending reviews", d.reviews, "#reviews", d.reviews > 0 ? "warn" : "")}${tile("Delivered sales, last 30 days", money(d.monthSales), "#orders/delivered")}
    </div>
    <h3 class="jobhead">Quick actions</h3>
    <div class="jobs">${JOBS.slice(0, 6)
      .map(([label, href]) => `<a href="${href}">${esc(label)}</a>`)
      .join("")}</div>
    <div class="panel"><h3>Daily delivered sales, last 14 days</h3>${
      hasSeries
        ? renderBarChart(d.series.map(x => ({ label: shortDay(x.day), value: x.sales })), "Daily delivered sales", money, true)
        : `<p class="empty-state">No delivered sales in the last 14 days.</p>`
    }</div>
    <div class="split">
      <div class="panel"><h3>Best sellers, last 30 days</h3>${d.top.length ? `<table class="tbl"><thead><tr><th scope="col">Product</th><th scope="col">Units delivered</th><th scope="col">Item value before discounts</th></tr></thead><tbody>${d.top.map((t) => `<tr><td>${esc(t.name)}</td><td>${t.qty}</td><td>${money(t.sales)}</td></tr>`).join("")}</tbody></table>` : `<p class="empty-state">No product sales yet.</p>`}</div>
      <div class="panel"><h3>Low stock (≤ ${lowStock} left)</h3>${d.low.length ? `<table class="tbl">${d.low.map((p) => `<tr><td><a class="link" href="#product/${p.id}">${esc(p.name)}</a></td><td><b>${p.stock}</b> left</td></tr>`).join("")}</table>` : `<p class="empty-state">All products are well stocked.</p>`}</div>
    </div>`;
    void refreshOverviewVisitors($("[data-overview-visitor-refresh]"));
  });

  const fmtNum = (n) => Number(n || 0).toLocaleString("en-IN");
  const shortDay = (d) =>
    new Date(`${d}T00:00:00+06:00`).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", weekday: "short", day: "numeric", month: "short" });
  const shortWeekday = (d) =>
    new Date(`${d}T00:00:00+06:00`).toLocaleDateString("en-US", { timeZone: "Asia/Dhaka", weekday: "short" });

  function renderBarChart(points, label, format = fmtNum, wide = false) {
    const maximum = Math.max(1, ...points.map(point => point.value ?? 0));
    const targetStep = maximum / 4;
    const magnitude = 10 ** Math.floor(Math.log10(targetStep));
    const step = Math.max(1, [1, 2, 5, 10].map(n => n * magnitude).find(n => n >= targetStep));
    const intervals = Math.ceil(maximum / step);
    const ceiling = step * intervals;
    const scale = Array.from({ length: intervals + 1 }, (_, i) => `<span>${esc(format((intervals - i) * step))}</span>`).join("");
    const values = points.map(point => `${point.label}, ${point.value === null ? "no data" : format(point.value)}`).join(". ");
    return `<div class="analytics-chart${wide ? " analytics-chart-wide" : ""}">
      <div class="analytics-chart-axis" aria-hidden="true">${scale}</div>
      <div class="analytics-chart-scroll" tabindex="0" role="region" aria-label="${esc(label)} chart">
        <div class="analytics-chart-columns" role="img" aria-label="${esc(values)}" style="--chart-columns:${points.length};--chart-grid-step:${100 / intervals}%">
          ${points.map(({ label: period, value }) => `<div class="analytics-chart-column" aria-hidden="true">
            <div class="analytics-chart-area" style="--chart-fill:${(value ?? 0) / ceiling * 100}%">
              <i class="analytics-chart-bar"></i>
              <b class="analytics-chart-value">${value === null ? "—" : esc(format(value))}</b>
            </div>
            <small>${esc(period)}</small>
          </div>`).join("")}
        </div>
      </div>
    </div>`;
  }
  const ordersPer100Visits = (orders, visitors, hasVisitors) =>
    hasVisitors && visitors > 0 ? ((orders / visitors) * 100).toFixed(1) : "—";
  const pctDelta = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
  const deltaPill = (pct, suffix = "") => {
    if (pct === null || pct === undefined || Number.isNaN(pct)) return "—";
    const cls = pct > 0 ? "delta-up" : pct < 0 ? "delta-down" : "delta-flat";
    const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
    return `<span class="delta-pill ${cls}">${sign}${Math.abs(pct).toFixed(1)}%${suffix ? " " + esc(suffix) : ""}</span>`;
  };
  const regionNames = typeof Intl !== "undefined" && Intl.DisplayNames ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
  const countryLabel = (code) => {
    const s = String(code || "").trim();
    if (!s) return "Unknown";
    if (regionNames && /^[A-Za-z]{2}$/.test(s)) {
      try {
        return regionNames.of(s.toUpperCase()) || s;
      } catch {}
    }
    return s;
  };
  const kindLabel = (k) => ({ product: "Product", category: "Category", tag: "Tag", blog: "Blog", home: "Home" }[k] || "Page");
  const safePathUrl = (p) => {
    const s = String(p || "");
    return s.startsWith("/") && !s.startsWith("//") ? s : "/";
  };

  let showAllAnalyticsMonths = false;

  function buildBusinessInsights(data) {
    const l7 = data.last7Days || {};
    const bd = data.breakdowns || {};
    const pages = bd.topPages || [];
    const refs = bd.referrers || [];
    const devs = bd.devices || [];
    const countries = bd.countries || [];
    const lowLimit = data.lowStock > 0 ? data.lowStock : lowStock;
    const list = [];

    const restockAlerts = pages
      .filter((p) => p.kind === "product" && p.productId && p.stock !== null && p.stock !== undefined && p.stock <= lowLimit)
      .slice(0, 2);
    for (const p of restockAlerts) {
      const name = esc(p.title || p.path);
      const status = p.stock === 0 ? "is <strong>Sold out</strong>" : `has only <strong>${p.stock} left</strong>`;
      const action = p.stock === 0 ? "Restock now →" : "Update stock →";
      list.push({
        alert: true,
        html: `<strong>Stock opportunity:</strong> ${name} got <strong>${fmtNum(p.visits)} visits</strong> this week and ${status}. <a class="link" href="#product/${p.productId}">${action}</a>`,
      });
    }

    const totalRef = refs.reduce((s, r) => s + (r.visits || 0), 0);
    if (refs.length > 0 && totalRef > 0) {
      const topRef = refs[0];
      const pct = ((topRef.visits / totalRef) * 100).toFixed(0);
      list.push({
        html: `<strong>Main traffic source:</strong> ${pct}% of shoppers arrived from <strong>${esc(topRef.source)}</strong> (${fmtNum(topRef.visits)} visits).`,
      });
      if ((l7.visitors || 0) > 0 && !refs.some((r) => r.source === "Facebook")) {
        list.push({
          html: `<strong>Growth tip:</strong> <strong>Facebook</strong> sent 0 visits this week — sharing your top products on your Facebook page can bring quick local buyers.`,
        });
      }
    }

    const topProduct = pages.find((p) => p.kind === "product") || pages.find((p) => p.path !== "/");
    if (topProduct) {
      const title = esc(topProduct.title || topProduct.path);
      const soldPart = topProduct.sold30d > 0 ? ` (${fmtNum(topProduct.sold30d)} sold in 30 days)` : "";
      const link = topProduct.productId ? ` <a class="link" href="#product/${topProduct.productId}">View product →</a>` : "";
      list.push({
        html: `<strong>Most popular interest:</strong> <strong>${title}</strong> drew <strong>${fmtNum(topProduct.visits)} visits</strong> this week${soldPart}.${link}`,
      });
    }

    const totalDev = devs.reduce((s, d) => s + (d.visits || 0), 0);
    const totalCountry = countries.reduce((s, c) => s + (c.visits || 0), 0);
    const mobileRow = devs.find((d) => /mobile/i.test(d.device || ""));
    const bdRow = countries.find((c) => /^(bd|bangladesh)$/i.test(String(c.country || "").trim()));
    const audienceParts = [];
    if (mobileRow && totalDev > 0) {
      audienceParts.push(`<strong>${((mobileRow.visits / totalDev) * 100).toFixed(0)}%</strong> browse on <strong>Mobile phones</strong>`);
    }
    if (bdRow && totalCountry > 0) {
      audienceParts.push(`<strong>${((bdRow.visits / totalCountry) * 100).toFixed(0)}%</strong> (${fmtNum(bdRow.visits)} visits) are in <strong>Bangladesh</strong>`);
    }
    if (audienceParts.length) {
      list.push({ html: `<strong>Your shoppers:</strong> ${audienceParts.join(", and ")}.` });
    }

    if (l7.delivered > 0) {
      const aov = money(Math.round(l7.sales / l7.delivered));
      list.push({ html: `<strong>Order value:</strong> Delivered orders averaged <strong>${aov}</strong> over the last 7 days.` });
    } else if ((l7.visitors || 0) >= 20 && (l7.orders || 0) === 0) {
      list.push({
        html: `<strong>Online checkout check:</strong> <strong>${fmtNum(l7.visitors)} people</strong> visited in the last 7 days with 0 online orders — check WhatsApp/phone orders and verify delivery fees and pricing on your most-viewed items.`,
      });
    }
    return list;
  }

  function renderMeters(items, labelFn, emptyMsg) {
    if (!items || !items.length) return `<p class="empty-state">${esc(emptyMsg)}</p>`;
    const total = items.reduce((sum, x) => sum + (x.visits || 0), 0);
    const peak = Math.max(...items.map((x) => x.visits || 0), 1);
    return `<div class="meter-list">${items.map((x) => {
      const visits = x.visits || 0;
      const pct = total > 0 ? ((visits / total) * 100).toFixed(1) : "0.0";
      const width = (visits / peak) * 100;
      return `<div class="meter-row">
        <div class="meter-head"><span>${esc(labelFn(x))}</span><b>${fmtNum(visits)} <small>(${pct}%)</small></b></div>
        <div class="meter-track" aria-hidden="true"><span class="meter-fill" style="width:${width}%"></span></div>
      </div>`;
    }).join("")}</div>`;
  }

  function renderAnalytics(data, refreshing = false) {
    const today = data.today || {};
    const yesterday = data.yesterday || {};
    const l7 = data.last7Days || { days: [] };
    const days = Array.isArray(l7.days) ? l7.days : [];
    const months = Array.isArray(data.months) ? data.months : [];
    const curMonth = months.at(-1) || {};
    const bd = data.breakdowns || {};
    const lowLimit = data.lowStock > 0 ? data.lowStock : lowStock;

    const todayDelta = today.hasVisitors && yesterday.hasVisitors ? pctDelta(today.visitors, yesterday.visitors) : null;
    const todayTrendText = todayDelta !== null
      ? `${todayDelta >= 0 ? "Up" : "Down"} ${Math.abs(todayDelta).toFixed(0)}% vs yesterday`
      : yesterday.hasVisitors
        ? `Yesterday: ${fmtNum(yesterday.visitors)}`
        : "";
    const todaySub = today.hasVisitors
      ? `${fmtNum(today.pageviews)} page views${todayTrendText ? ` · ${todayTrendText}` : ""}`
      : refreshing ? "Checking today's visits…" : data.configured ? "Today's count is pending" : "Visitor tracking setup";

    const l7Delta = l7.daysRecorded > 0 && l7.prevDaysRecorded >= 7 ? pctDelta(l7.visitors, l7.prevVisitors) : null;
    const pace7 = l7.daysRecorded > 0 ? Math.round(l7.visitors / l7.daysRecorded) : 0;
    const l7Sub = l7.daysRecorded > 0
      ? `${fmtNum(l7.pageviews)} views · ~${fmtNum(pace7)}/day` + (l7Delta !== null ? ` · ${l7Delta >= 0 ? "Up" : "Down"} ${Math.abs(l7Delta).toFixed(0)}% vs prev week` : "")
      : "No visitor history yet";

    const sales7Sub = `${fmtNum(l7.delivered)} delivered${l7.delivered > 0 ? ` · ${money(Math.round(l7.sales / l7.delivered))} avg.` : ""}`;

    const curMonthOrders = `${fmtNum(curMonth.orders)} placed · ${money(curMonth.sales)} delivered sales`;
    const curMonthSub = curMonth.daysRecorded > 0
      ? `${curMonth.avgPerDay ?? "—"} visitors/day · ${curMonthOrders}` +
        (curMonth.changePct !== null && curMonth.changePct !== undefined
          ? ` · ${curMonth.changePct >= 0 ? "Up" : "Down"} ${Math.abs(curMonth.changePct).toFixed(0)}% vs last month`
          : "")
      : curMonthOrders;

    const statTile = (label, value, sub, primary = false) =>
      `<div class="tile${primary ? " primary" : ""}"><b>${esc(value)}</b><span>${esc(label)}</span><small class="tile-sub">${esc(sub)}</small></div>`;

    const insights = buildBusinessInsights(data);

    const rawCountries = bd.countries || [];
    const shownCountries = rawCountries.slice(0, 5).map((c) => ({ ...c, label: countryLabel(c.country) }));
    if (rawCountries.length > 5) {
      const restVisits = rawCountries.slice(5).reduce((s, c) => s + (c.visits || 0), 0);
      const restViews = rawCountries.slice(5).reduce((s, c) => s + (c.pageviews || 0), 0);
      if (restVisits > 0) shownCountries.push({ label: `Other countries (${rawCountries.length - 5})`, visits: restVisits, pageviews: restViews });
    }

    const activeMonths = months.filter((m, idx) => m.daysRecorded > 0 || m.orders > 0 || m.delivered > 0 || idx >= months.length - 3);
    const visibleMonths = showAllAnalyticsMonths ? months : activeMonths;
    const hasHiddenMonths = months.length > activeMonths.length;
    const loadingBreakdowns = refreshing ? "Checking Cloudflare for traffic details…" : "";

    const stockBadge = (p) => {
      if (p.kind !== "product" || p.stock === null || p.stock === undefined) return "—";
      if (p.stock === 0) return `<span class="stock-pill stock-out">Sold out</span>`;
      if (p.stock <= lowLimit) return `<span class="stock-pill stock-low">Low (${p.stock} left)</span>`;
      return `<span class="stock-pill stock-ok">In stock (${p.stock})</span>`;
    };

    view().innerHTML = `
      <div class="panel analytics-status">
        <div class="analytics-status-meta">
          <span class="analytics-badge${data.configured ? " live" : ""}">${data.configured ? '<i class="analytics-dot" aria-hidden="true"></i>Traffic from Cloudflare' : "Showing saved traffic and shop orders"}</span>
          ${data.syncedAt ? `<small>Updated: ${esc(when(data.syncedAt))} (Bangladesh time)</small>` : ""}
          ${refreshing ? '<small role="status">Checking for new visitor data…</small>' : ""}
        </div>
        ${data.configured ? `<button type="button" id="refresh-analytics" class="btn ghost" ${refreshing ? "disabled" : ""}>${refreshing ? "Updating…" : "Update numbers"}</button>` : ""}
      </div>
      ${data.syncError ? `<p class="hint-box warn" role="status">${esc(data.syncError)} Showing saved daily history.</p>` : ""}
      ${!data.configured ? `<div class="hint-box"><strong>Setup needed for visitor counts:</strong> Set <code>${esc((data.missingConfig || []).join(", "))}</code> on Render and <code>CLOUDFLARE_WEB_ANALYTICS_TOKEN</code> in GitHub Actions variables, then publish once. Orders and sales below already come from your live shop.</div>` : ""}
      <div class="tiles analytics-tiles">
        ${statTile("Visitors today", today.hasVisitors ? fmtNum(today.visitors) : "—", todaySub, true)}
        ${statTile("Visitors, last 7 days", l7.daysRecorded > 0 ? fmtNum(l7.visitors) : "—", l7Sub)}
        ${statTile("Orders placed, last 7 days", fmtNum(l7.orders), "All order statuses")}
        ${statTile("Delivered sales, last 7 days", money(l7.sales), sales7Sub)}
        ${statTile(`This month (${curMonth.label || ""})`, curMonth.daysRecorded > 0 ? fmtNum(curMonth.visitors) : "—", curMonthSub)}
      </div>
      <div class="panel analytics-panel">
        <h3>Last 7 days — day by day (Bangladesh time)</h3>
        ${days.some(day => day.hasVisitors)
          ? renderBarChart(days.map(day => ({ label: `${shortWeekday(day.day)} ${day.day.slice(8)}`, value: day.hasVisitors ? day.visitors : null })), "Daily visitors")
          : `<p class="empty-state">No visitor counts recorded in the last 7 days yet.</p>`}
        <div class="scroll"><table class="tbl"><thead><tr><th scope="col">Date</th><th scope="col">Visitors</th><th scope="col">Page views</th><th scope="col">Orders placed</th><th scope="col">Orders delivered</th><th scope="col">Delivered sales</th><th scope="col">Orders per 100 visits</th></tr></thead><tbody>
          ${[...days].reverse().map((x) => `<tr>
            <td>${esc(shortDay(x.day))}${x.day === today.day ? ' <span class="tag">Today</span>' : ""}</td>
            <td>${x.hasVisitors ? fmtNum(x.visitors) + (x.sampleRate > 1 ? " <small>(est.)</small>" : "") : "—"}</td>
            <td>${x.hasVisitors ? fmtNum(x.pageviews) : "—"}</td>
            <td>${fmtNum(x.orders)}</td>
            <td>${fmtNum(x.delivered)}</td>
            <td>${money(x.sales)}</td>
            <td>${ordersPer100Visits(x.orders, x.visitors, x.hasVisitors)}</td>
          </tr>`).join("")}
        </tbody></table></div>
      </div>
      <div class="panel analytics-panel">
        <div class="panel-head-row">
          <h3>Month-by-month growth</h3>
          ${hasHiddenMonths ? `<button type="button" id="toggle-months" class="btn ghost small analytics-toggle">${showAllAnalyticsMonths ? "Show active months only" : "Show all 12 months"}</button>` : ""}
        </div>
        ${visibleMonths.some(month => month.daysRecorded > 0)
          ? renderBarChart(visibleMonths.map(month => ({ label: month.label, value: month.daysRecorded > 0 ? month.visitors : null })), "Monthly visitors", fmtNum, true)
          : `<p class="empty-state">Monthly visitor chart will fill automatically as daily logs build up.</p>`}
        <div class="scroll"><table class="tbl"><thead><tr><th scope="col">Month</th><th scope="col">Visitors</th><th scope="col">vs last month</th><th scope="col">Avg / day</th><th scope="col">Orders placed</th><th scope="col">Orders delivered</th><th scope="col">Delivered sales</th><th scope="col">Avg. delivered order</th><th scope="col">Days tracked</th></tr></thead><tbody>
          ${[...visibleMonths].reverse().map((m) => `<tr>
            <td>${esc(m.label)}${m.current ? ' <span class="tag">This month</span>' : ""}</td>
            <td>${m.daysRecorded > 0 ? fmtNum(m.visitors) : "—"}</td>
            <td>${deltaPill(m.changePct)}</td>
            <td>${m.avgPerDay !== null && m.avgPerDay !== undefined ? fmtNum(m.avgPerDay) : "—"}</td>
            <td>${fmtNum(m.orders)}</td>
            <td>${fmtNum(m.delivered)}</td>
            <td>${money(m.sales)}</td>
            <td>${m.delivered > 0 ? money(Math.round(m.sales / m.delivered)) : "—"}</td>
            <td><small>${m.daysRecorded} of ${m.daysInPeriod} days${m.sampledDays > 0 ? ` · ${m.sampledDays} est.` : ""}</small></td>
          </tr>`).join("")}
        </tbody></table></div>
      </div>
      ${insights.length ? `<div class="panel insights-panel">
        <h3>Key business takeaways</h3>
        <ul class="insight-list">${insights.map((it) => `<li class="insight-item${it.alert ? " alert" : ""}">${it.html}</li>`).join("")}</ul>
      </div>` : ""}
      <div class="split">
        <div class="panel">
          <h3>Where shoppers come from (last 7 days)</h3>
          ${renderMeters(bd.referrers || [], (r) => r.source, loadingBreakdowns || (data.configured ? "No traffic source data yet." : "Connect visitor tracking to see where shoppers come from."))}
          ${(bd.referrers || []).length ? `<p class="fhelp">“Direct / shared link” includes people typing your web address or tapping a link shared on WhatsApp or Messenger.</p>` : ""}
        </div>
        <div class="panel">
          <h3>Phone vs. computer &amp; locations</h3>
          <h4 class="subchart-head">Devices</h4>
          ${renderMeters(bd.devices || [], (x) => x.device, loadingBreakdowns || (data.configured ? "No device data yet." : "Available after connecting visitor tracking."))}
          <h4 class="subchart-head">Shopper countries</h4>
          ${renderMeters(shownCountries, (c) => c.label, loadingBreakdowns || (data.configured ? "No location data yet." : "Available after connecting visitor tracking."))}
        </div>
      </div>
      <div class="panel analytics-panel">
        <h3>What shoppers viewed most (last 7 days)</h3>
        ${(bd.topPages || []).length
          ? `<div class="scroll"><table class="tbl"><thead><tr><th scope="col">Product or page</th><th scope="col">Type</th><th scope="col">Visits</th><th scope="col">Price</th><th scope="col">Stock</th><th scope="col">30d sold</th><th scope="col">Action</th></tr></thead><tbody>${bd.topPages.map((p) => {
              const title = p.title || p.path;
              const price = p.price !== null && p.price !== undefined ? money(p.price) : "—";
              const sold = p.kind === "product" ? fmtNum(p.sold30d || 0) : "—";
              const action = p.productId
                ? `<a class="link" href="#product/${p.productId}">Edit</a>`
                : `<a class="link" href="${esc(safePathUrl(p.path))}" target="_blank" rel="noopener">Open ↗</a>`;
              return `<tr>
                <td><b>${esc(title)}</b></td>
                <td><span class="kind-pill">${esc(kindLabel(p.kind))}</span></td>
                <td>${fmtNum(p.visits)}</td>
                <td>${price}</td>
                <td>${stockBadge(p)}</td>
                <td>${sold}</td>
                <td>${action}</td>
              </tr>`;
            }).join("")}</tbody></table></div>`
          : `<p class="empty-state">${loadingBreakdowns || (data.configured ? "No page visits recorded in the last 7 days yet." : "Available after connecting visitor tracking.")}</p>`}
      </div>
      <details class="optional-fields">
        <summary>How these numbers are counted &amp; Google Search keywords</summary>
        <p class="fhelp">Cloudflare reports visits and page views from tracked storefront pages. A visit can include multiple page views. The totals may miss visits when a browser blocks tracking.</p>
        <p class="fhelp">Orders placed include every checkout that created an order. Sales use the order total, including delivery fees and applying discounts, on the day the order was marked Delivered. Marking an order Returned removes it from delivered sales.</p>
        <p class="fhelp"><strong>Want to see which Google keywords bring customers?</strong> Open Google Search Console and check <em>Performance → Search results</em>.</p>
        <p><a class="btn ghost small" href="https://search.google.com/search-console" target="_blank" rel="noopener">Open Google Search Console ↗</a></p>
      </details>`;

    const toggleBtn = $("#toggle-months");
    if (toggleBtn) {
      toggleBtn.onclick = () => {
        showAllAnalyticsMonths = !showAllAnalyticsMonths;
        renderAnalytics(data, refreshing);
        $("#toggle-months")?.focus({ preventScroll: true });
      };
    }

    const refreshBtn = $("#refresh-analytics");
    if (refreshBtn && !refreshing) refreshBtn.onclick = () => refreshAnalytics(data, false);
  }

  async function refreshAnalytics(data, automatic) {
    const generation = navigationGeneration;
    const currentToken = token;
    const isOpen = () => generation === navigationGeneration && token === currentToken && !$("#app").hidden;
    const restoreRefreshFocus = document.activeElement?.id === "refresh-analytics";
    renderAnalytics(data, true);
    try {
      const fresh = await api(automatic ? "/analytics/sync?auto=1" : "/analytics/sync", { method: "POST", body: {} });
      if (!isOpen()) return;
      renderAnalytics(fresh);
      if (!automatic && !fresh.stale) say("Store numbers updated.", 4000);
    } catch (error) {
      if (!isOpen()) return;
      if (error.auth) logout(error.message);
      else renderAnalytics({ ...data, syncError: "Could not refresh visitor data." });
    } finally {
      if (isOpen() && restoreRefreshFocus && document.activeElement === document.body) {
        $("#refresh-analytics")?.focus({ preventScroll: true });
      }
    }
  }

  const analytics = run(async () => {
    const data = await api("/analytics");
    if (data.configured && data.refreshDue) void refreshAnalytics(data, true);
    else renderAnalytics(data);
  });

  const operations = run(async () => {
    const [ops, mail, photos, pub] = await Promise.all([api("/operations"), api("/notifications"), api("/image/status"), api("/publish")]);
    publication = { dirty: !!pub.dirty, latest: pub.latest || null, history: Array.isArray(pub.history) ? pub.history : [] };
    const count = ops.checkoutResponses;
    const states = { pending: "Pending", sending: "Sending", accepted: "Accepted by Brevo", failed: "Failed", uncertain: "Check Brevo before retrying" };
    const mailKinds = {
      owner: "Shop · new order", customer: "Customer · receipt",
      customer_shipped: "Customer · shipped",
      customer_cancelled: "Customer · cancelled", customer_returned: "Customer · returned",
    };
    view().innerHTML = `<div class="panel" id="pub-panel"></div>
    <div class="panel"><h3>API and checkout</h3>
      <p>${ops.ready ? "API ready" : "API starting"} · Build <code>${esc(ops.version)}</code></p>
      <p>Checkout responses since startup: ${count["2xx"]} successful, ${count["4xx"]} request errors, ${count["5xx"]} service errors.</p>
    </div><div class="panel"><h3>Order email</h3><p>${mail.enabled ? "Order email enabled" : "Order email paused or unavailable"} · ${mail.today} recipient attempts today (UTC).</p>
      ${mail.testConfigured ? '<button type="button" id="testmail" class="btn ghost">Send test email</button>' : ""}
      <div class="scroll"><table class="tbl"><thead><tr><th scope="col">Order</th><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Attempts</th><th scope="col">Action</th></tr></thead><tbody>
      ${mail.notifications.map(m => `<tr><td>${esc(m.order)}</td><td>${esc(mailKinds[m.kind] || m.kind)}</td><td>${esc(states[m.state])}${m.outcome ? `<br><small>${esc(m.outcome.replaceAll("_", " "))}</small>` : ""}</td><td>${m.attempts}/3</td><td>
        ${mail.enabled && m.attempts < 3 && ["pending", "failed", "uncertain"].includes(m.state) ? `<button type="button" class="btn ghost" data-retry-mail="${m.id}" data-state="${esc(m.state)}" aria-label="Retry ${esc(mailKinds[m.kind] || m.kind)} email for ${esc(m.order)}">Retry</button>` : ""}
        ${m.state === "uncertain" ? `<small>Brevo tag: lb-order-mail-${m.id}</small>` : ""}
      </td></tr>`).join("") || '<tr><td colspan="5">There are no order notifications yet.</td></tr>'}
      </tbody></table></div></div>`;
    view().insertAdjacentHTML("beforeend", `<div class="panel"><h3>Product photo storage</h3>
      <p>${photos.pending} upload reservations awaiting cleanup. ${photos.retired} retired photo references are tracked for review or rollback.</p>
      <button type="button" id="sweep-photos" class="btn ghost">Check photo cleanup</button></div>`);
    renderPublication();
    $("#sweep-photos").onclick = run(async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await api("/image/cleanup", { body: {} });
        await operations();
        say("Photo cleanup checked. Published and shared photos are protected.");
      } finally { button.disabled = false; }
    });
    const test = $("#testmail");
    if (test) test.onclick = run(async () => {
      test.disabled = true;
      try {
        await api("/notifications/test", { method: "POST", body: {} });
        say("Brevo accepted the test. Check the controlled inbox.");
      } finally { test.disabled = false; }
    });
    $$("[data-retry-mail]").forEach(button => {
      button.onclick = run(async () => {
        const verified = button.dataset.state === "uncertain";
        if (verified && !confirm("Check Transactional Logs in Brevo using the tag in this row. Retry only if you confirmed Brevo did not accept the earlier attempt.")) return;
        button.disabled = true;
        try {
          await api(`/notifications/${button.dataset.retryMail}/retry`, { method: "POST", body: { verifiedMissing: verified } });
          await operations();
        } finally { button.disabled = false; }
      });
    });
  });

  // ---- Orders ----

  const orderFilter = { q: "", status: "", from: "", to: "", page: 0 };
  const query = () => new URLSearchParams(Object.entries(orderFilter).filter(([, v]) => v !== "" && v !== 0)).toString();
  const orderAddressLines = (order) => order.address_lines || [order.address || ""];

  const orders = run(async (statusArg) => {
    if (statusArg === "all") {
      orderFilter.status = "";
      orderFilter.q = "";
      orderFilter.page = 0;
    } else if (statusArg && STATUSES.includes(statusArg)) {
      orderFilter.status = statusArg;
      orderFilter.q = "";
      orderFilter.page = 0;
    }
    view().innerHTML = `<div class="toolbar">
      <input id="oq" type="search" placeholder="Search order #, phone, name or address" value="${esc(orderFilter.q)}" aria-label="Search orders">
      <select id="ost" aria-label="Filter by status"><option value="">All statuses</option>${statusOptions(orderFilter.status)}</select>
      <label class="check toolbar-date">From <input id="ofrom" type="date" value="${esc(orderFilter.from)}"></label><label class="check toolbar-date">To <input id="oto" type="date" value="${esc(orderFilter.to)}"></label>
      <button class="btn ghost" id="csv">Download Excel CSV</button></div><div id="olist"><div class="panel empty-state">Loading…</div></div>`;
    const reload = () => {
      orderFilter.page = 0;
      drawOrders();
    };
    let t;
    $("#oq").oninput = (e) => {
      clearTimeout(t);
      t = setTimeout(() => {
        orderFilter.q = e.target.value;
        reload();
      }, 300);
    };
    $("#ost").onchange = (e) => {
      orderFilter.status = e.target.value;
      reload();
    };
    $("#ofrom").onchange = (e) => {
      orderFilter.from = e.target.value;
      reload();
    };
    $("#oto").onchange = (e) => {
      orderFilter.to = e.target.value;
      reload();
    };
    $("#csv").onclick = run(async () => {
      const r = await api("/orders.csv?" + query(), { raw: true });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
    await drawOrders();
  });

  const drawOrders = run(async (focusOrder) => {
    if (unsaved && $("form[data-n]", view()) && !confirm(LEAVE)) return;
    unsaved = false;
    const res = await api("/orders?" + query());
    const l = res.orders;
    const pages = Math.ceil(res.total / res.size);
    const closed = (status) => status === "cancelled" || status === "returned";
    const emailUpdates = new Map([["shipped", "shipping"], ["cancelled", "cancellation"], ["returned", "return"]]);
    $("#olist").innerHTML = `<div class="summary-bar"><span><b>${res.total}</b> matching orders · <b>${money(res.sales)}</b> delivered sales</span></div>
    <div class="scroll"><table class="tbl"><thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col">Total</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>
    ${l.map((o) => `<tr data-order-row>
      <td data-l="Order"><b>${esc(o.number)}</b><br><small>${esc(when(o.created_at))}</small></td>
      <td data-l="Customer">${esc(o.name)} ${o.same_phone > 1 ? `<a class="tag" href="#orders" data-phone="${esc(o.phone)}">${o.same_phone} orders</a>` : ""}${o.bad_phone > 0 ? ` <span class="tag warn">${o.bad_phone} cancelled or returned</span>` : ""}<br><a class="link" href="tel:${esc(o.phone)}">${esc(o.phone)}</a></td>
      <td data-l="Total">${money(o.total)}<br><small>${esc(o.payment)}</small></td>
      <td data-l="Status"><span class="tag ${esc(o.status)}">${esc(statusLabel(o.status))}</span></td>
      <td class="actions"><button type="button" class="link" data-more="${esc(o.number)}" aria-expanded="false" aria-controls="d-${esc(o.number)}">Manage</button> <button type="button" class="link" data-invoice="${esc(o.number)}" aria-haspopup="dialog">Invoice</button></td>
    </tr>
    <tr id="d-${esc(o.number)}" class="detail-row" hidden><td colspan="5">
      <div class="order-details">
        <section><h3>Delivery address</h3><p class="order-address">${esc(orderAddressLines(o).join("\n"))}</p>
          ${o.note ? `<p class="order-address"><b>Landmark or delivery instructions</b><br>${esc(o.note)}</p>` : ""}
          <button type="button" class="btn ghost small" data-copy="${esc(o.number)}">Copy address</button></section>
        <section><h3>Items &amp; payment</h3><p>${(o.items || []).map((i) => `${esc(i.name)} × ${i.qty}`).join("<br>")}
          ${o.area ? `<br>Delivery area · ${esc(o.area)}` : ""}
          ${o.discount ? `<br>${money(o.discount)} off (${esc(o.coupon)})` : ""}
          ${o.txn_id ? `<br>Transaction reference: ${esc(o.txn_id)}` : ""}
          ${o.txn_id && o.status === "pending" ? '<strong class="order-payment-note">Verify this transaction in your payment account before confirming.</strong>' : ""}</p></section>
      </div>
      <form class="order-edit" data-n="${esc(o.number)}">
        <label class="field"><span class="flabel">Order status</span><select name="status">${statusOptions(o.status, closed(o.status) ? STATUSES.filter(closed) : STATUSES)}</select></label>
        ${field("Courier", "courier", o.courier, "", "text", "Shown on order tracking.")}
        ${field("Tracking number", "tracking", o.tracking, "", "text", "Add it before marking shipped if available.")}
        ${field("Private note", "adminNote", o.admin_note, "", "text", "Staff only.")}
        <div class="order-save"><p class="order-mail-note" aria-live="polite">${o.email ? `Order email: ${esc(o.email)}` : "No customer email on this order."}</p>
          <button type="submit" class="btn" disabled>Save order</button></div>
      </form>
    </td></tr>`).join("") || `<tr><td colspan="5" class="empty-cell">No orders match these filters.</td></tr>`}</tbody></table></div>
    ${pages > 1 ? `<div class="pager"><button class="btn ghost" id="prev" ${orderFilter.page ? "" : "disabled"}>Previous</button> Page ${orderFilter.page + 1} of ${pages} <button class="btn ghost" id="next" ${orderFilter.page + 1 < pages ? "" : "disabled"}>Next</button></div>` : ""}`;
    if ($("#prev")) {
      $("#prev").onclick = () => {
        orderFilter.page--;
        drawOrders();
      };
      $("#next").onclick = () => {
        orderFilter.page++;
        drawOrders();
      };
    }
    $$("[data-phone]").forEach((a) => {
      a.onclick = () => {
        orderFilter.q = a.dataset.phone;
        orderFilter.status = "";
        orderFilter.page = 0;
        orders();
      };
    });
    $$("[data-more]").forEach((b) => {
      b.onclick = () => {
        const open = $('[data-more][aria-expanded="true"]', view());
        if (open) {
          const previous = document.getElementById(open.getAttribute("aria-controls"));
          const form = $("form", previous);
          if (pendingActions.has(form)) return;
          if (unsaved) {
            if (!confirm(LEAVE)) return;
            form.reset();
            form.oninput();
            unsaved = false;
          }
          previous.hidden = true;
          open.setAttribute("aria-expanded", "false");
          if (open === b) return;
        }
        document.getElementById(b.getAttribute("aria-controls")).hidden = false;
        b.setAttribute("aria-expanded", "true");
      };
      if (b.dataset.more === focusOrder) b.focus();
    });
    $$("form[data-n]").forEach((form) => {
      const order = l.find((o) => o.number === form.dataset.n);
      const original = Object.fromEntries(new FormData(form));
      const changedFields = () => Object.fromEntries(
        [...new FormData(form)].filter(([key, value]) => value !== original[key])
      );
      const save = $("button[type=submit]", form);
      const mailNote = $(".order-mail-note", form);
      const recipientNote = mailNote.textContent;
      form.oninput = () => {
        const changed = changedFields();
        save.disabled = !Object.keys(changed).length || pendingActions.has(form);
        const emailUpdate = emailUpdates.get(changed.status);
        mailNote.textContent = emailUpdate && order.email
          ? `Saving can queue a ${emailUpdate} email to ${order.email}.`
          : recipientNote;
      };
      form.onsubmit = run(async () => {
        const changed = changedFields();
        if (!Object.keys(changed).length) return;
        if (!closed(order.status) && closed(changed.status) &&
          !confirm(`Mark ${order.number} as ${changed.status}? This returns the items to stock.`)) return;
        const result = await api("/orders/" + encodeURIComponent(order.number), {
          method: "PUT", body: { ...changed, expectedStatus: order.status },
        });
        unsaved = false;
        say(result.emailQueued ? "Order saved. Customer email queued." : "Order saved.");
        if (changed.status) counts();
        await drawOrders(order.number);
      });
    });
    $$("[data-copy]").forEach((b) => {
      b.onclick = async () => {
        const o = l.find((x) => x.number === b.dataset.copy);
        if (!o) return;
        const text = [o.name, o.phone, ...orderAddressLines(o), o.note && `Landmark or delivery instructions\n${o.note}`].filter(Boolean).join("\n");
        try {
          await navigator.clipboard.writeText(text);
          say(`Address copied for ${o.number}.`);
        } catch {
          prompt("Copy customer address:", text);
        }
      };
    });
    $$("[data-invoice]").forEach((button) => {
      button.onclick = () => showInvoice(l.find((entry) => entry.number === button.dataset.invoice));
    });
  });

  function showInvoice(order) {
    const dialog = $("#order-invoice");
    if (!dialog) return say("Reload Admin to view the invoice.");
    if (!order || dialog.open) return;
    const preview = $("#invoice-preview", dialog);
    const status = $(".invoice-status", dialog);
    const download = $("[data-invoice-download]", dialog);
    const retry = $("[data-invoice-retry]", dialog);
    const shop = site || {};
    const name = esc(shop.name || "LoverBaazar");
    const contact = [shop.phone, shop.email].filter(Boolean).map(esc).join(" · ");
    const date = new Date(order.created_at).toLocaleDateString("en-GB", {
      timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric",
    });
    const address = orderAddressLines(order).join("\n");
    const rows = (order.items || []).map(item => `<tr><td>${esc(item.name)}</td><td>${esc(item.qty)}</td><td>${money(item.price)}</td><td>${money(item.price * item.qty)}</td></tr>`);
    preview.innerHTML = `<header class="invoice-header">
      <div class="invoice-shop">
        <img src="${esc(shop.logo || "/logo/primary-logo-80.webp")}" alt="" width="44" height="44">
        <div><strong>${name}</strong>${shop.address ? `<p>${esc(shop.address)}</p>` : ""}</div>
      </div>
      <div class="invoice-heading"><h2>Invoice</h2><p class="invoice-number">${esc(order.number)}</p>
        <time datetime="${esc(order.created_at)}">${esc(date)}</time>
      </div>
    </header>
    <div class="invoice-details">
      <section class="invoice-customer"><h3>Deliver to</h3>
        <p class="order-address"><strong>${esc(order.name)}</strong><br>${esc(address)}<br>${esc(order.phone)}</p>
      </section>
      <section><h3>Order details</h3><dl class="invoice-facts">
        <div><dt>Order status</dt><dd>${esc(statusLabel(order.status))}</dd></div>
        <div><dt>Payment method</dt><dd>${esc(order.payment)}</dd></div>
        ${order.area ? `<div><dt>Delivery area</dt><dd>${esc(order.area)}</dd></div>` : ""}
        ${order.txn_id ? `<div><dt>Transaction reference</dt><dd>${esc(order.txn_id)}</dd></div>` : ""}
      </dl></section>
    </div>
    <table class="invoice-items">
      <thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Unit price</th><th scope="col">Amount</th></tr></thead>
      <tbody>${rows.join("")}</tbody>
    </table>
    <dl class="invoice-totals">
      <div><dt>Subtotal</dt><dd>${money(order.subtotal)}</dd></div>
      ${order.discount ? `<div><dt>Discount${order.coupon ? ` (${esc(order.coupon)})` : ""}</dt><dd>−${money(order.discount)}</dd></div>` : ""}
      <div><dt>Delivery charge</dt><dd>${order.shipping ? money(order.shipping) : "Free"}</dd></div>
      <div class="invoice-total"><dt>Order total</dt><dd>${money(order.total)}</dd></div>
    </dl>
    <div class="invoice-footer">
      <p class="invoice-thanks">Thank you for shopping with ${name}.</p>
      ${contact ? `<p>Questions about your order? ${contact}</p>` : ""}
    </div>`;
    let active = true;
    let pdfURL;
    let cancel;
    const prepare = async () => {
      status.textContent = "Preparing PDF…";
      retry.hidden = true;
      const cancelled = new Promise((_, reject) => { cancel = reject; });
      const timer = setTimeout(cancel, 15000);
      try {
        const pdf = await Promise.race([
          import("/invoice.js").then(({ createInvoicePDF }) => createInvoicePDF(order, shop)),
          cancelled,
        ]);
        if (!active || !dialog.open) return;
        pdfURL = URL.createObjectURL(pdf);
        download.href = pdfURL;
        download.download = String(order.number || "invoice").replace(/[^a-z0-9_-]+/gi, "-") + ".pdf";
        download.hidden = false;
        status.textContent = "PDF ready";
      } catch {
        if (active && dialog.open) {
          retry.hidden = false;
          status.textContent = "Could not prepare the PDF.";
        }
      } finally {
        clearTimeout(timer);
      }
    };
    dialog.onclose = () => {
      active = false;
      cancel?.();
      if (pdfURL) URL.revokeObjectURL(pdfURL);
      download.removeAttribute("href");
      download.hidden = true;
      retry.hidden = true;
      retry.onclick = null;
      status.textContent = "";
      preview.replaceChildren();
    };
    retry.onclick = prepare;
    dialog.setAttribute("aria-label", `Invoice ${order.number}`);
    dialog.showModal();
    void prepare();
  }

  // ---- Products ----

  const productFilter = { q: "", cat: "", show: "", limit: 50 };

  const products = run(async () => {
    await ensureCatalog();
    view().innerHTML = `<div class="toolbar"><button class="btn" id="new">Add product</button>
      <input id="pq" type="search" placeholder="Search name or SKU" value="${esc(productFilter.q)}" aria-label="Search products">
      <select id="pcat" aria-label="Category"><option value="">All categories</option>${categories.map((c) => `<option value="${esc(c.slug)}" ${c.slug === productFilter.cat ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
      <select id="pshow" aria-label="Show"><option value="">All products</option><option value="offer">On offer</option><option value="low">Low stock</option><option value="out">Sold out</option><option value="hidden">Hidden</option></select>
      <span class="toolbar-count" id="pcount"></span></div>
      <div class="scroll"><table class="tbl"><tr><th></th><th>Product</th><th>Price</th><th>Old price</th><th>Stock</th><th>Visible</th><th></th></tr><tbody id="rows"></tbody></table></div><button class="btn ghost more" id="pmore" hidden>Show more</button>`;
    $("#pshow").value = productFilter.show;
    $("#new").onclick = () =>
      editProduct({ cats: [], images: [], attrs: [], active: true, price: 0, regular: 0, stock: 0, name: "", slug: "" }, true);
    const on = (id, key) => {
      $(id).oninput = (e) => {
        productFilter[key] = e.target.value;
        productFilter.limit = 50;
        drawProducts();
      };
    };
    on("#pq", "q");
    on("#pcat", "cat");
    on("#pshow", "show");
    $("#pmore").onclick = () => {
      productFilter.limit += 50;
      drawProducts();
    };
    drawProducts();
  });

  function drawProducts() {
    const { q, cat, show, limit } = productFilter;
    const text = q.toLowerCase();
    const low = lowStock;
    const l = allProducts.filter(
      (p) =>
        (p.name + " " + (p.sku || "")).toLowerCase().includes(text) &&
        (!cat || (p.cats || []).includes(cat)) &&
        (!show ||
          (show === "offer" && p.regular > p.price) ||
          (show === "low" && p.stock > 0 && p.stock <= low) ||
          (show === "out" && p.stock === 0) ||
          (show === "hidden" && !p.active)),
    );
    const shown = Math.min(l.length, limit);
    if ($("#pcount")) {
      $("#pcount").textContent =
        l.length === allProducts.length
          ? `Showing ${shown} of ${l.length} products`
          : `Showing ${shown} of ${l.length} matching (${allProducts.length} total)`;
    }
    $("#rows").innerHTML =
      l
        .slice(0, limit)
        .map(
          (p) => `<tr data-id="${p.id}" class="${p.active ? "" : "off"}">
      <td><img class="mini" src="${esc(p.images?.[0]?.thumb || p.images?.[0]?.src || "/placeholder.svg")}" alt="" loading="lazy" decoding="async" width="44" height="44"></td>
      <td><button type="button" class="link prod-title" data-e="${p.id}">${esc(p.name)}</button>${p.regular > p.price ? ` <span class="tag delivered prod-offer-pill">−${Math.round(((p.regular - p.price) / p.regular) * 100)}%</span>` : ""}</td>
      <td data-l="Price"><input class="num" type="number" min="0" step="1" inputmode="numeric" data-q="price" value="${p.price}" aria-label="Price of ${esc(p.name)}"></td>
      <td data-l="Old price"><input class="num" type="number" min="0" step="1" inputmode="numeric" data-q="regular" value="${p.regular}" aria-label="Old price of ${esc(p.name)}"></td>
      <td data-l="Stock"><input class="num" type="number" min="0" step="1" inputmode="numeric" data-q="stock" value="${p.stock}" aria-label="Stock of ${esc(p.name)}"></td>
      <td data-l="Visible"><input type="checkbox" data-q="active" ${p.active ? "checked" : ""} aria-label="${esc(p.name)} visible in shop"></td>
      <td class="actions"><button class="link" data-e="${p.id}">Edit</button> <button class="link" data-dup="${p.id}">Copy</button> <a class="link" href="/product/${esc(p.slug)}/" target="_blank" rel="noopener">View</a></td></tr>`,
        )
        .join("") || `<tr><td colspan="7" class="empty-cell">No products match these filters.</td></tr>`;
    $("#pmore").hidden = l.length <= limit;
    const find = (id) => allProducts.find((p) => p.id === +id);
    $$("[data-e]").forEach((b) => {
      b.onclick = run(async () => { await ensureCatalog(true); editProduct(find(b.dataset.e)); });
    });
    $$("[data-dup]").forEach((b) => {
      b.onclick = () => {
        const p = find(b.dataset.dup);
        editProduct({ ...p, id: undefined, stock: 0, name: p.name + " copy", slug: p.slug + "-copy", sku: "", migrationBlocked: undefined, migrationIssues: undefined }, true);
      };
    });
    $$("[data-q]").forEach((i) => {
      i.onchange = run(async () => {
        if (i.disabled || !i.reportValidity()) return;
        const row = i.closest("tr"),
          p = find(row.dataset.id),
          key = i.dataset.q,
          body = {};
        if (key === "stock")
          body.stockDelta = (+i.value || 0) - p.stock; // never an absolute number: orders may have come in
        else if (key === "active") body.active = i.checked;
        else body[key] = Math.max(0, Math.floor(+i.value) || 0);
        // Lock this field while saving: two changes based on the same stock value would add twice.
        i.disabled = true;
        let r;
        try {
          r = await api("/products/" + p.id, { method: "PATCH", body });
        } catch (error) {
          if (key === "active") i.checked = p.active;
          else i.value = p[key];
          throw error;
        } finally {
          i.disabled = false;
        }
        const wasOffer = p.regular > p.price;
        if (key === "stock") {
          p.stock = r.stock;
          i.value = r.stock;
        } else if (key === "active") {
          p.active = i.checked;
          row.classList.toggle("off", !p.active);
        } else {
          p.price = r.price ?? (key === "price" ? body[key] : p.price);
          p.regular = r.regular ?? (key === "regular" ? body[key] : p.regular);
          const priceInp = $('[data-q="price"]', row);
          const regInp = $('[data-q="regular"]', row);
          if (priceInp) priceInp.value = p.price;
          if (regInp) regInp.value = p.regular;
          const titleCell = row.children[1];
          const oldPill = $(".prod-offer-pill", titleCell);
          if (p.regular > p.price) {
            const pct = Math.round(((p.regular - p.price) / p.regular) * 100);
            if (oldPill) oldPill.textContent = `−${pct}%`;
            else titleCell?.insertAdjacentHTML("beforeend", ` <span class="tag delivered prod-offer-pill">−${pct}%</span>`);
          } else {
            oldPill?.remove();
          }
        }
        if (wasOffer !== (p.regular > p.price)) publicationStatus();
        i.classList.add("saved");
        setTimeout(() => i.classList.remove("saved"), 1500);
        say(key === "active" ? `${p.name} is ${p.active ? "visible" : "hidden"}.` : `${p.name} saved. Live within about 2 minutes.`);
      });
    });
  }

  function editProduct(p, isNew) {
    say("");
    clearProductPhotoPreviews();
    let previousPhotoSave = null;
    let images = (p.images || []).map((i) => ({ ...i }));
    const jashoreOnly = p.jashoreOnly ?? String(p.short || "").includes("Delivery available only in Jashore.");
    view().innerHTML = `<form class="panel editor" id="pf">
      ${p.migrationBlocked ? `<p class="note" role="status">Migration review required: ${esc((p.migrationIssues || []).join(", "))}. Keep this product hidden until its source data is corrected and reviewed.</p>` : ""}
      ${secHead(isNew ? "Add product" : "Edit product", "Fill in product details below. Price, stock and visibility update live; name, photos, categories and text require Publish.", isNew ? "Shop & new /product/<slug>/ page" : `/product/${p.slug}/`, "both")}
      ${field("Product name", "name", p.name, "required maxlength=200", "text", "Shown on product cards, search results, cart, and customer invoices. (Needs Publish)")}
      <details class="advanced"><summary>Web address: /product/<span id="slugview">${esc(p.slug) || "made-from-the-name"}</span>/</summary>
        ${field("Web address (URL slug)", "slug", p.slug, "", "text", isNew ? "Automatically filled from the product name." : "Changing an existing web address breaks old links to this product.")}
      </details>
      <div class="fields3">
        ${field("Selling price (৳)", "price", p.price, "required min=0 step=1", "number", "Actual checkout price. Live in ~2 min.")}
        ${field("Old price (৳)", "regular", p.regular, "min=0 step=1", "number", "Set higher than selling price to show % off and list under Offers (after Publish). 0 for none.")}
        ${field("Stock quantity", "stock", p.stock, "required min=0 step=1", "number", "0 marks the item as Sold out. Live in ~2 min.")}
      </div>
      ${field("Short description", "short", p.short, "maxlength=300", "text", "Shown right beside the main photo and used as the Google search snippet.")}
      ${toggle("Show Jashore only label", "jashoreOnly", jashoreOnly, "Use for products you deliver within Jashore. Publish to update the product page.")}
      <div class="field"><span class="flabel">Categories</span><small class="fhelp">Choose which category pages and home page rows include this product. (Needs Publish)</small><div id="pcatpick">${checkList("cat", p.cats || [], true)}</div><div class="inline-cats"><input id="quickcat" placeholder="Need a new category? Type name…" aria-label="New category name"><button type="button" class="btn ghost small" id="addquickcat">+ Add category</button></div></div>
      <div class="field"><span class="flabel">Product photos</span><small class="fhelp">Photos upload when you save the product. Use ◀ / ▶ to reorder. The first photo appears on product cards.</small><div id="imgs" class="imgs"></div>
        <label class="btn ghost small upl">Choose photos<input id="up" type="file" accept="image/*" multiple hidden></label>
        <input id="imgurl" placeholder="Or paste an image address and press Enter" aria-label="Image address"></div>
      <details class="advanced optional-fields"><summary>More product details <small>Specifications, product code &amp; search tags</small></summary>
      ${field("Product code (SKU)", "sku", p.sku, "", "text", "Optional product code shown on the product page and searchable.")}
      ${field("GTIN / barcode", "gtin", p.gtin, "maxlength=14 inputmode=numeric", "text", "Enter only the official barcode digits, including any leading zero.")}
      ${field("Manufacturer part number", "mpn", p.mpn, "maxlength=80", "text", "Use the manufacturer’s own part number if known.")}
      <div class="field"><span class="flabel">Specifications</span><small class="fhelp">Optional key details shown under Buy buttons, such as Colour, Capacity, or Warranty.</small><div id="attrs"></div></div>
      <label class="field"><span class="flabel">Search tags (comma-separated)</span><small class="fhelp">Extra keywords for search engines and /product-tag/ pages.</small><input name="tagnames" value="${esc((p.tags || []).map((t) => allTags.find((x) => x.slug === t)?.name || t).join(", "))}"></label>
      </details>
      ${seoFields(p.seo)}
      <div class="field"><span class="flabel">Full description</span><small class="fhelp">Detailed features and product info shown below the main section. (Needs Publish)</small><div id="desc"></div></div>
      ${toggle("Visible in shop", "active", p.active, "Turn off to hide this product from customers without deleting it. (Live in ~2 min)")}
      <div class="stick"><button class="btn">Save product</button> <button type="button" class="btn pub-now" id="savepub">Save &amp; Publish now</button> <button type="button" class="btn ghost" id="back">Back</button>${isNew ? "" : ` <button type="button" class="link danger" id="del">Delete product</button>`}<span class="stick-hint">Price, stock & visibility go live in ~2 min. Other edits need Publish.</span></div></form>`;
    const f = $("#pf");
    const addQuickCat = run(async () => {
      const inp = $("#quickcat");
      const name = inp.value.trim();
      if (!name) return inp.focus();
      const slug = slugify(name);
      if (!slug) throw new Error("Please enter a valid category name.");
      const cur = $$('input[name="cat"]:checked', $("#pcatpick")).map((x) => x.value);
      if (!categories.some((c) => c.slug === slug)) {
        await api("/content/cat/" + encodeURIComponent(slug), { method: "PUT", body: { name, path: slug } });
        await loadCategories(true);
      }
      if (!cur.includes(slug)) cur.push(slug);
      $("#pcatpick").innerHTML = checkList("cat", cur, true);
      inp.value = "";
      unsaved = true;
      needsPublish(`Category "${name}" added and selected.`);
    });
    $("#addquickcat").onclick = addQuickCat;
    $("#quickcat").onkeydown = (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      addQuickCat();
    };
    if (!isNew)
      $("#del").onclick = run(async () => {
        if (!confirm(`Delete ${p.name}? This can't be undone. If it has been ordered before, it will be hidden instead.`)) return;
        const r = await api("/products/" + p.id, { method: "DELETE" });
        unsaved = false;
        clearProductPhotoPreviews();
        await cleanupUploads();
        await ensureCatalog(true);
        await products();
        needsPublish(r.deleted ? "Product deleted." : "This product has old orders, so it was hidden instead of deleted.");
      });
    const drawImages = () => {
      $("#imgs").innerHTML = images
        .map(
          (
            im,
            i,
          ) => `<figure><img src="${esc(im.thumb || im.src)}" alt="" width="96" height="96"><input value="${esc(im.alt || "")}" placeholder="Describe photo" data-alt="${i}" aria-label="Photo description">
        <figcaption><button type="button" data-l="${i}" aria-label="Move left">◀</button><button type="button" data-r="${i}" aria-label="Move right">▶</button><button type="button" data-x="${i}" aria-label="Remove photo">✕</button></figcaption></figure>`,
        )
        .join("");
      const swap = (a, b) => {
        if (images[b]) {
          [images[a], images[b]] = [images[b], images[a]];
          drawImages();
          unsaved = true;
        }
      };
      $$("[data-alt]").forEach((b) => {
        b.oninput = () => {
          images[+b.dataset.alt].alt = b.value;
        };
      });
      $$("[data-l]").forEach((b) => {
        b.onclick = () => swap(+b.dataset.l, +b.dataset.l - 1);
      });
      $$("[data-r]").forEach((b) => {
        b.onclick = () => swap(+b.dataset.r, +b.dataset.r + 1);
      });
      $$("[data-x]").forEach((b) => {
        b.onclick = () => {
          const [removed] = images.splice(+b.dataset.x, 1);
          if (productPhotoPreviews.delete(removed?.src)) URL.revokeObjectURL(removed.src);
          drawImages();
          unsaved = true;
        };
      });
    };
    drawImages();
    const addImage = (src) => {
      images.push({ src, thumb: src.replace("/upload/f_auto,q_auto/", "/upload/f_auto,q_auto,w_300/"), alt: "" });
      drawImages();
      unsaved = true;
    };
    $("#up").onchange = run((e) => {
      const files = [...e.target.files];
      e.target.value = "";
      for (const file of files) addImage(previewProductPhoto(file));
    });
    $("#imgurl").onkeydown = (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (e.target.value.trim()) addImage(e.target.value.trim());
      e.target.value = "";
    };
    const attrs = rows(
      $("#attrs"),
      (p.attrs || []).map((a) => ({ name: a.name, values: (a.values || []).join(", ") })),
      [
        { k: "name", label: "Specification name", placeholder: "e.g. Colour or Capacity" },
        { k: "values", label: "Values (comma-separated)", placeholder: "e.g. Red, Silver" },
      ],
      { name: "", values: "" },
      { addLabel: "+ Add specification", empty: "No specifications added yet (optional)." },
    );
    const desc = rich($("#desc"), p.desc, previewProductPhoto);
    const nameEl = $('[name="name"]', f);
    nameEl.addEventListener("input", () => {
      if (isNew) {
        f.slug.value = slugify(nameEl.value);
        $("#slugview").textContent = f.slug.value;
      }
    });
    f.slug.addEventListener("input", () => {
      $("#slugview").textContent = f.slug.value;
    });
    $("#back").onclick = back(products);
    bindSavePublish(f, async () => {
      const d = new FormData(f);
      const name = d.get("name").trim();
      const rawSlug = d.get("slug").trim() || slugify(name);
      if (!rawSlug || /[\s/?#.]/.test(rawSlug)) {
        const adv = $("details.advanced", f);
        if (adv) adv.open = true;
        f.slug.focus();
        throw new Error("Please enter a valid web address (URL slug) without spaces or / ? # .");
      }
      const tagNames = d
        .get("tagnames")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const tagSlugs = [];
      for (const tn of tagNames) {
        const known = allTags.find((t) => t.name.toLowerCase() === tn.toLowerCase());
        if (!known) await api("/content/tag/" + encodeURIComponent(slugify(tn)), { method: "PUT", body: { name: tn } });
        tagSlugs.push(known?.slug || slugify(tn));
      }
      const out = {
        ...p,
        tags: tagSlugs,
        name,
        slug: rawSlug,
        price: +d.get("price"),
        regular: +d.get("regular"),
        sku: d.get("sku").trim(),
        gtin: d.get("gtin").trim(),
        mpn: d.get("mpn").trim(),
        seo: readSEO(f, p.seo),
        short: d.get("short").trim(),
        jashoreOnly: d.has("jashoreOnly"),
        desc: desc(),
        active: !!d.get("active"),
        cats: d.getAll("cat"),
        images,
        attrs: attrs()
          .filter((a) => a.name.trim())
          .map((a) => ({
            name: a.name.trim(),
            values: a.values
              .split(",")
              .map((v) => v.trim())
              .filter(Boolean),
          })),
      };
      if (isNew) {
        out.stock = +d.get("stock");
      } else {
        delete out.stock;
        out.stockDelta = +d.get("stock") - p.stock; // Orders may have changed stock while editing.
      }

      const selected = new Map();
      const reference = (source) => {
        if (!productPhotoPreviews.has(source)) return source;
        if (!selected.has(source)) selected.set(source, `/__product-photo/${selected.size}`);
        return selected.get(source);
      };
      out.images = images.map(img => {
        const source = reference(img.src);
        return source === img.src ? img : { ...img, src: source, thumb: source };
      });
      if (out.desc.includes("blob:")) {
        const template = document.createElement("template");
        template.innerHTML = out.desc;
        for (const img of template.content.querySelectorAll("img[src]")) {
          img.setAttribute("src", reference(img.getAttribute("src")));
        }
        out.desc = template.innerHTML;
      }

      let body = out;
      if (selected.size) {
        const files = [...selected.keys()].map(source => productPhotoPreviews.get(source));
        if (files.length > 6 || files.reduce((size, file) => size + file.size, 0) > 25 * 1024 ** 2) {
          throw new Error("Save up to six new photos and 25 MB at a time.");
        }
        const product = JSON.stringify(out);
        const signature = product + [...selected.keys()].join("\n");
        if (signature !== previousPhotoSave?.signature) {
          previousPhotoSave = { signature, key: crypto.randomUUID().replaceAll("-", "") };
        }
        body = new FormData();
        body.set("product", product);
        body.set("saveKey", previousPhotoSave.key);
        for (const file of files) body.append("photos", file);
      }
      await api(isNew ? "/products" : "/products/" + p.id, { method: isNew ? "POST" : "PUT", body });
      await ensureCatalog(true);
      await products();
      clearProductPhotoPreviews();
      needsPublish("Product saved. Price, stock and visibility are live; click Publish changes for name, photo or text edits.");
    });
  }

  // ---- Categories ----

  const cats = run(async () => {
    await loadCategories();
    view().innerHTML = `<form class="panel inline-form" id="quickcatform">
        ${secHead("Quick add category", "Add a category in one step. Need a custom URL? Use Full category form.", "Category pages & Navigation menu", "pub")}
        <div class="fields2">
          ${field("Category name", "name", "", `required placeholder="e.g. Air Fryers"`, "text", "Creates /product-category/<slug>/ automatically.")}
          <label class="field"><span class="flabel">Parent category (optional)</span><small class="fhelp">Nest under an existing category, or leave top-level.</small><select name="parent"><option value="">Top-level (no parent)</option>${categories.map((x) => `<option value="${esc(x.path)}">${esc(x.path)}</option>`).join("")}</select></label>
        </div>
        <div class="inline-actions">
          <button class="btn">Add category</button>
          <button type="button" class="btn pub-now" id="savepub">Add &amp; Publish now</button>
          <button type="button" class="btn ghost" id="newcat">Full category form…</button>
        </div>
      </form>
      <div class="summary-bar"><span><b>${categories.length}</b> categories</span><span>Click a category name or Edit to manage it. Show in header/home via <a class="link" href="#menu">Navigation menu</a> or <a class="link" href="#home">Home page</a>.</span></div>
      <div class="scroll"><table class="tbl"><tr><th>Name</th><th>Address</th><th></th></tr>
      ${categories.map((c) => `<tr><td><button type="button" class="link row-title" data-e="${esc(c.slug)}">${esc(c.name)}</button></td><td><code class="code-pill">/product-category/${esc(c.path)}/</code></td><td class="actions"><button class="link" data-e="${esc(c.slug)}">Edit</button> <button class="link" data-x="${esc(c.slug)}">Delete</button></td></tr>`).join("") || `<tr><td colspan="3" class="empty-cell">No categories yet. Add one above.</td></tr>`}</table></div>`;
    const qf = $("#quickcatform");
    bindSavePublish(qf, async () => {
      const name = $('[name="name"]', qf).value.trim();
      const slug = slugify(name);
      if (!slug) throw Error("Enter a valid category name.");
      const parent = qf.parent.value;
      await api("/content/cat/" + encodeURIComponent(slug), {
        method: "PUT",
        body: { name, slug, path: parent ? `${parent}/${slug}` : slug },
      });
      await loadCategories(true);
      await cats();
      needsPublish(`Category "${name}" saved.`);
    });
    $("#newcat").onclick = () => editCat({ name: "", slug: "" }, true);
    $$("[data-e]").forEach((b) => {
      b.onclick = () => editCat(categories.find((c) => c.slug === b.dataset.e));
    });
    $$("[data-x]").forEach((b) => {
      b.onclick = run(async () => {
        if (!confirm("Delete this category? Its web address will stop working after Publish.")) return;
        await api("/content/cat/" + encodeURIComponent(b.dataset.x), { method: "DELETE" });
        await loadCategories(true);
        await cats();
        needsPublish("Category deleted.");
      });
    });
  });

  function editCat(c, isNew) {
    say("");
    const parentPath = isNew ? "" : (c.path || "").split("/").slice(0, -1).join("/");
    view().innerHTML = `<form class="panel editor" id="cf">
      ${secHead(isNew ? "Add category" : "Edit category", "Categories organize products on your storefront and in Google search.", "Category pages & Navigation menu", "pub")}
      ${field("Category name", "name", c.name, "required", "text", "Display name shown in menus, breadcrumbs, and category headings.")}
      ${
        isNew
          ? field("Web address (URL slug)", "slug", "", "required", "text", "Filled automatically from the name. Cannot be changed later.") +
            `<label class="field"><span class="flabel">Parent category (optional)</span><small class="fhelp">Nests this category's URL under an existing category.</small><select name="parent"><option value="">None (top-level category)</option>${categories.map((x) => `<option value="${esc(x.path)}">${esc(x.path)}</option>`).join("")}</select></label>`
          : `<p class="meta"><b>Web address:</b> <code class="code-pill">/product-category/${esc(c.path)}/</code></p>`
      }
      ${seoFields(c.seo)}
      <div class="field"><span class="flabel">Category guide (optional)</span><small class="fhelp">Helpful buying tips shown below the price list on this category page. (Needs Publish)</small><div id="catbody"></div></div>
      <div class="stick"><button class="btn">Save category</button> <button type="button" class="btn pub-now" id="savepub">Save &amp; Publish now</button> <button type="button" class="btn ghost" id="back">Back</button></div></form>`;
    const f = $("#cf");
    const catBody = rich($("#catbody"), c.html);
    const nameEl = $('[name="name"]', f);
    if (isNew)
      nameEl.addEventListener("input", () => {
        f.slug.value = slugify(nameEl.value);
      });
    $("#back").onclick = back(cats);
    bindSavePublish(f, async () => {
      const slug = isNew ? f.slug.value.trim() : c.slug;
      const parent = isNew ? f.parent.value : parentPath;
      await api("/content/cat/" + encodeURIComponent(slug), {
        method: "PUT",
        body: { ...c, seo: readSEO(f, c.seo), name: nameEl.value.trim(), path: parent ? `${parent}/${slug}` : slug, html: catBody() },
      });
      await loadCategories(true);
      await cats();
      needsPublish("Category saved.");
    });
  }

  // ---- Coupons ----

  const coupons = run(async () => {
    const l = await api("/coupons");
    view().innerHTML = `<form class="panel coupon-form" id="cpf">
      ${secHead("Create or edit a coupon", "Enter an existing code to update it, or type a new code. Customers apply coupons on the Checkout page.", "Checkout page", "live")}
      <div class="fields3">
        ${field("Coupon code", "code", "", "required pattern=[A-Za-z0-9_\\-]{2,40} placeholder='EID10'", "text", "2–40 letters, numbers, - or _. Saved in uppercase.")}
        <label class="field"><span class="flabel">Discount type</span><small class="fhelp">Percentage or fixed Taka amount off.</small><select name="kind"><option value="percent">Percent off (%)</option><option value="amount">Flat Taka off (৳)</option></select></label>
        ${field("Discount value", "value", "", "required min=1 placeholder='10'", "number", "Enter 1–100 for %, or Taka amount.")}
      </div>
      <div class="fields3">
        ${field("Minimum order (৳)", "minOrder", 0, "min=0", "number", "Minimum cart subtotal required. 0 for none.")}
        ${field("Total use limit", "maxUses", 0, "min=0", "number", "Max total redemptions allowed. 0 for unlimited.")}
        ${field("Expiry date (optional)", "expires", "", "", "date", "Ends at 11:59 PM on this day (BD time).")}
      </div>
      ${toggle("Active", "active", true, "Uncheck to pause this coupon without deleting it.")}
      <div class="inline-actions"><button class="btn">Save coupon</button> <button type="button" class="btn ghost" id="cpclear" hidden>Cancel edit</button></div></form>
      <div class="scroll"><table class="tbl"><tr><th>Code</th><th>Discount</th><th>Minimum order</th><th>Used</th><th>Expires</th><th>Active</th><th></th></tr>
      ${
        l
          .map(
            (
              c,
            ) => `<tr class="${c.active ? "" : "off"}"><td><code class="code-pill"><b>${esc(c.code)}</b></code>${c.active ? "" : ` <span class="tag">Paused</span>`}</td><td>${c.kind === "percent" ? c.value + "%" : money(c.value)}</td><td>${money(c.min_order)}</td><td>${c.used}${c.max_uses ? ` of ${c.max_uses}` : ""}</td><td>${c.expires_at ? esc(c.expires_at.slice(0, 10)) : "No expiry"}</td>
        <td><input type="checkbox" data-toggle-cp="${esc(c.code)}" ${c.active ? "checked" : ""} aria-label="Active ${esc(c.code)}"></td>
        <td class="actions"><button class="link" data-e="${esc(c.code)}">Edit</button> <button class="link" data-x="${esc(c.code)}">Delete</button></td></tr>`,
          )
          .join("") || `<tr><td colspan="7" class="empty-cell">No coupons yet. Create your first code above.</td></tr>`
      }</table></div>`;
    const f = $("#cpf");
    $("#cpclear").onclick = () => {
      f.reset();
      f.active.checked = true;
      $("#cpclear").hidden = true;
      unsaved = false;
    };
    f.onsubmit = run(async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      await api("/coupons/" + encodeURIComponent(d.code.trim()), {
        method: "PUT",
        body: { kind: d.kind, value: +d.value, minOrder: +d.minOrder, maxUses: +d.maxUses, expires: d.expires, active: !!d.active },
      });
      await coupons();
      say("Coupon saved. It works straight away at checkout.");
    });
    $$("[data-toggle-cp]").forEach((box) => {
      box.onchange = run(async () => {
        const c = l.find((x) => x.code === box.dataset.toggleCp);
        if (!c) return;
        await api("/coupons/" + encodeURIComponent(c.code), {
          method: "PUT",
          body: {
            kind: c.kind,
            value: c.value,
            minOrder: c.min_order,
            maxUses: c.max_uses,
            expires: c.expires_at ? c.expires_at.slice(0, 10) : "",
            active: box.checked,
          },
        });
        await coupons();
        say(`Coupon ${c.code} ${box.checked ? "activated" : "paused"}.`);
      });
    });
    $$("[data-e]").forEach((b) => {
      b.onclick = () => {
        const c = l.find((x) => x.code === b.dataset.e);
        f.code.value = c.code;
        f.kind.value = c.kind;
        f.value.value = c.value;
        f.minOrder.value = c.min_order;
        f.maxUses.value = c.max_uses;
        f.expires.value = c.expires_at ? c.expires_at.slice(0, 10) : "";
        f.active.checked = c.active;
        $("#cpclear").hidden = false;
        scrollTo(0, 0);
      };
    });
    $$("[data-x]").forEach((b) => {
      b.onclick = run(async () => {
        if (!confirm(`Delete coupon ${b.dataset.x}?`)) return;
        await api("/coupons/" + encodeURIComponent(b.dataset.x), { method: "DELETE" });
        await coupons();
      });
    });
  });

  // ---- Customers ----

  const customers = run(async () => {
    view().innerHTML = `<div class="toolbar"><input id="cq" type="search" placeholder="Search by name or phone number" aria-label="Search customers"></div>
      <form class="panel customer-reset" id="reset">
        ${secHead("Reset a customer password", "Set a temporary password if a customer cannot sign in to My account.", "Account login (/my-account/)", "live")}
        <div class="inlineform-row">${field("Customer mobile number", "phone", "", "required inputmode=tel placeholder='01XXXXXXXXX'")}<button class="btn ghost">Set a new password</button></div>
      </form>
      <p class="note" id="newpass" hidden></p><div id="clist"><div class="panel empty-state">Loading…</div></div>`;
    const draw = run(async () => {
      const l = await api("/customers?q=" + encodeURIComponent($("#cq").value));
      $("#clist").innerHTML =
        `<div class="scroll"><table class="tbl"><tr><th>Customer</th><th>Phone</th><th>Orders</th><th>Cancelled or returned</th><th>Delivered total</th><th>Last order</th></tr>
        ${l.map((c) => `<tr><td>${esc(c.name)}</td><td><a class="link" href="tel:${esc(c.phone)}">${esc(c.phone)}</a></td><td><a class="link" href="#orders" data-phone="${esc(c.phone)}">${c.orders}</a></td><td>${c.cancelled}</td><td>${money(c.spent)}</td><td>${esc(when(c.last))}</td></tr>`).join("") || `<tr><td colspan="6" class="empty-cell">No customers match yet.</td></tr>`}</table></div>`;
      $$("[data-phone]", $("#clist")).forEach((a) => {
        a.onclick = () => {
          orderFilter.q = a.dataset.phone;
          orderFilter.status = "";
        };
      });
    });
    let t;
    $("#cq").oninput = () => {
      clearTimeout(t);
      t = setTimeout(draw, 300);
    };
    $("#reset").onsubmit = run(async (e) => {
      e.preventDefault();
      if (!confirm("Set a new password? Their current password and logins stop working.")) return;
      const r = await api("/customers/password", { body: { phone: e.target.phone.value } });
      $("#newpass").textContent = `New password: ${r.password}. Read it to the customer, and ask them to change it from My account.`;
      $("#newpass").hidden = false;
      e.target.reset();
    });
    await draw();
  });

  // ---- Reviews and messages ----

  const contactPill = (raw) => {
    const c = String(raw || "").trim();
    if (!c) return "";
    if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(c)) return `<a class="code-pill" href="mailto:${esc(c)}">${esc(c)}</a>`;
    if (/^\+?[0-9][0-9 -]{5,}$/.test(c)) return `<a class="code-pill" href="tel:${esc(c.replace(/\s+/g, ""))}">${esc(c)}</a>`;
    return `<span class="code-pill">${esc(c)}</span>`;
  };

  const reviews = run(async () => {
    const l = await api("/reviews");
    view().innerHTML =
      l
        .map(
          (r) => `<div class="panel item">
            <div class="item-head">
              <div class="item-meta"><b>${esc(r.name)}</b> <span class="stars-badge">${"★".repeat(Math.max(0, Math.min(5, +r.rating || 0)))}</span> <span class="meta">on <a class="link" href="/product/${esc(r.slug)}/" target="_blank" rel="noopener">${esc(r.product)}</a></span></div>
              <div class="item-meta"><span class="meta">${esc(r.created_at ? when(r.created_at) : "")}</span> <span class="tag ${r.approved ? "delivered" : "pending"}">${r.approved ? "Approved" : "Waiting"}</span></div>
            </div>
            <p class="item-body">${esc(r.body)}</p>
            <div class="item-actions">${r.approved ? "" : `<button class="btn small" data-a="${r.id}">Approve</button> <button type="button" class="btn small pub-now" data-ap="${r.id}">Approve &amp; Publish</button>`}<button class="btn small ghost" data-x="${r.id}">Delete</button></div>
          </div>`,
        )
        .join("") || `<div class="panel empty-state">No customer reviews yet.</div>`;
    $$("[data-a]").forEach((b) => {
      b.onclick = run(async () => {
        await api("/reviews/" + b.dataset.a, { method: "PUT", body: {} });
        await reviews();
        counts();
        needsPublish("Review approved. Click Publish changes to show it on the product page.");
      });
    });
    $$("[data-ap]").forEach((b) => {
      b.onclick = run(async () => {
        await api("/reviews/" + b.dataset.ap, { method: "PUT", body: {} });
        await reviews();
        counts();
        await publish();
      });
    });
    $$("[data-x]").forEach((b) => {
      b.onclick = run(async () => {
        if (confirm("Delete this review?")) {
          const item = l.find((x) => String(x.id) === b.dataset.x);
          await api("/reviews/" + b.dataset.x, { method: "DELETE" });
          await reviews();
          counts();
          if (item?.approved) needsPublish("Review deleted. Click Publish changes to remove it from the product page.");
        }
      });
    });
  });

  const messages = run(async () => {
    const l = await api("/messages");
    view().innerHTML =
      l
        .map(
          (m) => `<div class="panel item ${m.read ? "off" : ""}">
            <div class="item-head">
              <div class="item-meta"><b>${esc(m.name)}</b> ${contactPill(m.contact)}</div>
              <div class="item-meta"><span class="meta">${esc(m.created_at ? when(m.created_at) : "")}</span> <span class="tag ${m.read ? "shipped" : "pending"}">${m.read ? "Read" : "New"}</span></div>
            </div>
            <p class="item-body">${esc(m.body)}</p>
            <div class="item-actions">${m.read ? "" : `<button class="btn small" data-r="${m.id}">Mark as read</button>`}<button class="btn small ghost" data-x="${m.id}">Delete</button></div>
          </div>`,
        )
        .join("") || `<div class="panel empty-state">No customer messages yet.</div>`;
    $$("[data-r]").forEach((b) => {
      b.onclick = run(async () => {
        await api("/messages/" + b.dataset.r, { method: "PUT", body: {} });
        await messages();
        counts();
      });
    });
    $$("[data-x]").forEach((b) => {
      b.onclick = run(async () => {
        if (confirm("Delete this message?")) {
          await api("/messages/" + b.dataset.x, { method: "DELETE" });
          await messages();
          counts();
        }
      });
    });
  });

  // ---- Pages and blog ----

  const writing = (kind, word) => {
    const list = run(async () => {
      const l = await api("/content/" + kind);
      const hint =
        kind === "page"
          ? "Pages live at /<address>/ (such as /about-us/). Writing {phone}, {email} or {name} automatically inserts your Shop details."
          : "Posts appear on /blog/ and at /<address>/. Buying guides appear first.";
      view().innerHTML = `<div class="toolbar"><button class="btn" id="newdoc">Add ${word}</button><span class="toolbar-count"><b>${l.length}</b> ${word}s · Changes go live after Publish</span></div>
        <div class="summary-bar"><span>${esc(hint)}</span><span>Click any title or Edit to update content.</span></div>
        <div class="scroll"><table class="tbl"><tr><th>Title</th><th>Address</th><th></th></tr>
        ${l.map((d) => `<tr class="${d.draft ? "off" : ""}"><td><button type="button" class="link row-title" data-e="${esc(d.slug)}">${esc(d.title)}</button>${d.draft ? ` <span class="tag">Draft</span>` : ""}</td><td><code class="code-pill">/${esc(d.slug)}/</code></td><td class="actions"><button class="link" data-e="${esc(d.slug)}">Edit</button> <a class="link" href="/${esc(d.slug)}/" target="_blank" rel="noopener">View</a> <button class="link" data-x="${esc(d.slug)}">Delete</button></td></tr>`).join("") || `<tr><td colspan="3" class="empty-cell">Nothing here yet.</td></tr>`}</table></div>`;
      $("#newdoc").onclick = () => edit({ title: "", slug: "", html: "" }, true);
      $$("[data-e]").forEach((b) => {
        b.onclick = () => edit(l.find((d) => d.slug === b.dataset.e));
      });
      $$("[data-x]").forEach((b) => {
        b.onclick = run(async () => {
          if (!confirm(`Delete this ${word}? Its web address will stop working after Publish.`)) return;
          await api(`/content/${kind}/${encodeURIComponent(b.dataset.x)}`, { method: "DELETE" });
          await list();
          needsPublish("Deleted.");
        });
      });
    });
    const edit = (d, isNew) => {
      say("");
      const where = kind === "page" ? (isNew ? "Website page & Company footer" : `/${d.slug}/`) : isNew ? "Blog (/blog/)" : `/${d.slug}/ & /blog/`;
      const desc =
        kind === "page"
          ? "Tip: write {phone}, {email}, or {name} inside the page text so your shop details stay updated automatically."
          : "Articles appear on your Blog page and are indexed by search engines.";
      view().innerHTML = `<form class="panel editor" id="df">
        ${secHead(`${isNew ? "Add" : "Edit"} ${word}`, desc, where, "pub")}
        ${field("Title", "title", d.title, "required", "text", kind === "page" ? "Page heading and footer link label." : "Article headline.")}
        ${isNew ? field("Web address (URL slug)", "slug", "", "required", "text", "Filled automatically from the title. Cannot be changed later.") : `<p class="meta"><b>Web address:</b> <code class="code-pill">/${esc(d.slug)}/</code></p>`}
        ${kind === "post" ? field("Publish date", "date", d.date, "", "date", "Shown on the article and used to order the RSS feed.") + field("Short summary", "excerpt", d.excerpt, "maxlength=180", "text", "Shown on /blog/ and used as the default search description.") : ""}
        <div class="field"><span class="flabel">Content</span><div id="body"></div></div>
        ${seoFields(d.seo)}
        ${toggle("Draft (keep hidden)", "draft", d.draft, "Hidden from customers even after Publish until unchecked.")}
        <div class="stick"><button class="btn">Save ${word}</button> <button type="button" class="btn pub-now" id="savepub">Save &amp; Publish now</button> <button type="button" class="btn ghost" id="back">Back</button><span class="stick-hint">Save keeps your edits here. Publish makes them visible on the website.</span></div></form>`;
      const f = $("#df");
      const body = rich($("#body"), d.html);
      if (isNew)
        f.title.addEventListener("input", () => {
          f.slug.value = slugify(f.title.value);
        });
      $("#back").onclick = back(list);
      bindSavePublish(f, async () => {
        const slug = isNew ? f.slug.value.trim() : d.slug;
        const out = { ...d, seo: readSEO(f, d.seo), title: f.title.value.trim(), html: body(), draft: f.draft.checked };
        if (kind === "post") {
          out.date = f.date.value;
          out.excerpt = f.excerpt.value.trim();
        }
        await api(`/content/${kind}/${encodeURIComponent(slug)}`, { method: "PUT", body: out });
        await list();
        needsPublish("Saved.");
      });
    };
    list.add = async () => {
      await list();
      $("#newdoc").click();
    };
    return list;
  };

  // ---- Tags ----

  const tags = run(async () => {
    const l = await api("/content/tag");
    view().innerHTML = `<div class="toolbar"><input id="tq" type="search" placeholder="Filter tags…" aria-label="Filter tags"><input class="toolbar-inp" id="newtagname" type="text" placeholder="New tag name (e.g. Energy Saving)" aria-label="New tag name"><button class="btn" id="newtag">Add tag</button></div>
      <div class="summary-bar"><span><b>${l.length}</b> search tags</span><span>Tags create <code class="code-pill">/product-tag/&lt;slug&gt;/</code> pages and can also be edited on each product. Changes go live after Publish.</span></div>
      <div class="scroll"><table class="tbl" id="tt"></table></div>`;
    const addTag = run(async () => {
      const inp = $("#newtagname");
      const name = (inp?.value || "").trim() || prompt("Name of the new tag")?.trim();
      if (!name) return;
      const slug = slugify(name);
      if (!slug) throw Error("Enter a valid tag name.");
      await api("/content/tag/" + encodeURIComponent(slug), { method: "PUT", body: { name } });
      productsLoaded = false;
      await tags();
      needsPublish(`Tag "${name}" added.`);
    });
    $("#newtag").onclick = addTag;
    $("#newtagname").onkeydown = (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      addTag();
    };
    const draw = () => {
      const q = $("#tq").value.toLowerCase();
      const hits = l.filter((t) => t.name.toLowerCase().includes(q)).slice(0, 100);
      $("#tt").innerHTML =
        `<tr><th>Name</th><th>Address</th><th></th></tr>` +
        (hits
          .map(
            (t) =>
              `<tr><td><input value="${esc(t.name)}" data-n="${esc(t.slug)}" aria-label="Tag name"></td><td><code class="code-pill">/product-tag/${esc(t.slug)}/</code></td><td class="actions"><button class="link" data-s="${esc(t.slug)}">Save</button> <button class="link" data-x="${esc(t.slug)}">Delete</button></td></tr>`,
          )
          .join("") || `<tr><td colspan="3" class="empty-cell">No tags match your filter.</td></tr>`);
      $$("[data-s]").forEach((b) => {
        b.onclick = run(async () => {
          const t = l.find((x) => x.slug === b.dataset.s);
          t.name = $(`[data-n="${CSS.escape(t.slug)}"]`).value.trim();
          await api("/content/tag/" + encodeURIComponent(t.slug), { method: "PUT", body: t });
          allTags = l;
          needsPublish("Saved.");
        });
      });
      $$("[data-x]").forEach((b) => {
        b.onclick = run(async () => {
          if (!confirm("Delete this tag? Its web address will stop working after Publish.")) return;
          await api("/content/tag/" + encodeURIComponent(b.dataset.x), { method: "DELETE" });
          productsLoaded = false;
          await tags();
          needsPublish("Deleted.");
        });
      });
    };
    $("#tq").oninput = draw;
    draw();
  });

  // ---- Settings ----

  const activeProducts = () => allProducts.filter((p) => p.active);
  const offPct = (p) => (p.regular > p.price ? Math.round(((p.regular - p.price) / p.regular) * 100) : 0);

  const settings = run(async (only) => {
    const [s, pageList] = await Promise.all([
      api("/settings"),
      api("/content/page"),
      loadCategories(),
      ...(only === "home" ? [ensureCatalog()] : []),
    ]);
    let L = s.live,
      W = s.site;
    site = W;
    const catOptions = () => {
      const active = activeProducts();
      const offerCount = active.filter((p) => p.regular > p.price).length;
      return [
        ["on-sale", `★ Products on offer (${offerCount} discounted${W.offers?.enabled === false ? ", off in Offers" : ""})`],
        ...categories.map((c) => {
          const count = active.filter((p) => (p.cats || []).includes(c.slug)).length;
          return [c.slug, `${c.name} (${count})`];
        }),
      ];
    };
    const places = [
      ["/shop/", "All products"],
      ["/offers/", "Offers: every discounted product"],
      ["/blog/", "Blog"],
      ["/contact-us/", "Contact us"],
      ["/track/", "Track your order"],
      ...pageList.map((p) => [`/${p.slug}/`, p.title]),
      ...categories.map((c) => [`/product-category/${c.path}/`, c.name]),
    ];
    const datalist = `<datalist id="sitelinks">${places.map(([u, n]) => `<option value="${esc(u)}" label="${esc(n)}"></option>`).join("")}</datalist>`;

    let html = "";
    let stickBtn = "Save changes";
    let stickHint = "Save your edits here, then Publish to update the website.";

    if (only === "delivery") {
      stickBtn = "Save delivery & payment";
      stickHint = "● Takes effect live within ~2 minutes (no Publish needed).";
      html = `
        <section class="panel">
          ${secHead("Online orders & announcement bar", "Pause online checkout anytime (such as during Eid holidays) or show an announcement banner across the storefront.", "Top of every page & Checkout", "live")}
          ${toggle("Accepting online orders", "ordersOpen", L.ordersOpen, "When turned off, customers can still browse products, but placing orders at checkout is paused.")}
          ${field("Closed message", "closedNote", L.closedNote, "", "text", "Shown in a notice box at the top of the Checkout page when online orders are paused.")}
          ${field("Top announcement bar", "notice", L.notice, "placeholder='Eid Sale: 10% off with code EID10'", "text", "Shown as a bar at the very top of every page. Leave empty to hide.")}

        </section>
        <section class="panel">
          ${secHead("Delivery areas & order rules", "Configure delivery areas and base charges shown on product pages and checkout.", "Product pages, Cart & Checkout", "live")}
          <div id="zones"></div>
          <details class="advanced optional-fields"><summary>Optional order &amp; stock rules <small>Free delivery, minimum order, low stock alerts &amp; pending limit</small></summary>
          <div class="fields2">
            ${field("Free delivery threshold (৳)", "freeOver", L.freeOver, "min=0 step=1", "number", "Orders at or above this subtotal (after coupon discount) get free delivery everywhere. Set 0 to disable.")}
            ${field("Minimum order amount (৳)", "minOrder", L.minOrder, "min=0 step=1", "number", "Smallest cart subtotal allowed to place an online order. Set 0 for no minimum.")}
            ${field("Low stock alert threshold", "lowStock", L.lowStock ?? 5, "min=0 max=1000000 step=1", "number", "Products at or below this quantity show in Low stock on Overview and Analytics.")}
            ${field("Max pending orders per phone", "maxPending", L.maxPending ?? 3, "min=0 max=1000 step=1", "number", "Limits unconfirmed orders from one mobile number to block spam. Set 0 for unlimited.")}
          </div>
          ${toggle("Show 'Only X left' on low-stock products", "showLeft", L.showLeft, "Displays remaining stock count on product pages when stock is at or below the low stock threshold.")}
          </details>
        </section>
        <section class="panel">
          ${secHead("Payment methods", "Enable or disable payment options at checkout. Active methods are also listed in the website footer.", "Checkout & Website footer", "live")}
          <p class="hint-box"><strong>How mobile payments work:</strong> Add a mobile/account number (such as bKash, Nagad, or Rocket) and checkout instructs the customer to send money there and asks for their Transaction ID. Leave the number empty for Cash on delivery.</p>
          <div id="pays"></div>

        </section>`;
    } else if (only === "shop") {
      stickBtn = "Save shop details";
      html = `
        <section class="panel">
          ${secHead("Shop identity & logo", "Your business name, tagline, header logo, and descriptions shown in the footer and search engines.", "Header, Browser tab, Footer & Google search", "pub")}
          <div class="fields2">
            ${field("Shop name", "name", W.name, "required", "text", "Shown in the header, footer, emails, and printed customer invoices.")}
            ${field("Tagline", "tagline", W.tagline, "", "text", "Shown in browser tab titles and search previews (e.g. LoverBaazar | Tagline).")}
          </div>
          <div class="field">
            <span class="flabel">Logo image</span>
            <small class="fhelp">Shown in the top header and footer. Leave empty to use the default LoverBaazar mark.</small>
            <div class="img-row">
              <img class="img-prev" id="logoprev" src="${esc(W.logo || "/logo/primary-logo-80.webp")}" alt="Shop logo preview">
              <div class="inline">
                <input name="logo" value="${esc(W.logo)}" placeholder="Upload an image or paste a URL">
                <label class="btn ghost small upl-inline">Upload<input type="file" accept="image/*" id="logoup" hidden></label>
                <button type="button" class="btn ghost small" id="logoclear">Reset</button>
              </div>
            </div>
          </div>
          ${area("Footer summary", "about", W.about, 2, "Short sentence shown under your shop name in the website footer.")}
          <details class="advanced optional-fields"><summary>Search engine description</summary>
          ${area("Search summary", "description", W.description, 2, "Used in search results and link previews.")}</details>

        </section>
        <section class="panel">
          ${secHead("Phone, WhatsApp & location", "Support numbers and address shown in the header, Contact Us page, product pages, floating buttons, and invoices.", "Header strip, Product pages, Contact page, Floating buttons & Invoices", "pub")}
          <div class="fields2">
            ${field("Main phone number", "phone", W.phone, "required", "text", "Used in the top call line, product pages ('Order by phone'), Contact page, invoices, and floating call button.")}
            ${field("WhatsApp number", "whatsapp", W.whatsapp, "", "text", "Enables the floating WhatsApp chat button and 'WhatsApp' order link on products. Leave empty to hide.")}
            ${field("Email address", "email", W.email, "", "email", "Shown on Contact Us, footer/store metadata, and printed invoices.")}
            ${field("Opening hours", "hours", W.hours, "placeholder='Sun–Thu 10:00 AM – 6:00 PM'", "text", "Shown on the Contact Us page and in the footer. Leave empty to hide.")}
          </div>
          ${field("Shop address", "address", W.address, "", "text", "Shown in the footer, Contact Us page, and printed on customer invoices.")}

        </section>
        <section class="panel">
          ${secHead("Return policy & social links", "Warranty/return details shown on product pages and social media links in the footer.", "Product pages & Website footer", "pub")}
          ${area("Return and refund summary", "returns", W.returns, 3, "Shown on product pages and inserted in Terms where it uses {returns}. Edit detailed return conditions in Pages.")}
          <div class="fields2">
            ${field("Facebook page URL", "facebook", W.facebook, "", "url", "Shows the Facebook icon in the website footer. Leave empty to hide.")}
            ${field("YouTube channel URL", "youtube", W.youtube, "", "url", "Shows the YouTube icon in the website footer. Leave empty to hide.")}
          </div>

        </section>`;
    } else if (only === "home") {
      stickBtn = "Save home page";
      const heroCfg = W.hero || {};
      const pickedId = Number(heroCfg.featuredProduct) || 0;
      const selectedHeroVal = heroCfg.hideProduct ? "none" : pickedId > 0 ? String(pickedId) : "";
      const active = activeProducts();
      const inStockOpts = active.filter((p) => p.stock > 0);
      const soldOutOpts = active.filter((p) => p.stock === 0);
      const pickedRecord = pickedId > 0 ? allProducts.find((p) => p.id === pickedId) : null;
      const pickedHiddenOrMissing = pickedId > 0 && !active.some((p) => p.id === pickedId);
      const hasAutoOffers = W.offers?.enabled !== false && W.offers?.showOnHome && !(W.home || []).some((h) => h.cat === "on-sale");
      html = `
        <section class="panel">
          ${secHead("Hero introduction", "The welcome banner at the top of your home page. Choose which featured product appears beside it, or let the shop pick automatically.", "Top of Home page (/)", "pub")}
          ${field("Main headline", "heroTitle", heroCfg.title, "", "text", "Shown directly under your shop name in the hero banner.")}
          ${area("Introductory text", "heroText", heroCfg.text, 2, "Short paragraph displayed directly underneath the main headline.")}
          <div class="fields2">
            ${field("Button label", "heroButton", heroCfg.button, "", "text", "Text inside the main action button (use {count} to insert total product count).")}
            ${field("Button link", "heroLink", heroCfg.link, 'list="sitelinks"', "text", "Page or category opened when customers click the button.")}
          </div>
          <div class="field hero-product-picker">
            <label for="hero-product"><span class="flabel">Featured product in hero</span></label>
            <small class="fhelp">Choose a specific product to highlight in the top banner, leave on Automatic to pick the first in-stock item from your sections below, or choose None to hide the card.</small>
            <input type="search" id="hero-product-filter" data-ignore-dirty placeholder="Filter products by name or SKU…" aria-label="Filter hero product list">
            <select name="heroProduct" id="hero-product">
              <option value="" ${selectedHeroVal === "" ? "selected" : ""}>Automatic (first in-stock product from homepage sections)</option>
              <option value="none" ${selectedHeroVal === "none" ? "selected" : ""}>None (hide featured product card)</option>
              ${pickedHiddenOrMissing ? `<optgroup label="Current selection (not shown in shop)"><option value="${pickedId}" selected>${esc(pickedRecord ? `${pickedRecord.name} — ${money(pickedRecord.price)} (Hidden in shop)` : `Deleted product #${pickedId}`)}</option></optgroup>` : ""}
              ${inStockOpts.length ? `<optgroup label="In stock (${inStockOpts.length})">${inStockOpts.map((p) => `<option value="${p.id}" data-search="${esc((p.name + " " + (p.sku || "")).toLowerCase())}" ${selectedHeroVal === String(p.id) ? "selected" : ""}>${esc(p.name)} — ${esc(money(p.price))}</option>`).join("")}</optgroup>` : ""}
              ${soldOutOpts.length ? `<optgroup label="Sold out (${soldOutOpts.length})">${soldOutOpts.map((p) => `<option value="${p.id}" data-search="${esc((p.name + " " + (p.sku || "")).toLowerCase())}" ${selectedHeroVal === String(p.id) ? "selected" : ""}>${esc(p.name)} — ${esc(money(p.price))} (Sold out)</option>`).join("")}</optgroup>` : ""}
            </select>
            <div id="hero-product-preview" class="hero-pick-preview" aria-live="polite"></div>
          </div>

        </section>
        <section class="panel">
          ${secHead("Promotional banners", "Optional sale or campaign images shown above the featured product rows on the home page. Leave empty for no banners.", "Below Hero on Home page (/)", "pub")}
          <div id="banners"></div>

        </section>
        <section class="panel">
          ${secHead("Featured product sections", "Rows of products on the home page. Choose any category or '★ Products on offer' (all discounted items, biggest savings first). Use ▲ / ▼ to reorder.", "Main rows on Home page (/)", "pub")}
          ${hasAutoOffers ? `<p class="hint-box"><strong>Automatic Offers row enabled:</strong> Your "${esc(W.offers?.homeTitle || "Special offers")}" row from <a class="link" href="#offers">Discounts → Offers</a> appears above these sections whenever products are discounted.</p>` : ""}
          <div id="home"></div>

        </section>`;
    } else if (only === "menu") {
      stickBtn = "Save navigation menu";
      html = `
        <section class="panel">
          ${secHead("Header category menus & home category grid", "Each group appears as a dropdown in the top navigation bar. The categories chosen here also power the 'Shop by category' grid on the home page.", "Top navigation bar & Home page category grid", "pub")}
          <p class="hint-box"><strong>Note:</strong> Standard store links (Shop all, Offers when discounted items exist, Blog, Track order, Contact) and footer Company/Policies columns are managed automatically. Configure Offers visibility under <a class="link" href="#offers">Discounts → Offers</a>.</p>
          <div id="menu"></div>
        </section>`;
    }

    view().innerHTML = `${only === "home" ? datalist : ""}<form id="sf" class="settings" novalidate>${html}
      <div class="stick"><button class="btn">${esc(stickBtn)}</button>${only === "delivery" ? "" : ` <button type="button" class="btn pub-now" id="savepub">Save &amp; Publish now</button>`}<span class="stick-hint">${stickHint}</span></div></form>`;

    const f = $("#sf");
    let zones, pays, banners, home, menu;

    if (only === "delivery") {
      const closedField = f.closedNote.closest(".field");
      const syncClosed = () => { closedField.hidden = f.ordersOpen.checked; };
      f.ordersOpen.addEventListener("change", syncClosed);
      syncClosed();
      zones = rows(
        $("#zones"),
        L.delivery,
        [
          { k: "label", label: "Area name", placeholder: "e.g. Inside Jashore" },
          { k: "fee", label: "Base delivery charge (৳)", type: "number", min: 0, help: "Amount for one item. Enter 0 for free delivery." },
          { k: "days", label: "Delivery time (optional)", placeholder: "e.g. 2 to 3 days" },
        ],
        { label: "", fee: 0, days: "" },
        { addLabel: "+ Add delivery area", empty: "No delivery areas configured. Add at least one area so customers can check out." },
      );
      pays = rows(
        $("#pays"),
        L.payments,
        [
          { k: "label", label: "Method name", placeholder: "e.g. bKash" },
          { k: "number", label: "Account / mobile number", placeholder: "Leave empty for Cash on delivery" },
          { k: "enabled", label: "Enabled", type: "bool" },
        ],
        { label: "", number: "", enabled: true },
        { addLabel: "+ Add payment method", empty: "No payment methods added yet." },
      );
    }

    if (only === "shop") {
      $("#logoup").onchange = run(async (e) => {
        if (!e.target.files[0]) return;
        const prevUrl = f.logo.value.trim();
        say("Uploading…");
        const url = await upload(e.target.files[0], "site", "logo");
        say("");
        if (prevUrl && prevUrl !== url && pendingUploads.has(prevUrl)) cleanupUploads([prevUrl]);
        f.logo.value = url;
        $("#logoprev").src = url;
        $("#logoprev").hidden = false;
        e.target.value = "";
        unsaved = true;
      });
      f.logo.addEventListener("input", () => {
        const val = f.logo.value.trim();
        $("#logoprev").src = val || "/logo/primary-logo-80.webp";
        $("#logoprev").hidden = false;
      });
      $("#logoclear").onclick = () => {
        const prevUrl = f.logo.value.trim();
        if (prevUrl && pendingUploads.has(prevUrl)) cleanupUploads([prevUrl]);
        f.logo.value = "";
        $("#logoprev").src = "/logo/primary-logo-80.webp";
        unsaved = true;
      };
    }

    if (only === "home") {
      banners = rows(
        $("#banners"),
        W.banners || [],
        [
          { k: "title", label: "Banner description (alt text)", placeholder: "e.g. Eid Appliance Sale" },
          { k: "link", label: "Goes to (URL)", list: true, placeholder: "/offers/" },
          { k: "image", label: "Banner image", type: "image" },
        ],
        { title: "", link: "/shop/", image: "" },
        { addLabel: "+ Add promotional banner", empty: "No promotional banners yet. Leave empty if you don't want banners on the home page." },
      );
      home = rows(
        $("#home"),
        (W.home || []).map((h) => ({ ...h, count: +h.count > 0 ? +h.count : 8 })),
        [
          { k: "title", label: "Section heading", placeholder: "e.g. Rice cookers" },
          { k: "cat", label: "Category or Offers", type: "select", options: catOptions },
          { k: "count", label: "Products to show", type: "number", min: 1 },
        ],
        { title: "", cat: categories[0]?.slug || "", count: 8 },
        { addLabel: "+ Add product section", empty: "No product sections added yet." },
      );

      const heroSel = $("#hero-product");
      const heroFilter = $("#hero-product-filter");
      const heroPrev = $("#hero-product-preview");
      const computeAutoHero = () => {
        const offersOn = W.offers?.enabled !== false;
        const configured = (home ? home() : (W.home || [])).filter((h) => (h.title || "").trim());
        const hasExplicitOfferRow = configured.some((h) => h.cat === "on-sale");
        const rawSections = [
          ...(offersOn && W.offers?.showOnHome && !hasExplicitOfferRow
            ? [{ title: String(W.offers?.homeTitle || "").trim() || "Special offers", cat: "on-sale" }]
            : []),
          ...configured,
        ];
        const active = activeProducts();
        const itemsFor = (catSlug) => {
          const list = catSlug === "on-sale"
            ? (offersOn ? active.filter((p) => p.regular > p.price).sort((a, b) => offPct(b) - offPct(a)) : [])
            : active.filter((p) => (p.cats || []).includes(catSlug));
          return [...list].sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0));
        };
        const resolved = rawSections.map((sec) => ({ ...sec, items: itemsFor(sec.cat) })).filter((sec) => sec.items.length);
        const nonOffers = resolved.filter((sec) => sec.cat !== "on-sale");
        const pick = (list, source) => {
          const hit = list.find((p) => p.stock > 0 && p.images?.[0]?.src);
          return hit ? { product: hit, source } : null;
        };
        for (const sec of nonOffers) {
          const hit = pick(sec.items, `Auto-picked from "${sec.title}"`);
          if (hit) return hit;
        }
        for (const sec of resolved) {
          const hit = pick(sec.items, `Auto-picked from "${sec.title}"`);
          if (hit) return hit;
        }
        return pick(active, "Auto-picked from active catalog");
      };

      const renderHeroPreview = () => {
        const val = heroSel.value;
        if (val === "none") {
          heroPrev.innerHTML = `<div class="hero-pick-empty">Hero featured product card will be hidden. The welcome text will expand across the banner.</div>`;
          return;
        }
        let product = null;
        let note = "";
        let warn = "";
        if (!val) {
          const hit = computeAutoHero();
          if (!hit) {
            heroPrev.innerHTML = `<div class="hero-pick-empty">No in-stock product with a photo is currently available to show in the hero.</div>`;
            return;
          }
          product = hit.product;
          note = hit.source;
        } else {
          product = allProducts.find((p) => String(p.id) === val) || null;
          if (!product) {
            heroPrev.innerHTML = `<div class="hero-pick-empty">This saved product (#${esc(val)}) no longer exists. On Publish, the shop will fall back to Automatic.</div>`;
            return;
          }
          if (!product.active) warn = "This product is hidden in the shop. Customers won't see it until it is visible.";
          else if (product.stock === 0) warn = "Currently sold out (still shown if selected).";
          else if (!product.images?.[0]?.src) warn = "This product has no photo yet — a placeholder will be shown.";
          note = "Manually selected for the hero banner";
        }
        const thumb = product.images?.[0]?.thumb || product.images?.[0]?.src || "/placeholder.svg";
        heroPrev.innerHTML = `<img src="${esc(thumb)}" alt="" width="48" height="48">
          <div class="hero-pick-meta">
            <b>${esc(product.name)}</b>
            <span>${esc(money(product.price))}${product.regular > product.price ? ` <s>${esc(money(product.regular))}</s>` : ""} · ${product.stock > 0 ? "In stock" : "Sold out"}</span>
            <small>${esc(note)}${warn ? ` · <strong class="hero-pick-warn">${esc(warn)}</strong>` : ""}</small>
          </div>`;
      };

      heroFilter.addEventListener("input", () => {
        const q = heroFilter.value.trim().toLowerCase();
        const cur = heroSel.value;
        $$("optgroup", heroSel).forEach((grp) => {
          let visibleCount = 0;
          $$("option", grp).forEach((opt) => {
            const match = !q || opt.value === cur || (opt.dataset.search || opt.textContent.toLowerCase()).includes(q);
            opt.hidden = !match;
            if (match) visibleCount++;
          });
          grp.hidden = visibleCount === 0;
        });
      });
      heroSel.addEventListener("change", renderHeroPreview);
      const homeHost = $("#home");
      const refreshAutoHero = () => requestAnimationFrame(renderHeroPreview);
      homeHost.addEventListener("input", refreshAutoHero);
      homeHost.addEventListener("change", refreshAutoHero);
      homeHost.addEventListener("click", (e) => {
        if (e.target.closest("[data-add-row], [data-remove], [data-up-row], [data-down]")) refreshAutoHero();
      });
      renderHeroPreview();
    }

    if (only === "menu") {
      menu = rows(
        $("#menu"),
        W.menu || [],
        [
          { k: "title", label: "Menu title", placeholder: "e.g. Kitchen or Furniture" },
          { k: "cats", label: "Categories in this dropdown", type: "cats" },
        ],
        { title: "", cats: [] },
        { addLabel: "+ Add menu group", empty: "No category dropdown menus yet." },
      );
    }

    bindSavePublish(f, async () => {
      const d = Object.fromEntries(new FormData(f));
      let live = { ...L };
      let shop = { ...W };

      if (only === "delivery") {
        const zoneList = zones()
          .map((z) => ({ ...z, label: (z.label || "").trim(), fee: Math.max(0, Math.floor(+z.fee) || 0), id: z.id || asciiId(z.label) }))
          .filter((z) => z.label);
        if (!zoneList.length) throw new Error("Add at least one delivery area with a name.");
        const payList = pays()
          .map((p) => ({ ...p, label: (p.label || "").trim(), number: (p.number || "").trim(), id: p.id || asciiId(p.label) }))
          .filter((p) => p.label);
        if (!payList.some((p) => p.enabled)) throw new Error("Keep at least one enabled payment method.");
        live = {
          ...L,
          ordersOpen: f.ordersOpen.checked,
          closedNote: d.closedNote,
          notice: d.notice.trim(),
          freeOver: Math.max(0, Math.floor(+d.freeOver) || 0),
          minOrder: Math.max(0, Math.floor(+d.minOrder) || 0),
          lowStock: Math.max(0, Math.min(1000000, Math.floor(Number(d.lowStock ?? 5)) || 0)),
          maxPending: Math.max(0, Math.min(1000, Math.floor(Number(d.maxPending ?? 3)) || 0)),
          showLeft: f.showLeft.checked,
          delivery: zoneList,
          payments: payList,
        };
      } else if (only === "shop") {
        const shopName = d.name.trim();
        const phone = d.phone.trim();
        if (!shopName) {
          f.name.focus();
          throw new Error("Shop name is required.");
        }
        if (!phone) {
          f.phone.focus();
          throw new Error("Main phone number is required.");
        }
        shop = {
          ...W,
          name: shopName,
          tagline: d.tagline,
          phone,
          whatsapp: d.whatsapp.trim(),
          email: d.email.trim(),
          hours: d.hours,
          facebook: d.facebook.trim(),
          youtube: d.youtube.trim(),
          address: d.address,
          returns: d.returns,
          about: d.about,
          description: d.description,
          logo: d.logo.trim(),
        };
      } else if (only === "home") {
        const heroVal = d.heroProduct || "";
        const hideProduct = heroVal === "none";
        const featuredProduct = !hideProduct && heroVal ? Math.max(0, Math.floor(+heroVal) || 0) : 0;
        shop = {
          ...W,
          hero: {
            ...(W.hero || {}),
            title: (d.heroTitle ?? "").trim(),
            text: d.heroText,
            button: d.heroButton,
            link: d.heroLink,
            featuredProduct,
            hideProduct,
          },
          banners: banners()
            .map((b) => ({ ...b, title: (b.title || "").trim(), link: (b.link || "").trim() || "/shop/", image: (b.image || "").trim() }))
            .filter((b) => b.image),
          home: home()
            .filter((h) => (h.title || "").trim())
            .map((h) => ({ ...h, title: h.title.trim(), count: Math.max(1, Math.floor(+h.count) || 8) })),
        };
      } else if (only === "menu") {
        shop = {
          ...W,
          menu: menu().filter((m) => m.title),
        };
      }

      const latest = await api("/settings");
      const siteFields = {
        shop: ["name", "tagline", "phone", "whatsapp", "email", "hours", "facebook", "youtube", "address", "returns", "about", "description", "logo"],
        home: ["hero", "banners", "home"],
        menu: ["menu"],
      };
      if (only === "delivery") {
        shop = latest.site;
        live = { ...latest.live, ...Object.fromEntries(["ordersOpen", "closedNote", "notice", "freeOver", "minOrder", "lowStock", "maxPending", "showLeft", "delivery", "payments"].map(key => [key, live[key]])) };
      } else {
        live = latest.live;
        shop = { ...latest.site, ...Object.fromEntries((siteFields[only] || []).map(key => [key, shop[key]])) };
      }
      await api("/settings", { method: "PUT", body: { live, site: shop } });
      L = live;
      W = shop;
      site = shop;
      lowStock = live.lowStock ?? lowStock;
      if (only === "delivery") say("Saved. Customers will see delivery & payment changes within about 2 minutes.");
      else needsPublish("Saved.");
    });
  });

  // ---- Offers ----

  const offers = run(async () => {
    const [s] = await Promise.all([api("/settings"), ensureCatalog()]);
    let W = s.site || {};
    site = W;
    const offersCfg = W.offers || {};
    const showOnHomeInit = Boolean(offersCfg.showOnHome || (W.home || []).some((h) => h.cat === "on-sale"));

    view().innerHTML = `
      <form id="offers-settings-form" class="settings" novalidate>
        <section class="panel">
          ${secHead("Offers visibility & labels", "Choose whether Offers appear in your top menu and home page. Even when enabled, Offers hide automatically everywhere if no visible products are discounted.", "Top navigation, Home page & /offers/", "pub")}
          <p class="hint-box" id="offers-live-summary" role="status"></p>
          ${toggle("Enable Offers section", "offersEnabled", offersCfg.enabled !== false, "Turn off to hide Offers from the navigation bar, home page, and search indexing.")}
          <div class="offers-dependent">
            ${toggle("Show Offers link in top navigation", "showInNav", offersCfg.showInNav !== false, "Automatically hidden when no visible products are discounted.")}
            ${toggle("Show Offers section on Home page", "showOnHome", showOnHomeInit, "Displays a row of discounted products near the top of the home page when offers exist.")}
            <div class="fields2">
              ${field("Navigation link label", "navLabel", offersCfg.navLabel || "Offers", "maxlength=40", "text", "Label in the top menu bar.")}
              ${field("Offers page heading", "offersTitle", offersCfg.title || "Offers", "maxlength=120", "text", "Main heading on /offers/.")}
            </div>
            <div class="fields2">
              ${field("Home section heading", "homeTitle", offersCfg.homeTitle || "Special offers", "maxlength=120", "text", "Heading shown on the home page.")}
              ${field("Home products to show", "homeCount", offersCfg.homeCount || 8, "min=1 max=24 step=1", "number", "How many discounted products to display on the home page.")}
            </div>
            ${field("Offers page intro (optional)", "offersIntro", offersCfg.intro || "", "maxlength=240", "text", "Optional short summary displayed under the heading on /offers/.")}
          </div>
        </section>
        <div class="stick"><button class="btn">Save offer settings</button> <button type="button" class="btn pub-now" id="savepub">Save &amp; Publish now</button><span class="stick-hint">Save your edits here, then Publish to update the website.</span></div>
      </form>
      <section class="panel offers-products-panel" id="offers-list-panel"></section>`;

    const sf = $("#offers-settings-form");
    const dep = $(".offers-dependent", sf);
    const updateOffersSummary = () => {
      const activeDiscounted = allProducts.filter((p) => p.active && p.regular > p.price).length;
      const enabled = sf.offersEnabled.checked;
      const summary = $("#offers-live-summary");
      if (!enabled) {
        summary.innerHTML = `<strong>Offers are turned off.</strong> Customers will not see the Offers link or home page Offers shelf (${activeDiscounted} discounted ${activeDiscounted === 1 ? "product" : "products"} in catalog).`;
      } else if (activeDiscounted === 0) {
        summary.innerHTML = `<strong>No products are currently on offer.</strong> Offers are automatically hidden from the navigation bar and home page until at least one visible product has an Old price higher than its Selling price.`;
      } else {
        const where = [sf.showInNav.checked && "top navigation", sf.showOnHome.checked && "home page", "/offers/"].filter(Boolean).join(", ");
        summary.innerHTML = `<strong>${activeDiscounted} visible ${activeDiscounted === 1 ? "product is" : "products are"} on offer.</strong> Active locations: ${esc(where)}.`;
      }
    };
    const syncOffersDisabled = () => {
      const on = sf.offersEnabled.checked;
      dep.classList.toggle("is-disabled", !on);
      $$("input, select, textarea", dep).forEach((el) => { el.disabled = !on; });
      updateOffersSummary();
    };
    sf.offersEnabled.addEventListener("change", syncOffersDisabled);
    sf.showInNav.addEventListener("change", updateOffersSummary);
    sf.showOnHome.addEventListener("change", updateOffersSummary);
    syncOffersDisabled();

    bindSavePublish(sf, async () => {
      const latest = await api("/settings");
      const nextOffers = {
        enabled: sf.offersEnabled.checked,
        showInNav: sf.showInNav.checked,
        navLabel: sf.navLabel.value.trim() || "Offers",
        title: sf.offersTitle.value.trim() || "Offers",
        intro: sf.offersIntro.value.trim(),
        showOnHome: sf.showOnHome.checked,
        homeTitle: sf.homeTitle.value.trim() || "Special offers",
        homeCount: Math.max(1, Math.min(24, Math.floor(+sf.homeCount.value) || 8)),
      };
      let homeList = Array.isArray(latest.site?.home) ? [...latest.site.home] : [];
      if (!nextOffers.showOnHome) {
        homeList = homeList.filter((h) => h.cat !== "on-sale");
      } else {
        homeList = homeList.map((h) => (h.cat === "on-sale" ? { ...h, title: nextOffers.homeTitle, count: nextOffers.homeCount } : h));
      }
      const nextSite = { ...latest.site, offers: nextOffers, home: homeList };
      await api("/settings", { method: "PUT", body: { live: latest.live, site: nextSite } });
      W = nextSite;
      site = nextSite;
      needsPublish("Offer settings saved.");
    });

    const renderOffersProducts = () => {
      const panel = $("#offers-list-panel");
      const discounted = allProducts
        .filter((p) => p.regular > p.price)
        .sort((a, b) => offPct(b) - offPct(a) || b.id - a.id);
      const candidates = allProducts.filter((p) => p.active && p.regular <= p.price);
      const firstCand = candidates[0];
      panel.innerHTML = `
        ${secHead("Products on offer", "Discounted items have an Old price higher than their Selling price. Add or update offers below — prices go live in ~2 minutes; newly adding or removing an item's offer status requires Publish to update /offers/.", "Storefront & /offers/", "both")}
        <form id="add-offer-form" class="offer-add-form">
          <h3 id="add-offer-heading">Add a product to Offers</h3>
          ${candidates.length ? `
            <div class="field">
              <label for="offer-add-product"><span class="flabel">Product</span></label>
              <input type="search" id="offer-add-filter" data-ignore-dirty placeholder="Filter products by name or SKU…" aria-label="Filter products to discount">
              <select name="productId" id="offer-add-product">
                ${candidates.map((p) => `<option value="${p.id}" data-search="${esc((p.name + " " + (p.sku || "")).toLowerCase())}">${esc(p.name)} — ${esc(money(p.price))}</option>`).join("")}
              </select>
            </div>
            <div class="fields2">
              ${field("Offer price (৳)", "offerPrice", firstCand?.price ?? 0, "required min=0 step=1", "number", "Lower selling price customers will pay.")}
              ${field("Old price (৳)", "oldPrice", firstCand?.price ?? 0, "required min=1 step=1", "number", "Higher crossed-out price (must be above Offer price).")}
            </div>
            <div class="inline-actions">
              <button class="btn">Add to offers</button>
              <span class="offer-add-preview" id="offer-add-preview" aria-live="polite"></span>
            </div>
          ` : `<p class="empty-state">All active products are already on offer, or no active products exist yet.</p>`}
        </form>
        <div class="summary-bar"><span><b>${discounted.length}</b> ${discounted.length === 1 ? "product" : "products"} currently discounted</span><span>Edit prices inline or click Remove offer to restore regular pricing.</span></div>
        <div class="scroll"><table class="tbl"><tr><th></th><th>Product</th><th>Offer price (৳)</th><th>Old price (৳)</th><th>Discount</th><th></th></tr><tbody id="offer-rows">
        ${discounted.map((p) => {
          const pct = offPct(p);
          const saveAmt = p.regular - p.price;
          return `<tr data-id="${p.id}" class="${p.active ? "" : "off"}">
            <td><img class="mini" src="${esc(p.images?.[0]?.thumb || p.images?.[0]?.src || "/placeholder.svg")}" alt="" loading="lazy" decoding="async" width="44" height="44"></td>
            <td><a class="link prod-title" href="#product/${p.id}">${esc(p.name)}</a>${!p.active ? ` <span class="tag">Hidden</span>` : ""}${p.stock === 0 ? ` <span class="tag warn">Sold out</span>` : ""}</td>
            <td data-l="Offer price"><input class="num" type="number" min="0" step="1" inputmode="numeric" data-offer-q="price" value="${p.price}" aria-label="Offer price of ${esc(p.name)}"></td>
            <td data-l="Old price"><input class="num" type="number" min="0" step="1" inputmode="numeric" data-offer-q="regular" value="${p.regular}" aria-label="Old price of ${esc(p.name)}"></td>
            <td data-l="Discount"><span class="tag delivered">−${pct}%</span> <small class="offer-discount-meta">Save ${money(saveAmt)}</small></td>
            <td class="actions"><button type="button" class="link" data-end-offer="${p.id}">Remove offer</button></td>
          </tr>`;
        }).join("") || `<tr><td colspan="6" class="empty-cell">No discounted products right now. Use the form above to add an offer.</td></tr>`}
        </tbody></table></div>`;

      updateOffersSummary();

      const addForm = $("#add-offer-form", panel);
      const sel = $("#offer-add-product", panel);
      const filter = $("#offer-add-filter", panel);
      const preview = $("#offer-add-preview", panel);
      if (addForm && sel) {
        const updateAddPreview = () => {
          const offerP = Math.floor(+addForm.offerPrice.value);
          const oldP = Math.floor(+addForm.oldPrice.value);
          if (!Number.isFinite(offerP) || !Number.isFinite(oldP) || oldP <= 0) {
            preview.textContent = "";
            return;
          }
          if (oldP <= offerP) {
            preview.textContent = "Old price must be higher than Offer price.";
            return;
          }
          const pct = Math.round(((oldP - offerP) / oldP) * 100);
          preview.textContent = `Shows −${pct}% off (saves ${money(oldP - offerP)})`;
        };
        sel.addEventListener("change", () => {
          const prod = allProducts.find((p) => String(p.id) === sel.value);
          if (prod) {
            addForm.offerPrice.value = prod.price;
            addForm.oldPrice.value = prod.price;
            updateAddPreview();
          }
        });
        addForm.offerPrice.addEventListener("input", updateAddPreview);
        addForm.oldPrice.addEventListener("input", updateAddPreview);
        filter?.addEventListener("input", () => {
          const q = filter.value.trim().toLowerCase();
          const cur = sel.value;
          $$("option", sel).forEach((opt) => {
            opt.hidden = Boolean(q && opt.value !== cur && !(opt.dataset.search || opt.textContent.toLowerCase()).includes(q));
          });
        });
        updateAddPreview();
        addForm.onsubmit = run(async (e) => {
          e.preventDefault();
          const prod = allProducts.find((p) => String(p.id) === sel.value);
          if (!prod) return;
          const offerP = Math.max(0, Math.floor(+addForm.offerPrice.value) || 0);
          const oldP = Math.max(0, Math.floor(+addForm.oldPrice.value) || 0);
          if (oldP <= offerP) throw new Error("Old price must be higher than Offer price to create an offer.");
          const r = await api("/products/" + prod.id, { method: "PATCH", body: { price: offerP, regular: oldP } });
          prod.price = r.price ?? offerP;
          prod.regular = r.regular ?? oldP;
          if (r.stock !== undefined) prod.stock = r.stock;
          unsaved = $(".save-status", sf)?.textContent === "Unsaved changes";
          renderOffersProducts();
          publicationStatus();
          say(`${prod.name} added to Offers.`);
        });
      }

      $$("[data-offer-q]", panel).forEach((inp) => {
        inp.onchange = run(async () => {
          if (inp.disabled || !inp.reportValidity()) return;
          const row = inp.closest("tr");
          const p = allProducts.find((x) => x.id === +row.dataset.id);
          if (!p) return;
          const key = inp.dataset.offerQ;
          const val = Math.max(0, Math.floor(+inp.value) || 0);
          inp.disabled = true;
          let r;
          try {
            r = await api("/products/" + p.id, { method: "PATCH", body: { [key]: val } });
          } catch (error) {
            inp.value = p[key];
            throw error;
          } finally {
            inp.disabled = false;
          }
          const wasOffer = p.regular > p.price;
          p.price = r.price ?? (key === "price" ? val : p.price);
          p.regular = r.regular ?? (key === "regular" ? val : p.regular);
          if (r.stock !== undefined) p.stock = r.stock;
          renderOffersProducts();
          if (wasOffer !== (p.regular > p.price)) publicationStatus();
          say(p.regular > p.price ? `${p.name} offer updated.` : `${p.name} removed from Offers.`);
        });
      });

      $$("[data-end-offer]", panel).forEach((btn) => {
        btn.onclick = run(async () => {
          const p = allProducts.find((x) => String(x.id) === btn.dataset.endOffer);
          if (!p) return;
          const r = await api("/products/" + p.id, { method: "PATCH", body: { regular: p.price } });
          p.price = r.price ?? p.price;
          p.regular = r.regular ?? p.price;
          if (r.stock !== undefined) p.stock = r.stock;
          renderOffersProducts();
          publicationStatus();
          say(`${p.name} removed from Offers.`);
        });
      });
    };
    renderOffersProducts();
  });

  // ---- Start ----

  const blog = writing("post", "post");
  const routes = {
    dashboard,
    analytics,
    operations,
    orders,
    products,
    categories: cats,
    coupons,
    offers,
    customers,
    reviews,
    messages,
    tags,
    pages: writing("page", "page"),
    blog,
    delivery: () => settings("delivery"),
    shop: () => settings("shop"),
    home: () => settings("home"),
    menu: () => settings("menu"),
    settings: () => settings("delivery"), // old bookmarks
    product: async (id) => {
      await ensureCatalog(true);
      const p = allProducts.find((x) => x.id === +id);
      if (p) editProduct(p);
      else await products();
    },
    "new-product": async () => {
      await ensureCatalog();
      editProduct({ cats: [], images: [], attrs: [], active: true, price: 0, regular: 0, stock: 0, name: "", slug: "" }, true);
    },
    "new-post": () => blog.add(),
    publish: async () => {
      await operations();
      $("#pub-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
  };
  const NAVTAB = { product: "products", "new-product": "products", "new-post": "blog", settings: "delivery", publish: "operations" };

  let here = "";
  function go() {
    if (savingChanges) {
      history.replaceState(null, "", "#" + here);
      const previous = here.split("/")[0] || "dashboard";
      $("#admin-section").value = NAVTAB[previous] || previous;
      say("Please wait for your changes to finish saving.");
      return;
    }
    if (unsaved && !confirm(LEAVE)) {
      history.replaceState(null, "", "#" + here);
      const previous = here.split("/")[0] || "dashboard";
      $("#admin-section").value = NAVTAB[previous] || previous;
      return;
    }
    unsaved = false;
    navigationGeneration++;
    clearTimeout(overviewVisitorTimer);
    catalogPromise = null;
    catsPromise = null;
    clearProductPhotoPreviews();
    cleanupUploads();
    const [first, arg] = location.hash.slice(1).split("/");
    const tab = routes[first] ? first : "dashboard";
    here = location.hash.slice(1);
    const nav = NAVTAB[tab] || tab;
    $("#admin-section").value = nav;
    const primary = ["categories", "tags"].includes(nav) ? "products" : ["menu", "pages", "blog"].includes(nav) ? "home" : nav === "shop" ? "delivery" : nav === "offers" ? "coupons" : nav;
    say("");
    $("#err").textContent = "";
    const [title, help, mode] = HEADS[nav] || ["", "", ""];
    const parts = SUBGROUPS.find((g) => g[nav]);
    $$("#tabs a").forEach((a) => {
      const current = a.getAttribute("href") === "#" + primary;
      a.classList.toggle("on", current);
      if (current) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    const badges = effectBadges(mode);
    $("#head").innerHTML =
      (parts
        ? `<div class="subtabs">${Object.entries(parts)
            .map(([k, v]) => `<a href="#${k}" class="${k === nav ? "on" : ""}">${esc(v)}</a>`)
            .join("")}</div>`
        : "") + `<div class="headrow"><h1 tabindex="-1">${esc(title)}</h1>${badges ? `<div class="headbadges">${badges}</div>` : ""}</div><p class="meta">${esc(help)}</p>`;
    view().innerHTML = `<div class="panel empty-state">Loading…</div>`;
    view().setAttribute("aria-busy", "true");
    const generation = navigationGeneration;
    Promise.resolve(run(() => routes[tab](arg))()).finally(() => { if (generation === navigationGeneration) view().removeAttribute("aria-busy"); });
    $("#head h1")?.focus({ preventScroll: true });
    scrollTo(0, 0);
  }

  new MutationObserver(() => {
    $$("#view table.tbl").forEach(table => {
      let region = table.closest(".scroll");
      if (!region) { region = document.createElement("div"); region.className = "scroll"; table.before(region); region.append(table); }
      if (!region.hasAttribute("role")) {
        region.setAttribute("role", "region"); region.setAttribute("aria-label", "Scrollable table"); region.tabIndex = 0;
        const hint = document.createElement("p"); hint.className = "scroll-hint"; hint.textContent = "Swipe across the table to see all columns.";
        region.before(hint);
      }
    });
  }).observe(view(), { childList: true, subtree: true });

  // The search box finds tasks by their everyday words, and products by name.
  function finder() {
    const box = $("#find"),
      res = $("#findres");
    const close = () => {
      res.hidden = true;
    };
    box.oninput = run(async () => {
      const q = box.value.trim().toLowerCase();
      if (!q) return close();
      if (!productsLoaded) await ensureCatalog();
      if (box.value.trim().toLowerCase() !== q) return;
      const jobs = JOBS.filter(([label, , words]) => (label + " " + words).toLowerCase().includes(q)).slice(0, 5);
      const items = allProducts.filter((p) => (p.name + " " + (p.sku || "")).toLowerCase().includes(q)).slice(0, 6);
      res.innerHTML =
        jobs.map(([label, href]) => `<a href="${href}">${esc(label)}</a>`).join("") +
        items.map((p) => `<a href="#product/${p.id}"><small>Product</small> ${esc(p.name)}</a>`).join("") ||
        "<p>Nothing found. Try another word.</p>";
      res.hidden = false;
    });
    res.onclick = () => {
      box.value = "";
      close();
    };
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".adminfind")) close();
    });
  }

  // Small numbers on the menu, so waiting work is seen from any page.
  const counts = async () => {
    const d = await api("/dashboard").catch(() => null);
    if (!d) return;
    const show = (k, n) => {
      const e = $(`[data-count="${k}"]`);
      if (!e) return;
      e.textContent = n;
      e.hidden = !n;
    };
    show("orders", d.pending);
    show("messages", d.unread);
    show("reviews", d.reviews);
  };

  async function enter() {
    publicationStatus();
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#admin-section").innerHTML = Object.entries(HEADS).map(([key, [label]]) => `<option value="${key}">${esc(label)}</option>`).join("");
    $("#admin-section").onchange = (e) => { location.hash = e.target.value; };
    $("#tabs").innerHTML = NAV_GROUPS.map(
      ([group, items]) =>
        `<div class="nav-group">${esc(group)}</div>` +
        items.map(([k, v]) => `<a href="#${k}">${esc(v)}<i data-count="${k}" hidden></i></a>`).join(""),
    ).join("");
    try {
      publication.dirty = publication.dirty || !!localStorage.getItem("dirty");
    } catch {}
    renderPublication();
    finder();
    go();
    counts();
    const s = await api("/settings").catch(() => ({}));
    site = s.site || null;
    lowStock = s.live?.lowStock ?? lowStock;
  }

  addEventListener("hashchange", go);
  $("#pub").onclick = (e) => { e.preventDefault(); publish(); };
  $("#pub2").onclick = (e) => { e.preventDefault(); publish(); };
  $("#pubdismiss").onclick = () => {
    if (publication.latest?.id) dismissFailedId(publication.latest.id);
    renderPublication();
  };
  document.addEventListener("input", (e) => {
    if (e.target.closest("#view form") && !e.target.matches("[data-pick-filter], [data-ignore-dirty]")) unsaved = true;
  });
  addEventListener("beforeunload", (e) => {
    if (unsaved) e.preventDefault();
  });
  addEventListener("pagehide", event => { if (!event.persisted) clearProductPhotoPreviews(); cleanupUploads(); });
  $("#out").onclick = () => logout();
  $("#login").onsubmit = (e) => {
    e.preventDefault();
    token = $("#tok").value.trim();
    session("t", token);
    if ($("#keep").checked)
      try {
        localStorage.setItem("keep", token);
      } catch {}
    $("#tok").value = "";
    enter();
  };
  if (token) enter();
})();
