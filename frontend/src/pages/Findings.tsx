import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import { DynamicFindingCard, FindingsTable } from "../components/DynamicFindingCard";
import { ViewToggle, type ViewMode } from "../components/ViewToggle";

export default function Findings() {
  const qc = useQueryClient();
  const [view, setView] = useState<ViewMode>("grid");
  const { data, isLoading } = useQuery({
    queryKey: ["findings", "all"],
    queryFn: () => api.findings({ limit: 100 }),
    refetchInterval: 10000,
  });

  const remove = useMutation({
    mutationFn: (externalKey: string) => api.deleteContentItem(externalKey),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["findings"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["investigations"] });
    },
  });

  const items = data?.items ?? [];

  return (
    <div>
      <div className="section-header">
        <div>
          <h1>All findings</h1>
          <p className="muted">{data?.total ?? 0} items across investigations</p>
        </div>
        {items.length > 0 && <ViewToggle value={view} onChange={setView} />}
      </div>

      {isLoading && <p className="muted">Loading…</p>}

      {!isLoading && items.length === 0 && <div className="empty">No findings yet.</div>}

      {items.length > 0 && view === "table" && (
        <FindingsTable
          findings={items}
          onDelete={async (f) => { await remove.mutateAsync(f.external_key); }}
        />
      )}

      {items.length > 0 && view === "grid" && (
        <div className="grid">
          {items.map((f) => (
            <DynamicFindingCard
              key={`${f.investigation_id}-${f.finding_id}`}
              finding={f}
              onDelete={async () => { await remove.mutateAsync(f.external_key); }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
