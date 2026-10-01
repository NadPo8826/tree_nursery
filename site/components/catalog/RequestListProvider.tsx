"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { addEntry, removeEntry, setEntryQty, type ListEntry } from "@/lib/request-list";
import { listStore } from "./list-store";
import { RequestListSheet } from "./RequestListSheet";

interface Toast {
  id: number;
  text: string;
  /** offer a "לרשימה" button that opens the sheet */
  openList: boolean;
}

export interface RequestListApi {
  entries: ListEntry[];
  count: number;
  add(entry: ListEntry, info: { nameHe: string; unique: boolean }): void;
  setQty(slug: string, optionId: string | null, qty: number): void;
  remove(slug: string, optionId: string | null): void;
  clear(): void;
  isOpen: boolean;
  open(): void;
  close(): void;
  notify(text: string): void;
}

const RequestListContext = createContext<RequestListApi | null>(null);

export function useRequestList(): RequestListApi {
  const api = useContext(RequestListContext);
  if (!api) throw new Error("useRequestList must be used inside RequestListProvider");
  return api;
}

/** "פריט אחד" / "3 פריטים" */
export function itemsCountHe(n: number): string {
  return n === 1 ? "פריט אחד" : `${n} פריטים`;
}

/**
 * The visitor's "רשימת הצעת מחיר": state (localStorage, ids only), the
 * sheet, the confirmation toast, and the bottom bar on catalog pages.
 * Mounted once in the root layout so the header count works everywhere.
 */
export function RequestListProvider({ children, whatsapp }: { children: ReactNode; whatsapp: string }) {
  const entries = useSyncExternalStore(listStore.subscribe, listStore.getSnapshot, listStore.getServerSnapshot);
  const [isOpen, setOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const notify = useCallback((text: string, openList = false) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), text, openList });
    timer.current = setTimeout(() => setToast(null), openList ? 4000 : 6000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const api = useMemo<RequestListApi>(
    () => ({
      entries,
      count: entries.length,
      add(entry, info) {
        listStore.update((list) => addEntry(list, entry, info.unique));
        notify(`נוסף לרשימה ✓ · ${info.nameHe}`, true);
      },
      setQty: (slug, optionId, qty) => listStore.update((list) => setEntryQty(list, slug, optionId, qty)),
      remove: (slug, optionId) => listStore.update((list) => removeEntry(list, slug, optionId)),
      clear: () => listStore.update(() => []),
      isOpen,
      open: () => {
        setToast(null);
        setOpen(true);
      },
      close: () => setOpen(false),
      notify: (text) => notify(text),
    }),
    [entries, isOpen, notify],
  );

  return (
    <RequestListContext.Provider value={api}>
      {children}
      <ListBar />
      <div aria-live="polite" className="rfq-toast pointer-events-none fixed inset-x-3 bottom-4 z-[55] mx-auto max-w-md">
        {toast && (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center justify-between gap-3 rounded-full border-[1.5px] border-leaf bg-[#F1EFDC] py-2 pe-2 ps-5 text-sm text-leaf-deep shadow-2xl shadow-soil/30"
          >
            <span className="min-w-0 truncate font-semibold">{toast.text}</span>
            {toast.openList ? (
              <button
                type="button"
                onClick={api.open}
                className="min-h-11 shrink-0 rounded-full bg-leaf px-4 font-semibold text-white"
              >
                לרשימה
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="סגירת ההודעה"
                className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-sand"
              >
                ✕
              </button>
            )}
          </div>
        )}
      </div>
      <RequestListSheet whatsapp={whatsapp} />
    </RequestListContext.Provider>
  );
}

/** Phone/tablet bar on catalog pages while the list has items (desktop uses the header button). */
function ListBar() {
  const { count, isOpen, open } = useRequestList();
  const pathname = usePathname();
  const visible = count > 0 && !isOpen && pathname.startsWith("/catalog");

  useEffect(() => {
    if (!visible) return;
    const classes = document.documentElement.classList;
    classes.add("rfq-open");
    return () => classes.remove("rfq-open");
  }, [visible]);

  if (!visible) return null;
  return (
    <div className="fixed inset-x-3 bottom-4 z-40 mx-auto flex h-[60px] max-w-xl items-center justify-between gap-3 rounded-full bg-soil pe-2 ps-5 text-ink-cream shadow-[0_10px_30px_rgba(38,31,18,.35)] lg:hidden">
      <span className="text-[15px]">
        רשימת הצעת מחיר · <b>{itemsCountHe(count)}</b>
      </span>
      <button
        type="button"
        onClick={open}
        className="h-11 shrink-0 rounded-full bg-clay-deep px-5 text-[15px] font-bold text-white"
      >
        לשליחה
      </button>
    </div>
  );
}
