"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface UnsavedChangesContextValue {
  hasUnsavedChanges: boolean;
  setUnsavedState: (dirty: boolean, onDiscard?: () => void) => void;
  requestLeave: (action: () => void) => void;
}

const DEFAULT_CONTEXT: UnsavedChangesContextValue = {
  hasUnsavedChanges: false,
  setUnsavedState: () => {},
  requestLeave: (action) => action(),
};

const UnsavedChangesContext = React.createContext<UnsavedChangesContextValue>(DEFAULT_CONTEXT);

export function useUnsavedChanges(): UnsavedChangesContextValue {
  return React.useContext(UnsavedChangesContext);
}

export function UnsavedChangesProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations("app.attendance");
  const [hasUnsavedChanges, setHasUnsavedChanges] = React.useState(false);
  const [pendingAction, setPendingAction] = React.useState<(() => void) | null>(null);

  const dirtyRef = React.useRef(false);
  const onDiscardRef = React.useRef<(() => void) | undefined>(undefined);
  const sentinelPushedRef = React.useRef(false);
  const bypassPopstateRef = React.useRef(false);

  const setUnsavedState = React.useCallback((dirty: boolean, onDiscard?: () => void) => {
    dirtyRef.current = dirty;
    onDiscardRef.current = onDiscard;
    setHasUnsavedChanges(dirty);

    if (typeof window !== "undefined") {
      if (dirty && !sentinelPushedRef.current) {
        window.history.pushState({ peUnsavedGuard: true }, "", window.location.href);
        sentinelPushedRef.current = true;
      } else if (!dirty) {
        sentinelPushedRef.current = false;
      }
    }
  }, []);

  const requestLeave = React.useCallback((action: () => void) => {
    if (!dirtyRef.current) {
      action();
      return;
    }
    setPendingAction(() => action);
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePopState = () => {
      if (bypassPopstateRef.current) {
        bypassPopstateRef.current = false;
        return;
      }
      if (!dirtyRef.current) {
        sentinelPushedRef.current = false;
        return;
      }
      // Keep the user on the current URL while asking for confirmation
      window.history.pushState({ peUnsavedGuard: true }, "", window.location.href);
      sentinelPushedRef.current = true;
      setPendingAction(() => () => {
        bypassPopstateRef.current = true;
        window.history.go(-2);
      });
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const value = React.useMemo<UnsavedChangesContextValue>(
    () => ({ hasUnsavedChanges, setUnsavedState, requestLeave }),
    [hasUnsavedChanges, setUnsavedState, requestLeave],
  );

  return (
    <UnsavedChangesContext.Provider value={value}>
      {children}
      <Dialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => !open && setPendingAction(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("unsavedDialogTitle")}</DialogTitle>
            <DialogDescription>{t("unsavedDialogBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setPendingAction(null)}
            >
              {t("stayOnPage")}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              onClick={() => {
                const act = pendingAction;
                setPendingAction(null);
                dirtyRef.current = false;
                sentinelPushedRef.current = false;
                setHasUnsavedChanges(false);
                onDiscardRef.current?.();
                act?.();
              }}
            >
              {t("discardMarks")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </UnsavedChangesContext.Provider>
  );
}
