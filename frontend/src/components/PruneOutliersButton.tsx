import { useState } from "react";
import { ConfirmDialog } from "./ConfirmDialog";
import { IconButton, RadiusFilterIcon } from "./IconButton";

type PruneOutliersButtonProps = {
  radiusKm: number;
  disabled?: boolean;
  onPrune: () => Promise<void>;
};

export function PruneOutliersButton({ radiusKm, disabled, onPrune }: PruneOutliersButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const tooltip = `Remove outliers (${radiusKm} km)`;

  async function handleConfirm() {
    setBusy(true);
    try {
      await onPrune();
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <IconButton
        tooltip={tooltip}
        variant="default"
        disabled={disabled || busy}
        onClick={() => setOpen(true)}
      >
        <RadiusFilterIcon />
      </IconButton>
      <ConfirmDialog
        open={open}
        title="Remove location outliers"
        message={`Remove all findings outside the ${radiusKm} km search radius? This cannot be undone.`}
        confirmLabel="Remove outliers"
        busy={busy}
        onCancel={() => !busy && setOpen(false)}
        onConfirm={handleConfirm}
      />
    </>
  );
}
