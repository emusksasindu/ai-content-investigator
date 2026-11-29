import { useState } from "react";
import { Link } from "react-router-dom";
import type { Finding } from "../api/client";
import { imageSrc, attributeEntries } from "../api/client";
import { formatLabel, formatDateTime } from "../utils/format";
import { DeleteButton, IconDeleteButton } from "./DeleteButton";

export function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "completed" ? "badge-completed"
      : status === "running" || status === "queued" ? "badge-running"
        : "badge-failed";
  return <span className={`badge ${cls}`}>{status}</span>;
}

type DynamicFindingCardProps = {
  finding: Finding;
  onDelete?: () => Promise<void>;
  deleteDisabled?: boolean;
};

export function DynamicFindingCard({
  finding,
  onDelete,
  deleteDisabled,
}: DynamicFindingCardProps) {
  const attrs = attributeEntries(finding).slice(0, 6);
  const [src, setSrc] = useState(() => imageSrc(finding));
  const fallback = finding.primary_image_url;

  return (
    <div className="card-wrap">
      {onDelete && (
        <div className="card-actions">
          <IconDeleteButton
            title="Delete finding"
            disabled={deleteDisabled}
            confirmMessage={`Are you sure you want to delete "${finding.display_title}"? This cannot be undone.`}
            onDelete={onDelete}
          />
        </div>
      )}
      <Link to={`/findings/${finding.external_key}`} className="card">
        {src ? (
          <img
            src={src}
            alt={finding.display_title}
            loading="lazy"
            onError={() => {
              if (fallback && src !== fallback) setSrc(fallback);
              else setSrc(null);
            }}
          />
        ) : (
          <div className="card-placeholder">No image</div>
        )}
        <div className="card-body">
          {finding.price_text && <div className="price">{finding.price_text}</div>}
          <strong className="card-title">{finding.display_title}</strong>
          <div className="attrs">
            {attrs.map(([k, v]) => (
              <span key={k} className="attr-chip">
                <em>{formatLabel(k)}:</em> {v}
              </span>
            ))}
          </div>
        </div>
      </Link>
    </div>
  );
}

type FindingsTableProps = {
  findings: Finding[];
  onDelete?: (finding: Finding) => Promise<void>;
  deleteDisabled?: boolean;
};

export function FindingsTable({ findings, onDelete, deleteDisabled }: FindingsTableProps) {
  return (
    <table className="findings-table">
      <thead>
        <tr>
          <th>Title</th>
          <th>Price</th>
          <th>Location</th>
          <th>Captured</th>
          {onDelete && <th></th>}
        </tr>
      </thead>
      <tbody>
        {findings.map((f) => (
          <tr key={f.finding_id}>
            <td><Link to={`/findings/${f.external_key}`}>{f.display_title}</Link></td>
            <td>{f.price_text ?? "—"}</td>
            <td>{f.location ?? "—"}</td>
            <td>{formatDateTime(f.captured_at)}</td>
            {onDelete && (
              <td>
                <DeleteButton
                  label="Delete"
                  variant="ghost"
                  disabled={deleteDisabled}
                  title="Delete finding"
                  confirmMessage={`Are you sure you want to delete "${f.display_title}"? This cannot be undone.`}
                  onDelete={() => onDelete(f)}
                />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
