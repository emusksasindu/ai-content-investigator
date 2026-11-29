import { useState } from "react";
import { ConfirmDialog } from "./ConfirmDialog";
import { IconButton, TrashIcon } from "./IconButton";

type DeleteButtonProps = {
  label?: string;
  title?: string;
  confirmMessage: string;
  onDelete: () => Promise<void>;
  disabled?: boolean;
  variant?: "danger" | "ghost";
  iconOnly?: boolean;
};

export function DeleteButton({
  label = "Delete",
  title = "Confirm delete",
  confirmMessage,
  onDelete,
  disabled,
  variant = "danger",
  iconOnly = false,
}: DeleteButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    setBusy(true);
    try {
      await onDelete();
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  const tooltip = iconOnly ? (label || title) : undefined;

  return (
    <>
      {iconOnly ? (
        <IconButton
          tooltip={tooltip ?? "Delete"}
          variant="danger"
          disabled={disabled || busy}
          onClick={() => setOpen(true)}
        >
          <TrashIcon />
        </IconButton>
      ) : (
        <button
          type="button"
          className={variant === "ghost" ? "btn-ghost-danger" : "btn-danger"}
          disabled={disabled || busy}
          onClick={() => setOpen(true)}
        >
          {busy ? "Deleting…" : label}
        </button>
      )}
      <ConfirmDialog
        open={open}
        title={title}
        message={confirmMessage}
        busy={busy}
        onCancel={() => !busy && setOpen(false)}
        onConfirm={handleConfirm}
      />
    </>
  );
}

type IconDeleteButtonProps = {
  title?: string;
  confirmMessage: string;
  onDelete: () => Promise<void>;
  disabled?: boolean;
  ariaLabel?: string;
};

export function IconDeleteButton({
  title = "Delete item",
  confirmMessage,
  onDelete,
  disabled,
  ariaLabel = "Delete",
}: IconDeleteButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    setBusy(true);
    try {
      await onDelete();
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="icon-delete-btn"
        disabled={disabled || busy}
        aria-label={ariaLabel}
        title={title}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14Z" />
          <path d="M10 11v6M14 11v6" />
        </svg>
      </button>
      <ConfirmDialog
        open={open}
        title={title}
        message={confirmMessage}
        busy={busy}
        onCancel={() => !busy && setOpen(false)}
        onConfirm={handleConfirm}
      />
    </>
  );
}
