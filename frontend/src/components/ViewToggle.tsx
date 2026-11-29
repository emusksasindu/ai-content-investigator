export type ViewMode = "grid" | "table";

type ViewToggleProps = {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
};

export function ViewToggle({ value, onChange }: ViewToggleProps) {
  return (
    <div className="view-toggle" role="group" aria-label="View mode">
      <button
        type="button"
        className={value === "grid" ? "active" : ""}
        onClick={() => onChange("grid")}
        aria-pressed={value === "grid"}
      >
        Cards
      </button>
      <button
        type="button"
        className={value === "table" ? "active" : ""}
        onClick={() => onChange("table")}
        aria-pressed={value === "table"}
      >
        Table
      </button>
    </div>
  );
}
