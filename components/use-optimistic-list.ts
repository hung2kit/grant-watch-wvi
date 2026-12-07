"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiClientError, apiFetch } from "@/lib/client-api";

type WithId = { id: number };

export type MutationResult = { ok: true } | { ok: false; fields?: Record<string, string>; message: string };

function failure(err: unknown): MutationResult {
  if (err instanceof ApiClientError) return { ok: false, fields: err.fields, message: err.message };
  return { ok: false, message: "Something went wrong. Try again." };
}

/**
 * Local list state with optimistic create/update/delete against `${endpoint}` and `${endpoint}/:id`.
 * Failures restore the previous row, show a toast, and flag the row id in `flashed` for a visible rollback.
 */
export function useOptimisticList<T extends WithId>(initial: T[], endpoint: string, sort: (a: T, b: T) => number) {
  const [rows, setRows] = useState<T[]>(initial);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [flashed, setFlashed] = useState<Set<number>>(new Set());
  const tempId = useRef(-1);

  const flash = useCallback((id: number) => {
    setFlashed((s) => new Set(s).add(id));
    setTimeout(
      () =>
        setFlashed((s) => {
          const n = new Set(s);
          n.delete(id);
          return n;
        }),
      1600,
    );
  }, []);

  const create = useCallback(
    async (input: Record<string, unknown>, draft: Omit<T, "id">, successMsg: string): Promise<MutationResult> => {
      const id = tempId.current--;
      setRows((r) => [...r, { ...draft, id } as T].sort(sort));
      try {
        const saved = await apiFetch<T>(endpoint, { method: "POST", json: input });
        setRows((r) => r.map((x) => (x.id === id ? saved : x)).sort(sort));
        toast.success(successMsg);
        return { ok: true };
      } catch (err) {
        setRows((r) => r.filter((x) => x.id !== id));
        const f = failure(err);
        if (!f.ok && !f.fields) toast.error(f.message);
        return f;
      }
    },
    [endpoint, sort],
  );

  const update = useCallback(
    async (id: number, patch: Partial<T>, successMsg: string): Promise<MutationResult> => {
      const previous = rowsRef.current.find((x) => x.id === id);
      setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      try {
        const saved = await apiFetch<T>(`${endpoint}/${id}`, { method: "PATCH", json: patch });
        setRows((r) => r.map((x) => (x.id === id ? saved : x)).sort(sort));
        toast.success(successMsg);
        return { ok: true };
      } catch (err) {
        if (previous) {
          const prev = previous;
          setRows((r) => r.map((x) => (x.id === id ? prev : x)));
          flash(id);
        }
        const f = failure(err);
        if (!f.ok) toast.error(f.message);
        return f;
      }
    },
    [endpoint, sort, flash],
  );

  const remove = useCallback(
    async (id: number, successMsg: string): Promise<MutationResult> => {
      const index = rowsRef.current.findIndex((x) => x.id === id);
      const previous = rowsRef.current[index];
      setRows((r) => r.filter((x) => x.id !== id));
      try {
        await apiFetch(`${endpoint}/${id}`, { method: "DELETE" });
        toast.success(successMsg);
        return { ok: true };
      } catch (err) {
        if (previous) {
          const prev = previous;
          setRows((r) => {
            const n = [...r];
            n.splice(Math.max(0, index), 0, prev);
            return n;
          });
          flash(id);
        }
        const f = failure(err);
        if (!f.ok) toast.error(f.message);
        return f;
      }
    },
    [endpoint, flash],
  );

  const replace = useCallback((next: T[]) => {
    setRows([...next].sort(sort));
  }, [sort]);

  return { rows, flashed, create, update, remove, replace };
}
