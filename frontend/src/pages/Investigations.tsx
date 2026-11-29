import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { StatusBadge } from "../components/DynamicFindingCard";
import { DeleteButton } from "../components/DeleteButton";
import { formatDateTime, investigationDisplayLabel } from "../utils/format";

export default function Investigations() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["investigations", "all"],
    queryFn: () => api.investigations(100),
    refetchInterval: 5000,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteInvestigation(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["investigations"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["findings"] });
    },
  });

  return (
    <div>
      <h1>Investigations</h1>
      {isLoading && <p className="muted">Loading…</p>}
      {data && (
        <table>
          <thead>
            <tr>
              <th>Investigation</th>
              <th>Status</th>
              <th>Progress</th>
              <th>Saved / Skipped</th>
              <th>Started</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((inv) => (
              <tr key={inv.investigation_id}>
                <td>
                  <Link to={`/investigations/${inv.investigation_id}`}>
                    {investigationDisplayLabel(inv)}
                  </Link>
                </td>
                <td><StatusBadge status={inv.status} /></td>
                <td className="muted">{inv.progress_message ?? "—"}</td>
                <td>{inv.saved_count} / {inv.skipped_count}</td>
                <td>{formatDateTime(inv.started_at)}</td>
                <td>
                  <DeleteButton
                    label="Delete"
                    variant="ghost"
                    title="Delete investigation"
                    disabled={inv.status === "running" || inv.status === "queued"}
                    confirmMessage={`Are you sure you want to delete "${investigationDisplayLabel(inv)}" and all its findings? This cannot be undone.`}
                    onDelete={async () => { await remove.mutateAsync(inv.investigation_id); }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
