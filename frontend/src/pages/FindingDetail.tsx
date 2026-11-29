import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, imageSrc, attributeEntries, type Finding } from "../api/client";
import { DeleteButton } from "../components/DeleteButton";
import { formatDateTime, formatLabel } from "../utils/format";
import { MarkdownContent, AttributeValue } from "../components/MarkdownContent";

export default function FindingDetail() {
  const { externalKey } = useParams<{ externalKey: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["finding", externalKey],
    queryFn: () => api.finding(externalKey!),
    enabled: !!externalKey,
  });

  const remove = useMutation({
    mutationFn: () => api.deleteContentItem(externalKey!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["findings"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["investigations"] });
      navigate("/findings");
    },
  });

  if (isLoading) return <p className="muted">Loading…</p>;
  if (!data?.latest) return <p>Not found</p>;

  const latest = data.latest as Finding;
  const attrs = attributeEntries(latest);
  const img = imageSrc(latest);

  return (
    <div>
      <p><Link to="/findings">← Findings</Link></p>
      <div className="detail-header">
        <div>
          <h1>{latest.display_title}</h1>
          {latest.price_text && <p className="price" style={{ fontSize: "1.4rem" }}>{latest.price_text}</p>}
        </div>
        <DeleteButton
          iconOnly
          label="Delete finding"
          title="Delete finding"
          confirmMessage={`Are you sure you want to delete "${latest.display_title}" and all capture history? This cannot be undone.`}
          onDelete={async () => { await remove.mutateAsync(); }}
        />
      </div>

      <div className="detail-grid">
        <div>
          {img ? (
            <img src={img} alt="" style={{ width: "100%", borderRadius: 12 }} />
          ) : (
            <div className="card-placeholder" style={{ height: 240 }}>No image</div>
          )}
        </div>

        <div className="panel">
          <h2>Attributes</h2>
          <dl className="attr-list">
            {attrs.map(([k, v]) => (
              <div key={k} className="attr-row">
                <dt>{formatLabel(k)}</dt>
                <dd><AttributeValue value={v} /></dd>
              </div>
            ))}
          </dl>

          {latest.description && (
            <>
              <h2>Description</h2>
              <MarkdownContent>{latest.description}</MarkdownContent>
            </>
          )}

          {latest.publisher_url && (
            <p><a href={latest.publisher_url} target="_blank" rel="noreferrer">Publisher profile ↗</a></p>
          )}
          <p><a href={latest.source_url} target="_blank" rel="noreferrer">View source ↗</a></p>

          <h2>Capture history</h2>
          <ul>
            {(data.findings as Finding[]).map((f) => (
              <li key={f.finding_id}>
                <Link to={`/investigations/${f.investigation_id}`}>
                  {f.investigation_display_label ?? "Investigation"}
                </Link>
                {" · "}{formatDateTime(f.captured_at)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
