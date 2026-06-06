const CATEGORY_ORDER = [
  "algorithm",
  "size",
  "quality",
  "export",
  "partition",
  "display",
  "colors",
  "other",
  "deprecated",
];

const CATEGORY_LABELS = {
  algorithm: "Algorithm",
  size: "Size",
  quality: "Quality",
  export: "Export",
  partition: "Partition",
  display: "Display",
  colors: "Colors",
  other: "Other",
  deprecated: "Deprecated",
};

export class OptionsPanel {
  constructor(container, meshOptions, onChange) {
    this.container = container;
    this.options = meshOptions.options || [];
    this.values = new Map();
    this.onChange = onChange;
    this.activeCategory = "algorithm";
    this.search = "";
    this.initDefaults();
    this.render();
  }

  initDefaults() {
    this.options.forEach((opt) => {
      this.values.set(opt.fullName, structuredClone(opt.default));
    });
  }

  restoreDefaults() {
    this.initDefaults();
    this.renderControls();
    this.onChange?.(this.getValues());
  }

  applyPreset(presetValues) {
    Object.entries(presetValues).forEach(([name, value]) => {
      this.values.set(name, value);
    });
    this.renderControls();
    this.onChange?.(this.getValues());
  }

  getValues() {
    return Object.fromEntries(this.values.entries());
  }

  render() {
    this.container.innerHTML = "";
    const toolbar = document.createElement("div");
    toolbar.className = "options-toolbar";
    toolbar.innerHTML = `
      <input type="search" id="option-search" placeholder="Search Mesh options..." />
      <button type="button" id="restore-defaults">Reset defaults</button>
    `;
    this.container.appendChild(toolbar);

    const tabs = document.createElement("div");
    tabs.className = "option-tabs";
    CATEGORY_ORDER.forEach((cat) => {
      const count = this.options.filter((o) => o.category === cat).length;
      if (!count) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = `${CATEGORY_LABELS[cat]} (${count})`;
      btn.dataset.category = cat;
      btn.className = cat === this.activeCategory ? "active" : "";
      btn.addEventListener("click", () => {
        this.activeCategory = cat;
        this.render();
      });
      tabs.appendChild(btn);
    });
    this.container.appendChild(tabs);

    this.controlsEl = document.createElement("div");
    this.controlsEl.className = "option-controls";
    this.container.appendChild(this.controlsEl);

    toolbar.querySelector("#option-search").addEventListener("input", (e) => {
      this.search = e.target.value.trim().toLowerCase();
      this.renderControls();
    });
    toolbar.querySelector("#restore-defaults").addEventListener("click", () => {
      this.restoreDefaults();
    });

    this.renderControls();
  }

  renderControls() {
    this.controlsEl.innerHTML = "";
    const filtered = this.options.filter((opt) => {
      if (this.search) {
        return (
          opt.fullName.toLowerCase().includes(this.search) ||
          opt.description.toLowerCase().includes(this.search)
        );
      }
      return opt.category === this.activeCategory;
    });

    filtered.forEach((opt) => {
      const row = document.createElement("label");
      row.className = "option-row";
      row.title = opt.description;

      const title = document.createElement("div");
      title.className = "option-title";
      title.innerHTML = `<strong>${opt.fullName}</strong>${opt.deprecated ? " <em>(deprecated)</em>" : ""}`;
      row.appendChild(title);

      const desc = document.createElement("div");
      desc.className = "option-desc";
      desc.textContent = opt.description;
      row.appendChild(desc);

      const inputWrap = document.createElement("div");
      inputWrap.className = "option-input";
      const disabled = opt.readonly;

      if (opt.type === "number") {
        const input = document.createElement("input");
        input.type = "number";
        input.step = "any";
        input.disabled = disabled;
        input.value = this.values.get(opt.fullName);
        input.addEventListener("input", () => {
          this.values.set(opt.fullName, Number(input.value));
          this.onChange?.(this.getValues());
        });
        inputWrap.appendChild(input);
      } else if (opt.type === "color") {
        const val = this.values.get(opt.fullName);
        ["r", "g", "b", "a"].forEach((channel) => {
          const input = document.createElement("input");
          input.type = "number";
          input.min = 0;
          input.max = 255;
          input.disabled = disabled;
          input.value = val[channel] ?? 255;
          input.title = channel.toUpperCase();
          input.addEventListener("input", () => {
            const current = this.values.get(opt.fullName);
            current[channel] = Number(input.value);
            this.onChange?.(this.getValues());
          });
          inputWrap.appendChild(input);
        });
      } else {
        const input = document.createElement("input");
        input.type = "text";
        input.disabled = disabled;
        input.value = this.values.get(opt.fullName) ?? "";
        input.addEventListener("input", () => {
          this.values.set(opt.fullName, input.value);
          this.onChange?.(this.getValues());
        });
        inputWrap.appendChild(input);
      }

      row.appendChild(inputWrap);
      this.controlsEl.appendChild(row);
    });

    if (!filtered.length) {
      this.controlsEl.innerHTML = `<p class="empty">No options match the current filter.</p>`;
    }
  }

  refreshReadonly(getNumber) {
    this.options.filter((o) => o.readonly && o.type === "number").forEach((opt) => {
      try {
        const value = getNumber(opt.fullName);
        this.values.set(opt.fullName, value);
      } catch (_) {
        /* ignore */
      }
    });
    this.renderControls();
  }
}
