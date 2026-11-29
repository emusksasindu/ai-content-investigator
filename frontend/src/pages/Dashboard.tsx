import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { InvestigationForm } from "../components/InvestigationForm";
import { StatusBadge } from "../components/DynamicFindingCard";
import { DeleteButton } from "../components/DeleteButton";
import { formatDateTime, investigationDisplayLabel } from "../utils/format";

export default function Dashboard() {
  const qc = useQueryClient();
  const stats = useQuery({ queryKey: ["stats"], queryFn: api.stats, refetchInterval: 5000 });
  const investigations = useQuery({ queryKey: ["investigations"], queryFn: () => api.investigations(5), refetchInterval: 5000 });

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
      <h1>Content Investigator</h1>
      <p className="muted">Investigate any Facebook content — marketplace, posts, groups, or custom URLs.</p>

      <InvestigationForm />

      <div className="stats">
        {stats.data && Object.entries(stats.data).map(([key, value]) => (
          <div key={key} className="stat">
            <strong>{value}</strong>
            <span className="muted">{key.replace(/_/g, " ")}</span>
          </div>
        ))}
      </div>

      <h2>Recent investigations</h2>
      {investigations.data?.items.length === 0 && (
        <div className="empty">No investigations yet. Start one above.</div>
      )}
      {investigations.data && investigations.data.items.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Investigation</th>
              <th>Status</th>
              <th>Saved</th>
              <th>Started</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {investigations.data.items.map((inv) => (
              <tr key={inv.investigation_id}>
                <td>
                  <Link to={`/investigations/${inv.investigation_id}`}>
                    {investigationDisplayLabel(inv)}
                  </Link>
                </td>
                <td><StatusBadge status={inv.status} /></td>
                <td>{inv.saved_count}</td>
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
