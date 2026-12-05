import { useLayoutEffect, useRef, type MouseEvent } from "react";
import { Bookmark } from "lucide-react";
import { DeleteButton } from "@/components/ui/delete-button";

export function SavedMaterialButton({
  title,
  saved,
  limitReached,
  onToggle,
  children,
}: {
  title: string;
  saved: boolean;
  limitReached: boolean;
  onToggle: () => void;
  children: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (restoreFocus.current) {
      button.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [saved]);

  function toggle(event: MouseEvent<HTMLButtonElement>) {
    restoreFocus.current = event.currentTarget.matches(":focus-visible");
    onToggle();
  }

  return saved ? (
    <DeleteButton ref={button} label={"Retirar da pauta: " + title} onClick={toggle} />
  ) : (
    <button ref={button} type="button" className="crm-secondary" disabled={limitReached}
      aria-label={"Salvar na pauta: " + title} onClick={toggle}>
      <Bookmark size={16} aria-hidden="true" /> {children}
    </button>
  );
}
