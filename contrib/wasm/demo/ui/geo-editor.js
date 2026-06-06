import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from "@codemirror/view";
import { EditorState, Compartment, StateEffect, StateField } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import { autocompletion } from "@codemirror/autocomplete";
import { syntaxHighlighting, defaultHighlightStyle } from "@codemirror/language";
import { GEO_KEYWORDS, GEO_SNIPPETS, buildMeshOptionCompletions } from "../geo-hints.js";

const darkTheme = EditorView.theme({
  "&": {
    color: "#e8edf7",
    backgroundColor: "#0a0e14",
    fontSize: "13px",
    height: "100%",
  },
  ".cm-content": {
    fontFamily: "Consolas, 'Cascadia Code', 'Segoe UI Mono', monospace",
    caretColor: "#e8edf7",
  },
  ".cm-gutters": {
    backgroundColor: "#0d121b",
    color: "#6b7a94",
    border: "none",
  },
  ".cm-activeLineGutter": { backgroundColor: "#151c28" },
  ".cm-activeLine": { backgroundColor: "#121826" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
    backgroundColor: "#2a3f66 !important",
  },
  ".cm-tooltip-autocomplete": {
    backgroundColor: "#121826",
    border: "1px solid #31405a",
    color: "#e8edf7",
  },
  ".cm-completionLabel": { fontFamily: "inherit" },
  ".cm-completionDetail": { color: "#93a3bd", fontStyle: "italic" },
});

const setCompletionsEffect = StateEffect.define();

function geoCompletions(context) {
  const word = context.matchBefore(/[\w.*]+/);
  if (!word || (word.from === word.to && !context.explicit)) return null;
  return {
    from: word.from,
    options: context.state.field(completionOptionsField),
    validFor: /^[\w.*]*$/,
  };
}

const completionOptionsField = StateField.define({
  create: () => [],
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setCompletionsEffect)) return effect.value;
    }
    return value;
  },
});

export class GeoEditor {
  constructor(container, { onRun, onChange } = {}) {
    this.container = container;
    this.onRun = onRun;
    this.onChange = onChange;
    this.readOnlyCompartment = new Compartment();

    const runKeymap = keymap.of([
      {
        key: "Ctrl-Enter",
        mac: "Cmd-Enter",
        run: () => {
          this.onRun?.();
          return true;
        },
      },
      ...defaultKeymap,
      ...historyKeymap,
      indentWithTab,
    ]);

    this.view = new EditorView({
      state: EditorState.create({
        doc: "",
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          drawSelection(),
          history(),
          cpp(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          darkTheme,
          completionOptionsField,
          autocompletion({ override: [geoCompletions], activateOnTyping: true }),
          runKeymap,
          this.readOnlyCompartment.of(EditorState.readOnly.of(false)),
          EditorView.lineWrapping,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) this.onChange?.(this.getValue());
          }),
        ],
      }),
      parent: container,
    });
  }

  setCompletions(meshOptions) {
    const meshOpts = buildMeshOptionCompletions(meshOptions);
    const base = [
      ...GEO_SNIPPETS.map((s) => ({ ...s, type: "keyword" })),
      ...GEO_KEYWORDS.map((k) => ({ label: k, type: "keyword" })),
      ...meshOpts.map((o) => ({ ...o, type: "property" })),
    ];
    this.view.dispatch({ effects: setCompletionsEffect.of(base) });
  }

  setValue(text, { silent = false } = {}) {
    this.view.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: text },
    });
    if (!silent) this.onChange?.(this.getValue());
  }

  getValue() {
    return this.view.state.doc.toString();
  }

  focus() {
    this.view.focus();
  }

  refreshLayout() {
    this.view.requestMeasure();
  }

  dispose() {
    this.view.destroy();
  }
}
