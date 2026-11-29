import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useState } from "react";
import { api } from "../api/client";
import { DynamicFindingCard, FindingsTable, StatusBadge } from "../components/DynamicFindingCard";
import { DeleteButton } from "../components/DeleteButton";
import { PruneOutliersButton } from "../components/PruneOutliersButton";
import { MarkdownContent } from "../components/MarkdownContent";
import { ViewToggle, type ViewMode } from "../components/ViewToggle";
import { formatDateTime, investigationDisplayLabel } from "../utils/format";

export default function InvestigationDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [view, setView] = useState<ViewMode>("grid");

  const inv = useQuery({
    queryKey: ["investigation", id],
    queryFn: () => api.investigation(id!),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.status === "running" || q.state.data?.status === "queued" ? 2000 : false),
  });
  const findings = useQuery({
    queryKey: ["findings", id],
    queryFn: () => api.investigationFindings(id!),
    enabled: !!id,
    refetchInterval: inv.data?.status === "running" ? 3000 : false,
  });

  const removeInvestigation = useMutation({
    mutationFn: () => api.deleteInvestigation(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["investigations"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["findings"] });
      navigate("/investigations");
    },
  });

  const removeFinding = useMutation({
    mutationFn: (findingId: number) => api.deleteFinding(findingId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["findings", id] });
      qc.invalidateQueries({ queryKey: ["investigation", id] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["findings"] });
    },
  });

  const pruneOutliers = useMutation({
    mutationFn: () => api.pruneOutliers(id!, inv.data?.location_radius_km),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["findings", id] });
      qc.invalidateQueries({ queryKey: ["investigation", id] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["findings"] });
    },
  });

  if (inv.isLoading) return <p className="muted">Loading…</p>;
  if (!inv.data) return <p>Not found</p>;
  const data = inv.data;
  const label = investigationDisplayLabel(data);
  const savedFindings = findings.data?.items.filter((f) => !f.was_skipped) ?? [];
  const deleteDisabled = data.status === "running";

  const handleDeleteFinding = async (findingId: number) => {
    await removeFinding.mutateAsync(findingId);
  };

  return (
    <div>
      <p><Link to="/investigations">← Investigations</Link></p>
      <div className="detail-header">
        <div>
          <h1>{label}</h1>
          <p>
            <StatusBadge status={data.status} />{" "}
            <span className="muted">
              {data.target_platform.replace(/_/g, " ")}
              {data.location ? ` · ${data.location_radius_km ?? 2} km radius` : ""}
            </span>
          </p>
        </div>
        <div className="actions icon-actions">
          <DeleteButton
            iconOnly
            label="Delete investigation"
            title="Delete investigation"
            disabled={data.status === "running" || data.status === "queued"}
            confirmMessage={`Are you sure you want to delete "${label}" and all ${data.saved_count} saved findings? This cannot be undone.`}
            onDelete={async () => { await removeInvestigation.mutateAsync(); }}
          />
          {data.location && data.status === "completed" && (
            <PruneOutliersButton
              radiusKm={data.location_radius_km ?? 2}
              disabled={pruneOutliers.isPending}
              onPrune={async () => { await pruneOutliers.mutateAsync(); }}
            />
          )}
        </div>
      </div>

      {(data.status === "running" || data.status === "queued") && (
        <div className="alert alert-info">{data.progress_message ?? "Running…"}</div>
      )}
      {data.error_message && <div className="alert alert-error">{data.error_message}</div>}

      <div className="stats">
        <div className="stat"><strong>{data.saved_count}</strong><span className="muted">saved</span></div>
        <div className="stat"><strong>{data.skipped_count}</strong><span className="muted">skipped</span></div>
        <div className="stat"><strong>{formatDateTime(data.started_at)}</strong><span className="muted">started</span></div>
        {data.completed_at && (
          <div className="stat"><strong>{formatDateTime(data.completed_at)}</strong><span className="muted">completed</span></div>
        )}
      </div>

      {data.summary && (
        <div className="panel"><h2>Summary</h2><MarkdownContent>{data.summary}</MarkdownContent></div>
      )}

      <div className="section-header">
        <h2>Findings ({savedFindings.length})</h2>
        {savedFindings.length > 0 && <ViewToggle value={view} onChange={setView} />}
      </div>

      {savedFindings.length === 0 && <div className="empty">No findings saved yet.</div>}

      {savedFindings.length > 0 && view === "table" && (
        <FindingsTable
          findings={savedFindings}
          deleteDisabled={deleteDisabled}
          onDelete={(f) => handleDeleteFinding(f.finding_id)}
        />
      )}

      {savedFindings.length > 0 && view === "grid" && (
        <div className="grid">
          {savedFindings.map((f) => (
            <DynamicFindingCard
              key={f.finding_id}
              finding={f}
              deleteDisabled={deleteDisabled}
              onDelete={() => handleDeleteFinding(f.finding_id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
