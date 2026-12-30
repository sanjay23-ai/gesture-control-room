import type { Draft, PanelData } from "@/lib/panels";
import { isAddress } from "@/lib/address";

const composeLink = (d: Draft) =>
  `https://mail.google.com/mail/?${new URLSearchParams({ view: "cm", fs: "1", to: d.to, su: d.subject, body: d.body })}`;

type Props = { panel: PanelData; onEdit: (key: number, change: Partial<Draft>) => void };

export default function EmailBody({ panel, onEdit }: Props) {
  if (panel.confirming) {
    const ready = panel.drafts.filter((d) => d.state !== "sent");
    return (
      <div className="recipients">
        <p>
          <strong>
            {ready.length === 1 ? "This email goes to:" : `These ${ready.length} emails go to:`}
          </strong>
        </p>
        <ul>
          {ready.map((d) => (
            <li key={d.key}>
              <strong>{d.to}</strong>
              <span>{d.subject}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return panel.drafts.map((d) => (
    <fieldset key={d.key} className="draft" disabled={d.state === "sent"}>
      <legend>{d.name || "Draft"}</legend>
      <label>
        To
        <input
          type="email"
          value={d.to}
          placeholder="name@example.com"
          aria-invalid={d.to !== "" && !isAddress(d.to)}
          onChange={(e) => onEdit(d.key, { to: e.target.value.trim() })}
        />
      </label>
      <label>
        Subject
        <input value={d.subject} onChange={(e) => onEdit(d.key, { subject: e.target.value })} />
      </label>
      <textarea
        aria-label="Message"
        rows={7}
        value={d.body}
        onChange={(e) => onEdit(d.key, { body: e.target.value })}
      />
      <p className="draft-state" data-state={d.state}>
        {d.state === "sent" ? (
          "Sent"
        ) : d.state === "failed" ? (
          `Not sent: ${d.problem}`
        ) : (
          <a href={composeLink(d)} target="_blank" rel="noopener noreferrer">
            Open in Gmail
          </a>
        )}
      </p>
    </fieldset>
  ));
}
