import { useLayoutEffect, useRef } from "react";
import { Compartment, EditorState, Prec, Transaction } from "@codemirror/state";
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  tooltips,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  closeCompletion,
} from "@codemirror/autocomplete";
import { python } from "@codemirror/lang-python";
import { tags } from "@lezer/highlight";

const appearance = new Compartment();
const codeFont =
  '"SF Mono", Menlo, Consolas, "PingFang SC", "Microsoft YaHei UI", monospace';

function theme(dark) {
  const ink = dark ? "#e8edf5" : "#172334";
  const muted = dark ? "#94a1b4" : "#667486";
  const accent = dark ? "#80bfff" : "#0067d8";
  return [
    EditorView.theme(
      {
        "&": { color: ink, background: "transparent", fontSize: "14px" },
        "&.cm-focused": { outline: "none" },
        ".cm-scroller": {
          fontFamily: codeFont,
          lineHeight: 1.65,
          fontVariantLigatures: "none",
          overflowX: "auto",
          overscrollBehaviorX: "contain",
        },
        ".cm-content": {
          userSelect: "text",
          caretColor: accent,
          padding: "10px 0",
        },
        ".cm-line": { padding: "0 14px 0 12px" },
        ".cm-content ::selection, .cm-content::selection": {
          backgroundColor: "#3688fb42",
        },
        ".cm-gutters": {
          background: "transparent",
          color: muted,
          fontSize: "12px",
          borderRight: "1px solid #8491a326",
          userSelect: "none",
        },
        ".cm-lineNumbers .cm-gutterElement": {
          minWidth: "35px",
          padding: "2px 9px 0 8px",
        },
        ".cm-activeLine, .cm-activeLineGutter": {
          backgroundColor: "transparent",
        },
        "&.cm-focused .cm-activeLine": {
          backgroundColor: dark ? "#66adff12" : "#247aff0c",
        },
        "&.cm-focused .cm-activeLineGutter": { color: accent },
        "&.cm-focused .cm-matchingBracket": {
          backgroundColor: "#4797ff32",
          borderRadius: "3px",
        },
        ".cm-tooltip.cm-tooltip-autocomplete": {
          zIndex: 100000,
          background: dark ? "#252a34f5" : "#fffffff7",
          color: ink,
          border: "1px solid #8491a342",
          borderRadius: "11px",
          overflow: "hidden",
          boxShadow: "0 8px 26px #121c3824, 0 2px 5px #17264012",
          backdropFilter: "blur(18px)",
          padding: "4px",
        },
        ".cm-tooltip-autocomplete > ul": {
          fontFamily: codeFont,
          fontSize: "13px",
          lineHeight: "23px",
          maxHeight: "190px",
        },
        ".cm-tooltip-autocomplete > ul > li": {
          borderRadius: "6px",
          padding: "1px 10px 1px 4px",
        },
        ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
          background: "#0877e8",
          color: "#fff",
        },
        ".cm-completionMatchedText": {
          textDecoration: "none",
          fontWeight: "700",
        },
      },
      { dark },
    ),
    syntaxHighlighting(
      HighlightStyle.define([
        { tag: tags.comment, color: muted, fontStyle: "italic" },
        {
          tag: [tags.keyword, tags.modifier],
          color: dark ? "#ff88be" : "#aa246f",
          fontWeight: "600",
        },
        {
          tag: [tags.string, tags.regexp],
          color: dark ? "#ff9c86" : "#b33726",
        },
        {
          tag: [tags.number, tags.bool, tags.null, tags.atom],
          color: dark ? "#c3a7ff" : "#6843b8",
        },
        {
          tag: [
            tags.function(tags.variableName),
            tags.function(tags.propertyName),
            tags.standard(tags.variableName),
          ],
          color: dark ? "#82cbfc" : "#075ca8",
        },
        {
          tag: [
            tags.className,
            tags.typeName,
            tags.definition(tags.variableName),
          ],
          color: dark ? "#65d7c4" : "#006c68",
        },
        { tag: tags.invalid, textDecoration: "underline wavy #e4514a" },
      ]),
    ),
  ];
}

const lightStyle = theme(false);
const darkStyle = theme(true);

export function CodeCell({ source, onChange, onRun, focus, dark }) {
  const host = useRef(null);
  const view = useRef(null);
  const handlers = useRef(null);

  useLayoutEffect(() => {
    handlers.current = { onChange, onRun };
  });

  useLayoutEffect(() => {
    const run = (key, mode) => ({
      key,
      stopPropagation: true,
      run(editor) {
        if (editor.composing) return false;
        closeCompletion(editor);
        handlers.current.onRun(mode);
        return true;
      },
    });
    const editor = new EditorView({
      parent: host.current,
      doc: source,
      extensions: [
        appearance.of(dark ? darkStyle : lightStyle),
        python(),
        history(),
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        EditorState.tabSize.of(4),
        indentUnit.of("    "),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          "aria-label": "Python 代码单元格",
          "aria-keyshortcuts": "Shift+Enter Control+Enter Alt+Enter",
          spellcheck: "false",
          autocapitalize: "off",
        }),
        // Notebook panes clip overflow. Render suggestions above window surfaces.
        tooltips({ parent: document.body }),
        autocompletion({ maxRenderedOptions: 20, activateOnTypingDelay: 140 }),
        Prec.highest(
          keymap.of([
            run("Shift-Enter", "next"),
            run("Ctrl-Enter", "stay"),
            run("Meta-Enter", "stay"),
            run("Alt-Enter", "insert"),
          ]),
        ),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          { key: "Tab", run: acceptCompletion },
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (
            update.docChanged &&
            !update.transactions.some((tx) => tx.annotation(Transaction.remote))
          ) {
            handlers.current.onChange(update.state.doc.toString());
          }
        }),
      ],
    });
    view.current = editor;
    return () => {
      view.current = null;
      editor.destroy();
    };
  }, []);

  useLayoutEffect(() => {
    const editor = view.current;
    const style = dark ? darkStyle : lightStyle;
    if (appearance.get(editor.state) !== style)
      editor.dispatch({ effects: appearance.reconfigure(style) });
  }, [dark]);

  useLayoutEffect(() => {
    const editor = view.current;
    if (source !== editor.state.doc.toString()) {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: source },
        annotations: [
          Transaction.remote.of(true),
          Transaction.addToHistory.of(false),
        ],
      });
    }
  }, [source]);

  useLayoutEffect(() => {
    if (!focus) return;
    const editor = view.current;
    editor.focus();
    const range = focus.selection;
    editor.dispatch({
      selection:
        range && range.head <= editor.state.doc.length ? range : undefined,
      scrollIntoView: !focus.errorMatch,
    });
  }, [focus]);

  return <div className="code-cell" ref={host} />;
}
