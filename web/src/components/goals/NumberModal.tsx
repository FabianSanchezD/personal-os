import { useState } from "react";
import { Button, Field, inputCls, Modal } from "../ui";
import { tx } from "@/lib/i18n";

/** Asks for one number: the new value of a goal or of a learning item. */
export function NumberModal({
  title,
  label,
  initial,
  onClose,
  onSave,
}: {
  title: string;
  label: string;
  initial: number | null;
  onClose: () => void;
  onSave: (n: number) => void;
}) {
  const [text, setText] = useState(initial === null ? "" : String(initial));
  const n = Number(text);
  const valid = text.trim() !== "" && Number.isFinite(n);
  return (
    <Modal open onClose={onClose} title={title}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          onSave(n);
          onClose();
        }}
      >
        <Field label={label}>
          <input type="number" step="any" inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} className={`${inputCls} num`} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 max-md:[&_button]:min-h-11">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tx("Cancelar")}
          </Button>
          <Button type="submit" disabled={!valid}>
            {tx("Guardar")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
