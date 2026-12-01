"use client";

import { useCallback, useMemo, useReducer } from "react";

// Undo/redo for the map document. Documents are never mutated (see
// lib/editor.js), so history is a list of whole documents that share most of
// their objects with each other.
//
// commit(doc, label, key?) records a step. Steps with the same `key` in a row
// (e.g. typing a station name letter by letter) merge into one undo step.

const LIMIT = 200;

function reducer(state, action) {
  switch (action.type) {
    case "commit": {
      if (action.doc === state.present) return state;
      if (action.key && action.key === state.key) {
        return { ...state, present: action.doc };
      }
      return {
        past: [...state.past.slice(-LIMIT), { doc: state.present, label: action.label }],
        present: action.doc,
        future: [],
        key: action.key ?? null,
      };
    }
    case "undo": {
      const last = state.past.at(-1);
      if (!last) return state;
      return {
        past: state.past.slice(0, -1),
        present: last.doc,
        future: [{ doc: state.present, label: last.label }, ...state.future],
        key: null,
      };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return {
        past: [...state.past, { doc: state.present, label: next.label }],
        present: next.doc,
        future: state.future.slice(1),
        key: null,
      };
    }
    case "seal":
      return state.key ? { ...state, key: null } : state;
    default:
      return state;
  }
}

export function useHistory(initialDoc) {
  const [state, dispatch] = useReducer(reducer, initialDoc, (doc) => ({
    past: [],
    present: doc,
    future: [],
    key: null,
  }));

  const commit = useCallback(
    (doc, label, key) => dispatch({ type: "commit", doc, label, key }),
    []
  );
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  // Ends a run of merged steps (call on blur of a text field).
  const seal = useCallback(() => dispatch({ type: "seal" }), []);

  return useMemo(
    () => ({
      doc: state.present,
      commit,
      undo,
      redo,
      seal,
      undoLabel: state.past.at(-1)?.label ?? null,
      redoLabel: state.future[0]?.label ?? null,
    }),
    [state, commit, undo, redo, seal]
  );
}
